/* ============================================================
   IRONFORGE GYM — Member domain service (DOM-free)
   ------------------------------------------------------------
   Owns member accounts, sessions, plans, payments, class
   bookings, and PR records. It performs no rendering and shows
   no toasts; the UI layer (js/members.js) translates the
   structured results into DOM updates and user messages.

   Browser: exposes MemberService globally.
   Node:    exports createMemberService() for unit tests.
   ============================================================ */
(function (root) {
  'use strict';

  const VALID_PLANS = Object.freeze({
    Starter: 1499,
    Elite: 2999,
    Champion: 4999,
  });
  const CLASS_CAP = 16;
  const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
  const MAX_PR_ENTRIES = 20;
  const MAX_NOTIFICATIONS = 6;
  const MAX_PASSWORD_LENGTH = 256;

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function createMemberService(deps) {
    const store = deps.store;
    const security = deps.security;
    const now = typeof deps.now === 'function' ? deps.now : () => new Date();

    const STORAGE = store.STORAGE;
    const MAX_RECORDS = store.MAX_RECORDS;

    function nowDate() {
      const value = now();
      const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
      return Number.isNaN(date.getTime()) ? new Date() : date;
    }

    function nowMs() {
      return nowDate().getTime();
    }

    function dateOnly(dateValue) {
      return new Date(dateValue).toISOString().slice(0, 10);
    }

    function addDays(dateValue, days) {
      const date = new Date(dateValue);
      if (Number.isNaN(date.getTime())) return '';
      date.setDate(date.getDate() + days);
      return date.toISOString().slice(0, 10);
    }

    function planAmount(plan) {
      return hasOwn(VALID_PLANS, plan) ? VALID_PLANS[plan] : null;
    }

    function snapshotMember(member, expiresAt) {
      return {
        id: member.id,
        name: member.name,
        email: member.email,
        phone: member.phone,
        plan: member.plan,
        amount: member.amount,
        lastPaymentDate: member.lastPaymentDate,
        nextDueDate: member.nextDueDate,
        createdAt: member.createdAt,
        expiresAt,
        notifications: Array.isArray(member.notifications) ? member.notifications : [],
        prs: Array.isArray(member.prs) ? member.prs : [],
      };
    }

    function setCurrentMember(member) {
      if (!member) return store.removeData(STORAGE.memberSession);
      const session = snapshotMember(member, nowMs() + SESSION_TTL_MS);
      return store.setObject(STORAGE.memberSession, session, { silent: true });
    }

    function getCurrentMember() {
      const session = store.getObject(STORAGE.memberSession, null);
      if (!session || session.id == null) return null;
      if (!Number.isFinite(session.expiresAt) || session.expiresAt <= nowMs()) {
        store.removeData(STORAGE.memberSession);
        return null;
      }
      const members = store.getData(STORAGE.members);
      const member = members.find(item => item && item.id === session.id);
      if (!member) {
        store.removeData(STORAGE.memberSession);
        return null;
      }
      // The member record is the source of truth; the session only carries
      // identity + expiry so plan/payment updates never render stale data.
      return snapshotMember(member, session.expiresAt);
    }

    function saveMemberRecord(member) {
      if (!member || member.id == null) return false;
      const members = store.getData(STORAGE.members);
      const index = members.findIndex(item => item && item.id === member.id);
      if (index >= 0) members[index] = member;
      else members.unshift(member);
      return store.replaceData(STORAGE.members, members);
    }

    function mutateMember(memberId, mutate) {
      const members = store.getData(STORAGE.members);
      const index = members.findIndex(item => item && item.id === memberId);
      if (index < 0) return { ok: false, reason: 'not_found' };
      const member = members[index];
      mutate(member);
      if (!store.replaceData(STORAGE.members, members)) {
        return { ok: false, reason: 'storage' };
      }
      if (getCurrentMember()?.id === member.id) setCurrentMember(member);
      return { ok: true, member };
    }

    function pushNotification(member, type, message) {
      const notifications = Array.isArray(member.notifications) ? member.notifications : [];
      member.notifications = [
        { id: store.newId(), type, message, createdAt: nowDate().toISOString() },
        ...notifications,
      ].slice(0, MAX_NOTIFICATIONS);
    }

    async function ensureMemberSeedData() {
      const existing = store.getData(STORAGE.members);
      if (existing.length > 0) return existing;

      let passwordHash;
      try {
        passwordHash = await security.hashMemberPassword('ironforge123');
      } catch (err) {
        console.error('Failed to hash demo password:', err);
        return [];
      }

      const createdAt = nowDate();
      const nextDueDate = addDays(createdAt, 4);
      const lastPaymentDate = dateOnly(createdAt.getTime() - 20 * 86400000);
      const sample = {
        id: store.newId(),
        name: 'Aarav Sharma',
        email: 'member@ironforge.in',
        phone: '+91 98765 43210',
        plan: 'Elite',
        password: passwordHash,
        amount: VALID_PLANS.Elite,
        lastPaymentDate,
        nextDueDate,
        createdAt: createdAt.toISOString(),
        notifications: [{
          id: store.newId(),
          type: 'payment',
          message: security.createPaymentReminderText('Elite', VALID_PLANS.Elite, nextDueDate),
          createdAt: createdAt.toISOString(),
        }],
        prs: [
          { id: store.newId(), lift: 'Back Squat', weight: 120, reps: 5, oneRm: 140, date: dateOnly(createdAt) },
          { id: store.newId(), lift: 'Bench Press', weight: 85, reps: 5, oneRm: 99, date: dateOnly(createdAt) },
          { id: store.newId(), lift: 'Deadlift', weight: 150, reps: 3, oneRm: 165, date: dateOnly(createdAt) },
        ],
      };

      if (!store.replaceData(STORAGE.members, [sample], { silent: true })) return [];
      return [sample];
    }

    function getMemberStatus(member) {
      const dueDate = member && member.nextDueDate ? member.nextDueDate : null;
      return security.getMembershipStatus(dueDate);
    }

    async function getMemberByCredentials(email, phone, password) {
      const memberEmail = String(email || '').trim().toLowerCase();
      const memberPhone = security.normalizePhoneDigits(phone);
      const memberPassword = String(password || '').trim();
      if (!memberEmail && !memberPhone) return null;

      const members = store.getData(STORAGE.members);
      const candidate = members.find(member => {
        if (!member) return false;
        const matchesEmail = memberEmail && String(member.email || '').trim().toLowerCase() === memberEmail;
        const matchesPhone = memberPhone && security.normalizePhoneDigits(member.phone) === memberPhone;
        return Boolean(matchesEmail || matchesPhone);
      });
      if (!candidate) return null;

      if (candidate.password && typeof candidate.password === 'object' && candidate.password.v === 1) {
        const isValid = await security.verifyMemberPassword(memberPassword, candidate.password);
        return isValid ? candidate : null;
      }

      let legacyPlaintext = null;
      if (candidate.password && typeof candidate.password === 'object' && candidate.password.v === 0) {
        legacyPlaintext = candidate.password.plaintext;
      } else if (typeof candidate.password === 'string') {
        legacyPlaintext = candidate.password;
      }
      if (legacyPlaintext == null || legacyPlaintext !== memberPassword) return null;

      // Upgrade legacy plaintext local records to the PBKDF2 verifier.
      try {
        candidate.password = await security.hashMemberPassword(memberPassword);
        if (!saveMemberRecord(candidate)) return null;
      } catch (err) {
        console.error('Could not upgrade legacy member password:', err);
        return null;
      }
      return candidate;
    }

    function findDuplicateMember(members, email, phoneDigits) {
      return members.find(member => {
        if (!member) return false;
        const sameEmail = email && String(member.email || '').toLowerCase() === email.toLowerCase();
        const samePhone = phoneDigits && security.normalizePhoneDigits(member.phone) === phoneDigits;
        return Boolean(sameEmail || samePhone);
      });
    }

    async function registerMember(input) {
      const raw = input || {};
      const name = security.clampText(raw.name, 80);
      const email = security.clampText(raw.email, 254);
      const phone = security.clampText(raw.phone, 24);
      const plan = hasOwn(VALID_PLANS, raw.plan) ? raw.plan : 'Starter';
      const password = String(raw.password || '').trim();

      if (!name) return { ok: false, code: 'INVALID_NAME', message: '⚠️ Please enter your full name.' };
      if (!security.isValidEmail(email)) return { ok: false, code: 'INVALID_EMAIL', message: '⚠️ Please enter a valid email address.' };
      if (!security.isValidPhone(phone)) return { ok: false, code: 'INVALID_PHONE', message: '⚠️ Please enter a valid phone number.' };
      if (password.length < 8) return { ok: false, code: 'WEAK_PASSWORD', message: '⚠️ Password must be at least 8 characters.' };
      if (password.length > MAX_PASSWORD_LENGTH) return { ok: false, code: 'PASSWORD_TOO_LONG', message: '⚠️ Password must be at most ' + MAX_PASSWORD_LENGTH + ' characters.' };

      const phoneDigits = security.normalizePhoneDigits(phone);
      const duplicateMessage = '⚠️ This member already exists. Please log in instead.';
      if (findDuplicateMember(store.getData(STORAGE.members), email, phoneDigits)) {
        return { ok: false, code: 'DUPLICATE_MEMBER', message: duplicateMessage };
      }

      let passwordHash;
      try {
        passwordHash = await security.hashMemberPassword(password);
      } catch (err) {
        console.error('Failed to hash password:', err);
        return { ok: false, code: 'HASH_FAILED', message: '⚠️ Security error: could not secure password. Please try a modern browser.' };
      }

      // Re-check after the async hash to close the double-submit race.
      if (findDuplicateMember(store.getData(STORAGE.members), email, phoneDigits)) {
        return { ok: false, code: 'DUPLICATE_MEMBER', message: duplicateMessage };
      }

      const createdAt = nowDate();
      const member = {
        id: store.newId(),
        name,
        email: email.trim(),
        phone: phone.trim(),
        plan,
        password: passwordHash,
        amount: VALID_PLANS[plan],
        lastPaymentDate: dateOnly(createdAt),
        nextDueDate: addDays(createdAt, 30),
        createdAt: createdAt.toISOString(),
        notifications: [{
          id: store.newId(),
          type: 'info',
          message: 'Welcome to IRONFORGE! Your membership is active and your profile is ready.',
          createdAt: createdAt.toISOString(),
        }],
      };

      if (!saveMemberRecord(member)) {
        return { ok: false, code: 'STORAGE_FAILED', message: '⚠️ Could not save your membership. Browser storage may be full or unavailable.' };
      }
      setCurrentMember(member);
      return { ok: true, member };
    }

    function sendMemberReminder(memberId) {
      const result = mutateMember(memberId, member => {
        const message = security.createPaymentReminderText(member.plan, member.amount, member.nextDueDate);
        pushNotification(member, 'payment', message);
      });
      if (!result.ok) return { ok: false, code: result.reason === 'not_found' ? 'MEMBER_NOT_FOUND' : 'STORAGE_FAILED' };
      return { ok: true, member: result.member };
    }

    function markMemberPaid(memberId) {
      const today = dateOnly(nowDate());
      const result = mutateMember(memberId, member => {
        member.lastPaymentDate = today;
        member.nextDueDate = addDays(today, 30);
        pushNotification(member, 'info', 'Payment received. Your membership is active until ' + member.nextDueDate + '.');
      });
      if (!result.ok) return { ok: false, code: result.reason === 'not_found' ? 'MEMBER_NOT_FOUND' : 'STORAGE_FAILED' };
      return { ok: true, member: result.member };
    }

    function switchMemberPlan(memberId, plan) {
      if (!hasOwn(VALID_PLANS, plan)) return { ok: false, code: 'INVALID_PLAN' };
      const result = mutateMember(memberId, member => {
        member.plan = plan;
        member.amount = VALID_PLANS[plan];
        pushNotification(member, 'info', 'Plan updated to ' + plan + ' (₹' + VALID_PLANS[plan].toLocaleString('en-IN') + '/mo).');
      });
      if (!result.ok) return { ok: false, code: result.reason === 'not_found' ? 'MEMBER_NOT_FOUND' : 'STORAGE_FAILED' };
      return { ok: true, member: result.member };
    }

    /* ---------- Class bookings (16-athlete cap) ---------- */

    function getClassBookings() {
      return store.getData(STORAGE.classBookings).filter(item => item && typeof item === 'object');
    }

    function makeSlotKey(day, time, program) {
      return `${day}|${time}|${program}`;
    }

    function getSlotBookingCount(slotKey) {
      return getClassBookings().filter(booking => booking.slotKey === slotKey).length;
    }

    function isMemberBooked(memberId, slotKey) {
      if (memberId == null) return false;
      return getClassBookings().some(booking => booking.memberId === memberId && booking.slotKey === slotKey);
    }

    function toggleMemberClassBooking(memberId, day, time, program) {
      if (memberId == null) return { ok: false, code: 'NOT_LOGGED_IN' };
      const cleanDay = security.clampText(day, 20);
      const cleanTime = security.clampText(time, 20);
      const cleanProgram = security.clampText(program, 60);
      if (!cleanDay || !cleanTime || !cleanProgram) {
        return { ok: false, code: 'INVALID_SLOT', message: '⚠️ Invalid class slot.' };
      }
      const slotKey = makeSlotKey(cleanDay, cleanTime, cleanProgram);
      const bookings = getClassBookings();
      const existingIndex = bookings.findIndex(booking => booking.memberId === memberId && booking.slotKey === slotKey);

      if (existingIndex >= 0) {
        bookings.splice(existingIndex, 1);
        if (!store.replaceData(STORAGE.classBookings, bookings)) {
          return { ok: false, code: 'STORAGE_FAILED' };
        }
        return { ok: true, action: 'cancelled', slotKey, day: cleanDay, time: cleanTime, program: cleanProgram };
      }

      const currentCount = bookings.filter(booking => booking.slotKey === slotKey).length;
      if (currentCount >= CLASS_CAP) {
        return { ok: false, code: 'CLASS_FULL', message: '⚠️ This class is at the 16-athlete cap.' };
      }

      bookings.unshift({
        id: store.newId(),
        memberId,
        slotKey,
        day: cleanDay,
        time: cleanTime,
        program: cleanProgram,
        bookedAt: nowDate().toISOString(),
      });
      if (bookings.length > MAX_RECORDS) bookings.length = MAX_RECORDS;
      if (!store.replaceData(STORAGE.classBookings, bookings)) {
        return { ok: false, code: 'STORAGE_FAILED' };
      }
      return { ok: true, action: 'booked', slotKey, day: cleanDay, time: cleanTime, program: cleanProgram };
    }

    /* ---------- Strength PR tracker ---------- */

    function saveMemberPr(memberId, lift, weight, reps) {
      if (memberId == null) return { ok: false, code: 'NOT_LOGGED_IN' };
      const cleanLift = security.clampText(lift, 60);
      const numericWeight = Number(weight);
      const numericReps = Number(reps);
      const normalizedReps = Math.min(12, Math.max(1, Math.round(Number.isFinite(numericReps) ? numericReps : 1)));
      if (!cleanLift || !Number.isFinite(numericWeight) || numericWeight <= 0 || numericWeight > 1000) {
        return { ok: false, code: 'INVALID_PR', message: '⚠️ Enter a valid lift and weight.' };
      }
      const entry = {
        id: store.newId(),
        lift: cleanLift,
        weight: numericWeight,
        reps: normalizedReps,
        oneRm: security.estimateOneRepMax(numericWeight, normalizedReps),
        date: dateOnly(nowDate()),
      };
      const result = mutateMember(memberId, member => {
        member.prs = [entry, ...(Array.isArray(member.prs) ? member.prs : [])].slice(0, MAX_PR_ENTRIES);
      });
      if (!result.ok) return { ok: false, code: result.reason === 'not_found' ? 'MEMBER_NOT_FOUND' : 'STORAGE_FAILED' };
      return { ok: true, member: result.member, entry };
    }

    function deleteMemberPr(memberId, prId) {
      if (memberId == null) return { ok: false, code: 'NOT_LOGGED_IN' };
      const numericId = Number(prId);
      if (!Number.isFinite(numericId)) return { ok: false, code: 'INVALID_PR' };
      const result = mutateMember(memberId, member => {
        member.prs = (Array.isArray(member.prs) ? member.prs : []).filter(pr => pr && pr.id !== numericId);
      });
      if (!result.ok) return { ok: false, code: result.reason === 'not_found' ? 'MEMBER_NOT_FOUND' : 'STORAGE_FAILED' };
      return { ok: true, member: result.member };
    }

    return {
      VALID_PLANS,
      CLASS_CAP,
      SESSION_TTL_MS,
      addDays,
      planAmount,
      ensureMemberSeedData,
      getMemberStatus,
      getMemberByCredentials,
      registerMember,
      getCurrentMember,
      setCurrentMember,
      saveMemberRecord,
      sendMemberReminder,
      markMemberPaid,
      switchMemberPlan,
      getClassBookings,
      makeSlotKey,
      getSlotBookingCount,
      isMemberBooked,
      toggleMemberClassBooking,
      saveMemberPr,
      deleteMemberPr,
    };
  }

  function browserDeps() {
    return {
      store: root.SiteStore,
      security: {
        clampText: root.clampText,
        isValidEmail: root.isValidEmail,
        isValidPhone: root.isValidPhone,
        normalizePhoneDigits: root.normalizePhoneDigits,
        getMembershipStatus: root.getMembershipStatus,
        createPaymentReminderText: root.createPaymentReminderText,
        hashMemberPassword: root.hashMemberPassword,
        verifyMemberPassword: root.verifyMemberPassword,
        estimateOneRepMax: root.estimateOneRepMax,
      },
    };
  }

  const api = { VALID_PLANS, CLASS_CAP, SESSION_TTL_MS, createMemberService };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    for (const key of Object.keys(api)) root[key] = api[key];
    root.MemberService = createMemberService(browserDeps());
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
