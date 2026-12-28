import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const security = require('../js/security-utils.js');
const { createAppLogic } = require('../js/app-logic.js');
const logic = createAppLogic(security);

test('validateCoreFields trims, clamps, and reports the first invalid field', () => {
  const good = logic.validateCoreFields({ name: '  Aarav  ', phone: '+91 98765 43210', email: 'a@b.co' });
  assert.equal(good.ok, true);
  assert.deepEqual(good.fields, { name: 'Aarav', phone: '+91 98765 43210', email: 'a@b.co' });

  const noEmail = logic.validateCoreFields({ name: 'Aarav', phone: '9876543210', email: '' });
  assert.equal(noEmail.ok, true);
  assert.equal(noEmail.fields.email, '');

  assert.equal(logic.validateCoreFields({ name: ' ', phone: '9876543210', email: '' }).field, 'name');
  assert.equal(logic.validateCoreFields({ name: 'A', phone: '123', email: '' }).field, 'phone');
  assert.equal(logic.validateCoreFields({ name: 'A', phone: '9876543210', email: 'bad' }).field, 'email');

  const long = logic.validateCoreFields({ name: 'n'.repeat(200), phone: '9876543210', email: '' });
  assert.equal(long.fields.name.length, logic.FIELD_LIMITS.name);
});

test('record builders clamp untrusted values and preserve metadata', () => {
  const meta = { id: 42, timestamp: '28/12/2026, 10:00:00' };
  const trial = logic.buildTrialRecord({
    name: 'A'.repeat(200),
    phone: '9876543210',
    email: 'bad-email',
    class: 'C'.repeat(200),
    date: '2026-12-30',
    time: '6:00 AM',
    note: 'N'.repeat(2000),
  }, meta);
  assert.equal(trial.id, 42);
  assert.equal(trial.timestamp, meta.timestamp);
  assert.equal(trial.type, 'Trial Booking');
  assert.equal(trial.name.length, logic.FIELD_LIMITS.name);
  assert.equal(trial.email, 'bad-email');
  assert.equal(trial.class.length, logic.FIELD_LIMITS.choice);
  assert.equal(trial.note.length, logic.FIELD_LIMITS.note);

  const inquiry = logic.buildInquiryRecord({
    name: '  Name  ', phone: '9876543210', email: '', plan: 'Elite', goal: 'cut', experience: 'Advanced', note: ' hi ',
  }, meta);
  assert.equal(inquiry.type, 'Membership Inquiry');
  assert.equal(inquiry.name, 'Name');
  assert.equal(inquiry.plan, 'Elite');

  const contact = logic.buildContactRecord({
    name: 'Name', phone: '9876543210', email: '', interest: 'Plans', message: 'M'.repeat(5000),
  }, meta);
  assert.equal(contact.type, 'Contact Message');
  assert.equal(contact.message.length, logic.FIELD_LIMITS.message);
});

test('calculateMacroTargets is deterministic and clamps out-of-range inputs', () => {
  const result = logic.calculateMacroTargets({
    sex: 'male', age: 28, weight: 74, height: 175, activity: 1.55, goal: 'maintain',
  });
  assert.deepEqual(result, {
    bmr: 1698.75,
    tdee: 2633,
    targetKcal: 2633,
    proteinG: 141,
    fatG: 73,
    carbsG: 353,
    recommendedProgram: 'CrossFit X',
  });

  // Out-of-range highs clamp to the maximum bounds; non-positive/invalid
  // lows fall back to the same defaults as the reference case.
  const extremeHigh = logic.calculateMacroTargets({
    sex: 'male', age: 999, weight: 9999, height: 9999, activity: 1.55, goal: 'maintain',
  });
  assert.equal(extremeHigh.bmr, 3186.25);
  assert.equal(extremeHigh.tdee, 4939);
  const extremeLow = logic.calculateMacroTargets({
    sex: 'male', age: -5, weight: 0, height: -1, activity: 'not-a-number', goal: 'invalid',
  });
  assert.deepEqual(extremeLow, result);

  const cut = logic.calculateMacroTargets({ sex: 'female', age: 30, weight: 60, height: 165, activity: 1.375, goal: 'cut' });
  assert.equal(cut.recommendedProgram, 'HIIT Blast');
  assert.equal(cut.targetKcal, cut.tdee - 450);
  assert.equal(cut.proteinG, Math.round(60 * 2.1));

  const bulk = logic.calculateMacroTargets({ sex: 'male', age: 25, weight: 80, height: 180, activity: 1.725, goal: 'bulk' });
  assert.equal(bulk.recommendedProgram, 'Powerlifting & Strength');
  assert.equal(bulk.targetKcal, bulk.tdee + 300);
});

