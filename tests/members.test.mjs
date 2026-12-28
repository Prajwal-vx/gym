import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const security = require('../js/security-utils.js');
const { createStore, STORAGE } = require('../js/data-store.js');
const { createMemberService, VALID_PLANS, CLASS_CAP } = require('../js/member-service.js');

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    failWrites: false,
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) {
      if (this.failWrites) throw new Error('QuotaExceededError');
      map.set(key, String(value));
    },
    removeItem(key) { map.delete(key); },
  };
}

// Fast deterministic stand-in for PBKDF2 in domain tests. The real PBKDF2
// implementation is exercised in tests/security.test.mjs.
const fastCrypto = {
  ...security,
  async hashMemberPassword(password) {
    const salt = Buffer.from('0123456789abcdef').toString('base64');
    return {
      v: 1,
      alg: 'PBKDF2-SHA256',
      iterations: 1000,
      saltB64: salt,
      hashB64: createHash('sha256').update(salt + ':' + password).digest('base64'),
    };
  },
  async verifyMemberPassword(password, stored) {
    if (!stored || stored.v !== 1) return false;
    const expected = createHash('sha256').update(stored.saltB64 + ':' + password).digest('base64');
    return stored.hashB64 === expected;
  },
};

function setup(options = {}) {
  const storage = memoryStorage(options.initial || {});
  const store = createStore({
    getStorage: () => storage,
    notify: options.notify || (() => {}),
    now: options.nowMs ? () => options.nowMs : undefined,
  });
  let now = new Date(options.now || 2026, 11, 28, 12, 0, 0);
  if (options.nowMs) now = new Date(options.nowMs);
  const service = createMemberService({
    store,
    security: options.security || fastCrypto,
    now: () => now,
  });
  return {
    storage,
    store,
    service,
    setNow(value) { now = value instanceof Date ? value : new Date(value); },
    getNow() { return now; },
  };
}

const VALID_MEMBER = {
  name: 'Test Athlete',
  email: 'Athlete@Example.com',
  phone: '+91 98765 43210',
  plan: 'Elite',
  password: 'super-secret-pass',
};

test('ensureMemberSeedData creates one hashed demo member and is idempotent', async () => {
  const { service, store } = setup();
  const seeded = await service.ensureMemberSeedData();
  assert.equal(seeded.length, 1);
  const members = store.getData(STORAGE.members);
  assert.equal(members.length, 1);
  const member = members[0];
  assert.equal(member.name, 'Aarav Sharma');
  assert.equal(typeof member.password, 'object');
  assert.equal(member.password.v, 1);
  assert.ok(!JSON.stringify(member).includes('"ironforge123"'));
  assert.equal(await fastCrypto.verifyMemberPassword('ironforge123', member.password), true);
  assert.equal(member.prs.length, 3);
  assert.equal(member.notifications.length, 1);

  await service.ensureMemberSeedData();
  assert.equal(store.getData(STORAGE.members).length, 1);
});

test('seed creation fails closed when password hashing is unavailable', async () => {
  const { service, store } = setup({
    security: {
      ...fastCrypto,
      async hashMemberPassword() { throw new Error('no crypto'); },
    },
  });
  const seeded = await service.ensureMemberSeedData();
  assert.deepEqual(seeded, []);
  assert.deepEqual(store.getData(STORAGE.members), []);
});