test('calculateStrengthZones calculates rounded percentages without negative values', () => {
  const zones = logic.calculateStrengthZones(100, 5);
  assert.deepEqual(zones, {
    weight: 100,
    reps: 5,
    oneRm: 117,
    heavy: 100,
    hypertrophy: 87.5,
    volume: 75,
  });

  assert.equal(logic.calculateStrengthZones(-50, 5).weight, 100);
  assert.equal(logic.calculateStrengthZones('abc', 'abc').reps, 5);
  assert.equal(logic.calculateStrengthZones(100, 99).reps, 12);
  assert.equal(logic.calculateStrengthZones(100, 0).reps, 5);
  assert.equal(logic.calculateStrengthZones(100, 1).oneRm, 100);
});

test('getBillingQuote applies cycle discounts and sanitizes invalid cycles', () => {
  assert.deepEqual(logic.getBillingQuote(2999, 'monthly'), { cycle: 'monthly', multiplier: 1, price: 2999, note: 'Billed monthly' });
  assert.equal(logic.getBillingQuote(2999, 'quarterly').price, 2549);
  assert.equal(logic.getBillingQuote(2999, 'annual').price, 2249);
  assert.equal(logic.getBillingQuote(2999, 'annual').note, 'Billed annually (save 25%)');
  const fallback = logic.getBillingQuote('bad', 'evil');
  assert.equal(fallback.cycle, 'monthly');
  assert.equal(fallback.price, 0);
  assert.equal(logic.getBillingQuote(1499, '__proto__').cycle, 'monthly');
});

test('serializeRecordsToCsv unions headers and neutralizes formula injection', () => {
  assert.equal(logic.serializeRecordsToCsv([]), '');
  assert.equal(logic.serializeRecordsToCsv(null), '');
  const csv = logic.serializeRecordsToCsv([
    { name: '=CMD|calc', note: 'ok', extra: undefined },
    { name: ' padded', note: ' +SUM(1,2)', extra: 'Say "hi"' },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], '"name","note","extra"');
  assert.equal(lines[1], `"'=CMD|calc","ok",""`);
  assert.ok(!lines[1].startsWith('"='));
  assert.ok(lines[2].includes(`"' +SUM(1,2)"`));
  assert.ok(lines[2].includes('""hi""'));
  assert.ok(!csv.includes('undefined'));
});

test('getNextClass picks today next slot or tomorrow first slot', () => {
  // Monday 2026-12-28 10:00 local => next is 6 PM Boxing & MMA
  const mondayMorning = logic.getNextClass(new Date(2026, 11, 28, 10, 0, 0));
  assert.equal(mondayMorning.dayPrefix, 'Today');
  assert.equal(mondayMorning.slot.name, 'Boxing & MMA');
  assert.equal(mondayMorning.slot.time, '6:00 PM');

  // Monday 21:00 => tomorrow (Tuesday) first slot is 6 AM HIIT Blast
  const mondayNight = logic.getNextClass(new Date(2026, 11, 28, 21, 0, 0));
  assert.equal(mondayNight.dayPrefix, 'Tomorrow');
  assert.equal(mondayNight.slot.name, 'HIIT Blast');
  assert.equal(mondayNight.slot.time, '6:00 AM');

  // Sunday after the only class => Monday 6 AM Powerlifting
  const sundayLate = logic.getNextClass(new Date(2026, 11, 27, 12, 0, 0));
  assert.equal(sundayLate.dayPrefix, 'Tomorrow');
  assert.equal(sundayLate.slot.name, 'Powerlifting & Strength');
});