test('registerMember validates input, hashes passwords, and rejects duplicates', async () => {
  const { service, store, getNow } = setup();
  const ok = await service.registerMember(VALID_MEMBER);
  assert.equal(ok.ok, true);
  assert.equal(ok.member.email, 'Athlete@Example.com');
  assert.equal(ok.member.plan, 'Elite');
  assert.equal(ok.member.amount, VALID_PLANS.Elite);
  assert.equal(ok.member.password.v, 1);
  assert.ok(!JSON.stringify(ok.member).includes('super-secret-pass'));
  assert.equal(ok.member.nextDueDate, service.addDays(getNow(), 30));
  assert.equal(service.getCurrentMember()?.id, ok.member.id);
  assert.equal(service.getCurrentMember()?.password, undefined);

  const duplicateEmail = await service.registerMember({ ...VALID_MEMBER, email: 'athlete@example.com' });
  assert.equal(duplicateEmail.ok, false);
  assert.equal(duplicateEmail.code, 'DUPLICATE_MEMBER');
  assert.equal(duplicateEmail.message, '⚠️ This member already exists. Please log in instead.');

  const duplicatePhone = await service.registerMember({ ...VALID_MEMBER, email: 'new@example.com', phone: '919876543210' });
  assert.equal(duplicatePhone.code, 'DUPLICATE_MEMBER');
  assert.equal(store.getData(STORAGE.members).length, 1);

  const cases = [
    [{ ...VALID_MEMBER, name: '   ' }, 'INVALID_NAME'],
    [{ ...VALID_MEMBER, email: 'not-an-email' }, 'INVALID_EMAIL'],
    [{ ...VALID_MEMBER, phone: '123' }, 'INVALID_PHONE'],
    [{ ...VALID_MEMBER, password: 'short' }, 'WEAK_PASSWORD'],
    [{ ...VALID_MEMBER, password: 'x'.repeat(300) }, 'PASSWORD_TOO_LONG'],
  ];
  for (const [input, code] of cases) {
    const result = await service.registerMember(input);
    assert.equal(result.ok, false, code);
    assert.equal(result.code, code);
  }

  const fallbackPlan = await service.registerMember({ ...VALID_MEMBER, email: 'other@example.com', phone: '9000000000', plan: 'Unknown' });
  assert.equal(fallbackPlan.ok, true);
  assert.equal(fallbackPlan.member.plan, 'Starter');
  assert.equal(fallbackPlan.member.amount, VALID_PLANS.Starter);
});

test('registerMember reports storage failures without creating a session', async () => {
  const messages = [];
  const { service, storage } = setup({ notify: message => messages.push(message) });
  storage.failWrites = true;
  const result = await service.registerMember(VALID_MEMBER);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'STORAGE_FAILED');
  assert.equal(service.getCurrentMember(), null);
  assert.ok(messages.length >= 1);
});

test('authentication supports email/phone lookup and upgrades legacy plaintext', async () => {
  const legacy = {
    id: 10,
    name: 'Legacy Member',
    email: 'Legacy@Example.com',
    phone: '+91 90000 00001',
    plan: 'Starter',
    password: 'legacy-pass-1',
    amount: 1499,
    lastPaymentDate: '2026-12-01',
    nextDueDate: '2026-12-31',
    createdAt: '2026-12-01T00:00:00.000Z',
    notifications: [],
    prs: [],
  };
  const legacyV0 = {
    ...legacy,
    id: 11,
    email: 'legacy-v0@example.com',
    phone: '+91 90000 00002',
    password: { v: 0, plaintext: 'legacy-pass-2' },
  };
  const { service, store } = setup({ initial: { [STORAGE.members]: JSON.stringify([legacy, legacyV0]) } });

  assert.equal(await service.getMemberByCredentials('legacy@example.com', '', 'wrong'), null);
  const upgraded = await service.getMemberByCredentials('legacy@example.com', '', 'legacy-pass-1');
  assert.equal(upgraded.id, 10);
  const stored = store.getData(STORAGE.members).find(member => member.id === 10);
  assert.equal(typeof stored.password, 'object');
  assert.equal(stored.password.v, 1);
  assert.ok(!JSON.stringify(stored).includes('legacy-pass-1'));

  const phoneMatch = await service.getMemberByCredentials('', '91 (90000) 00002', 'legacy-pass-2');
  assert.equal(phoneMatch.id, 11);
  assert.equal(store.getData(STORAGE.members).find(member => member.id === 11).password.v, 1);

  assert.equal(await service.getMemberByCredentials('', '', 'anything'), null);
  assert.equal(await service.getMemberByCredentials('missing@example.com', '', 'anything'), null);

  const ok = await service.registerMember({ ...VALID_MEMBER, email: 'hash@example.com', phone: '9000000003' });
  assert.equal(ok.ok, true);
  const hashed = await service.getMemberByCredentials('HASH@example.com', '', 'super-secret-pass');
  assert.equal(hashed.id, ok.member.id);
  assert.equal(await service.getMemberByCredentials('hash@example.com', '', 'wrong'), null);
});

test('member sessions expire, refresh from the member record, and clean up', async () => {
  let currentMs = new Date(2026, 11, 28, 12, 0, 0).getTime();
  const { service, store, setNow } = setup({ nowMs: currentMs });
  const registered = await service.registerMember(VALID_MEMBER);
  assert.equal(registered.ok, true);
  const id = registered.member.id;

  // Mutate the stored record directly; session reads should reflect it.
  const members = store.getData(STORAGE.members);
  members[0].plan = 'Champion';
  members[0].amount = 4999;
  store.replaceData(STORAGE.members, members);
  const session = service.getCurrentMember();
  assert.equal(session.plan, 'Champion');
  assert.equal(session.expiresAt, currentMs + 12 * 60 * 60 * 1000);

  setNow(new Date(currentMs + 12 * 60 * 60 * 1000 + 1));
  assert.equal(service.getCurrentMember(), null);
  assert.equal(store.getObject(STORAGE.memberSession, null), null);

  // Re-login, then remove the member record.
  setNow(new Date(currentMs));
  const login = await service.getMemberByCredentials('athlete@example.com', '', 'super-secret-pass');
  service.setCurrentMember(login);
  store.replaceData(STORAGE.members, []);
  assert.equal(service.getCurrentMember(), null);

  service.setCurrentMember(null);
  assert.equal(store.getObject(STORAGE.memberSession, null), null);
});

test('switchMemberPlan, reminders, and payments update records and sessions', async () => {
  const { service, store, getNow } = setup();
  const registered = await service.registerMember(VALID_MEMBER);
  const id = registered.member.id;

  assert.equal(service.switchMemberPlan(id, 'Unknown').code, 'INVALID_PLAN');
  const switched = service.switchMemberPlan(id, 'Champion');
  assert.equal(switched.ok, true);
  assert.equal(switched.member.plan, 'Champion');
  assert.equal(switched.member.amount, 4999);
  assert.equal(service.getCurrentMember().plan, 'Champion');
  assert.match(switched.member.notifications[0].message, /Champion/);

  const reminded = service.sendMemberReminder(id);
  assert.equal(reminded.ok, true);
  assert.equal(reminded.member.notifications[0].type, 'payment');
  assert.match(reminded.member.notifications[0].message, /Champion/);

  const paid = service.markMemberPaid(id);
  assert.equal(paid.ok, true);
  assert.equal(paid.member.lastPaymentDate, service.addDays(getNow(), 0));
  assert.equal(paid.member.nextDueDate, service.addDays(getNow(), 30));
  assert.match(paid.member.notifications[0].message, /Payment received/);
  assert.equal(service.getCurrentMember().nextDueDate, paid.member.nextDueDate);
  assert.ok(store.getData(STORAGE.members)[0].notifications.length <= 6);

  for (let i = 0; i < 10; i++) service.sendMemberReminder(id);
  assert.equal(store.getData(STORAGE.members)[0].notifications.length, 6);

  assert.equal(service.markMemberPaid(999999).code, 'MEMBER_NOT_FOUND');
  assert.equal(service.sendMemberReminder(999999).code, 'MEMBER_NOT_FOUND');
  assert.equal(service.switchMemberPlan(999999, 'Elite').code, 'MEMBER_NOT_FOUND');
});

test('class bookings enforce the 16-athlete cap and toggle cleanly', () => {
  const { service, store } = setup();
  assert.equal(service.toggleMemberClassBooking(null, 'Mon', '6:00 AM', 'HIIT').code, 'NOT_LOGGED_IN');
  assert.equal(service.toggleMemberClassBooking(1, '', '6:00 AM', 'HIIT').code, 'INVALID_SLOT');

  const booked = service.toggleMemberClassBooking(1, 'Mon', '6:00 AM', 'HIIT Blast');
  assert.equal(booked.ok, true);
  assert.equal(booked.action, 'booked');
  assert.equal(service.getSlotBookingCount(booked.slotKey), 1);
  assert.equal(service.isMemberBooked(1, booked.slotKey), true);

  const duplicate = service.toggleMemberClassBooking(1, 'Mon', '6:00 AM', 'HIIT Blast');
  assert.equal(duplicate.action, 'cancelled');
  assert.equal(service.getSlotBookingCount(booked.slotKey), 0);
  assert.equal(service.isMemberBooked(1, booked.slotKey), false);

  for (let memberId = 1; memberId <= CLASS_CAP; memberId++) {
    const result = service.toggleMemberClassBooking(memberId, 'Tue', '9:00 AM', 'Boxing');
    assert.equal(result.ok, true, 'booking ' + memberId);
  }
  const fullKey = service.makeSlotKey('Tue', '9:00 AM', 'Boxing');
  assert.equal(service.getSlotBookingCount(fullKey), 16);
  const overflow = service.toggleMemberClassBooking(999, 'Tue', '9:00 AM', 'Boxing');
  assert.equal(overflow.ok, false);
  assert.equal(overflow.code, 'CLASS_FULL');
  assert.equal(store.getData(STORAGE.classBookings).length, 16);

  const cancel = service.toggleMemberClassBooking(1, 'Tue', '9:00 AM', 'Boxing');
  assert.equal(cancel.action, 'cancelled');
  assert.equal(service.getSlotBookingCount(fullKey), 15);
});

test('booking storage failures are reported and do not mutate state', () => {
  const messages = [];
  const { service, storage, store } = setup({ notify: message => messages.push(message) });
  storage.failWrites = true;
  const result = service.toggleMemberClassBooking(1, 'Mon', '6:00 AM', 'HIIT');
  assert.equal(result.ok, false);
  assert.equal(result.code, 'STORAGE_FAILED');
  assert.deepEqual(store.getData(STORAGE.classBookings), []);
  assert.ok(messages.length >= 1);
});

test('PR tracker validates input, caps history, and deletes entries', async () => {
  const { service, store } = setup();
  const registered = await service.registerMember({ ...VALID_MEMBER, email: 'pr@example.com', phone: '9000000004' });
  const id = registered.member.id;

  assert.equal(service.saveMemberPr(null, 'Back Squat', 100, 5).code, 'NOT_LOGGED_IN');
  assert.equal(service.saveMemberPr(id, '', 100, 5).code, 'INVALID_PR');
  assert.equal(service.saveMemberPr(id, 'Back Squat', 0, 5).code, 'INVALID_PR');
  assert.equal(service.saveMemberPr(id, 'Back Squat', 5000, 5).code, 'INVALID_PR');

  const saved = service.saveMemberPr(id, 'Back Squat', 100, 5);
  assert.equal(saved.ok, true);
  assert.equal(saved.entry.weight, 100);
  assert.equal(saved.entry.reps, 5);
  assert.equal(saved.entry.oneRm, 117);
  assert.equal(saved.entry.lift, 'Back Squat');

  const clamped = service.saveMemberPr(id, 'Bench Press', 50, 99);
  assert.equal(clamped.entry.reps, 12);

  for (let i = 0; i < 30; i++) service.saveMemberPr(id, 'Deadlift', 150, 3);
  const stored = store.getData(STORAGE.members).find(member => member.id === id);
  assert.equal(stored.prs.length, 20);

  const removed = service.deleteMemberPr(id, stored.prs[0].id);
  assert.equal(removed.ok, true);
  assert.equal(removed.member.prs.length, 19);
  assert.equal(service.deleteMemberPr(id, 'not-a-number').code, 'INVALID_PR');
  assert.equal(service.deleteMemberPr(999999, 1).code, 'MEMBER_NOT_FOUND');
});
