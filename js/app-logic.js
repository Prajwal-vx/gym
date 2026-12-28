/* ============================================================
   IRONFORGE GYM — Pure application logic (DOM-free)
   ------------------------------------------------------------
   Calculations, validation, record shaping, CSV serialization,
   and schedule lookup extracted from js/app.js so they can be
   unit-tested and reused without a browser.

   Browser: exposes AppLogic globally.
   Node:    exports createAppLogic().
   ============================================================ */
(function (root) {
  'use strict';

  function createAppLogic(security) {
    const FIELD_LIMITS = Object.freeze({
      name: 80,
      phone: 24,
      email: 254,
      choice: 60,
      message: 1000,
      note: 500,
    });

    const BILLING_CYCLES = Object.freeze({
      monthly: { multiplier: 1, note: 'Billed monthly' },
      quarterly: { multiplier: 0.85, note: 'Billed quarterly (save 15%)' },
      annual: { multiplier: 0.75, note: 'Billed annually (save 25%)' },
    });

    const WEEKLY_CLASSES = Object.freeze({
      0: [{ hr: 9, time: '9:00 AM', name: 'Yoga & Mindfulness', coach: 'Priya Nair' }],
      1: [
        { hr: 6, time: '6:00 AM', name: 'Powerlifting & Strength', coach: 'Rajan Sharma' },
        { hr: 9, time: '9:00 AM', name: 'Yoga & Mindfulness', coach: 'Priya Nair' },
        { hr: 18, time: '6:00 PM', name: 'Boxing & MMA', coach: 'Arjun Mehta' },
        { hr: 20, time: '8:00 PM', name: 'HIIT Blast', coach: 'Rajan Sharma' },
      ],
      2: [
        { hr: 6, time: '6:00 AM', name: 'HIIT Blast', coach: 'Rajan Sharma' },
        { hr: 9, time: '9:00 AM', name: 'Boxing & MMA', coach: 'Arjun Mehta' },
        { hr: 18, time: '6:00 PM', name: 'Powerlifting & Strength', coach: 'Rajan Sharma' },
        { hr: 20, time: '8:00 PM', name: 'Yoga & Mindfulness', coach: 'Priya Nair' },
      ],
      3: [
        { hr: 6, time: '6:00 AM', name: 'Powerlifting & Strength', coach: 'Rajan Sharma' },
        { hr: 9, time: '9:00 AM', name: 'Yoga & Mindfulness', coach: 'Priya Nair' },
        { hr: 18, time: '6:00 PM', name: 'HIIT Blast', coach: 'Rajan Sharma' },
        { hr: 20, time: '8:00 PM', name: 'Boxing & MMA', coach: 'Arjun Mehta' },
      ],
      4: [
        { hr: 6, time: '6:00 AM', name: 'Yoga & Mindfulness', coach: 'Priya Nair' },
        { hr: 9, time: '9:00 AM', name: 'HIIT Blast', coach: 'Rajan Sharma' },
        { hr: 18, time: '6:00 PM', name: 'Boxing & MMA', coach: 'Arjun Mehta' },
        { hr: 20, time: '8:00 PM', name: 'Powerlifting & Strength', coach: 'Rajan Sharma' },
      ],
      5: [
        { hr: 6, time: '6:00 AM', name: 'Powerlifting & Strength', coach: 'Rajan Sharma' },
        { hr: 9, time: '9:00 AM', name: 'Yoga & Mindfulness', coach: 'Priya Nair' },
        { hr: 18, time: '6:00 PM', name: 'HIIT Blast', coach: 'Arjun Mehta' },
        { hr: 20, time: '8:00 PM', name: 'Yoga & Mindfulness', coach: 'Priya Nair' },
      ],
      6: [
        { hr: 6, time: '6:00 AM', name: 'HIIT Blast', coach: 'Arjun Mehta' },
        { hr: 9, time: '9:00 AM', name: 'Boxing & MMA', coach: 'Arjun Mehta' },
        { hr: 18, time: '6:00 PM', name: 'Powerlifting & Strength', coach: 'Rajan Sharma' },
        { hr: 20, time: '8:00 PM', name: 'Yoga & Mindfulness', coach: 'Priya Nair' },
      ],
    });

    function clampNumber(value, min, max, fallback) {
      const numeric = Number(value);
      if (!Number.isFinite(numeric) || numeric <= 0) return fallback;
      return Math.min(max, Math.max(min, numeric));
    }

    function validateCoreFields(values) {
      const input = values || {};
      const name = security.clampText(input.name, FIELD_LIMITS.name);
      const phone = security.clampText(input.phone, FIELD_LIMITS.phone);
      const email = security.clampText(input.email, FIELD_LIMITS.email);
      if (!name) {
        return { ok: false, field: 'name', message: '⚠️ Please enter your name.' };
      }
      if (!phone || !security.isValidPhone(phone)) {
        return { ok: false, field: 'phone', message: '⚠️ Please enter a valid phone number.' };
      }
      if (email && !security.isValidEmail(email)) {
        return { ok: false, field: 'email', message: '⚠️ Please enter a valid email address (or leave it empty).' };
      }
      return { ok: true, fields: { name, phone, email } };
    }

    function buildTrialRecord(raw, meta) {
      const input = raw || {};
      const details = meta || {};
      return {
        id: details.id,
        type: 'Trial Booking',
        name: security.clampText(input.name, FIELD_LIMITS.name),
        phone: security.clampText(input.phone, FIELD_LIMITS.phone),
        email: security.clampText(input.email, FIELD_LIMITS.email),
        class: security.clampText(input.class, FIELD_LIMITS.choice),
        date: security.clampText(input.date, 10),
        time: security.clampText(input.time, FIELD_LIMITS.choice),
        note: security.clampText(input.note, FIELD_LIMITS.note),
        timestamp: details.timestamp,
      };
    }

    function buildInquiryRecord(raw, meta) {
      const input = raw || {};
      const details = meta || {};
      return {
        id: details.id,
        type: 'Membership Inquiry',
        name: security.clampText(input.name, FIELD_LIMITS.name),
        phone: security.clampText(input.phone, FIELD_LIMITS.phone),
        email: security.clampText(input.email, FIELD_LIMITS.email),
        plan: security.clampText(input.plan, FIELD_LIMITS.choice),
        goal: security.clampText(input.goal, FIELD_LIMITS.choice),
        experience: security.clampText(input.experience, FIELD_LIMITS.choice),
        note: security.clampText(input.note, FIELD_LIMITS.note),
        timestamp: details.timestamp,
      };
    }

    function buildContactRecord(raw, meta) {
      const input = raw || {};
      const details = meta || {};
      return {
        id: details.id,
        type: 'Contact Message',
        name: security.clampText(input.name, FIELD_LIMITS.name),
        phone: security.clampText(input.phone, FIELD_LIMITS.phone),
        email: security.clampText(input.email, FIELD_LIMITS.email),
        interest: security.clampText(input.interest, FIELD_LIMITS.choice),
        message: security.clampText(input.message, FIELD_LIMITS.message),
        timestamp: details.timestamp,
      };
    }

    function calculateMacroTargets(values) {
      const input = values || {};
      const sex = input.sex === 'male' ? 'male' : 'female';
      const age = clampNumber(input.age, 15, 85, 28);
      const weight = clampNumber(input.weight, 35, 220, 74);
      const height = clampNumber(input.height, 130, 225, 175);
      const allowedActivity = [1.2, 1.375, 1.55, 1.725];
      const rawActivity = Number(input.activity);
      const activity = allowedActivity.includes(rawActivity) ? rawActivity : 1.55;
      const goal = ['cut', 'bulk', 'maintain'].includes(input.goal) ? input.goal : 'maintain';

      const bmr = 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);
      const tdee = Math.round(bmr * activity);
      const targetKcal = Math.max(1200, goal === 'cut' ? tdee - 450 : goal === 'bulk' ? tdee + 300 : tdee);
      const proteinG = Math.round(weight * (goal === 'cut' ? 2.1 : 1.9));
      const fatG = Math.round((targetKcal * 0.25) / 9);
      const carbsG = Math.max(50, Math.round((targetKcal - proteinG * 4 - fatG * 9) / 4));
      const recommendedProgram = goal === 'cut'
        ? 'HIIT Blast'
        : goal === 'bulk'
          ? 'Powerlifting & Strength'
          : 'CrossFit X';

      return { bmr, tdee, targetKcal, proteinG, fatG, carbsG, recommendedProgram };
    }

    function roundTo(value, step) {
      return Math.round(value / step) * step;
    }

    function calculateStrengthZones(weight, reps) {
      const safeWeight = clampNumber(weight, 1, 1000, 100);
      const numericReps = Number(reps);
      const safeReps = Math.min(12, Math.max(1, Math.round(Number.isFinite(numericReps) && numericReps > 0 ? numericReps : 5)));
      const oneRm = security.estimateOneRepMax(safeWeight, safeReps);
      return {
        weight: safeWeight,
        reps: safeReps,
        oneRm,
        heavy: roundTo(oneRm * 0.85, 2.5),
        hypertrophy: roundTo(oneRm * 0.75, 2.5),
        volume: roundTo(oneRm * 0.65, 2.5),
      };
    }

    function getBillingQuote(baseMonthly, cycle) {
      const base = Number(baseMonthly) || 0;
      const selected = Object.prototype.hasOwnProperty.call(BILLING_CYCLES, cycle) ? cycle : 'monthly';
      const option = BILLING_CYCLES[selected];
      return {
        cycle: selected,
        multiplier: option.multiplier,
        price: Math.round(base * option.multiplier),
        note: option.note,
      };
    }

    function serializeRecordsToCsv(rows) {
      if (!Array.isArray(rows) || !rows.length) return '';
      const safeRows = rows.filter(row => row && typeof row === 'object');
      if (!safeRows.length) return '';
      const headers = [...new Set(safeRows.flatMap(row => Object.keys(row)))];
      return [
        headers.map(security.sanitizeCsvCell).join(','),
        ...safeRows.map(row => headers.map(header => security.sanitizeCsvCell(row[header])).join(',')),
      ].join('\n');
    }

    function getNextClass(dateValue) {
      const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
      const now = Number.isNaN(date.getTime()) ? new Date() : date;
      const day = now.getDay();
      const hour = now.getHours() + now.getMinutes() / 60;
      const todaySlots = WEEKLY_CLASSES[day] || WEEKLY_CLASSES[1];
      let slot = todaySlots.find(item => item.hr > hour);
      let dayPrefix = 'Today';
      if (!slot) {
        const tomorrowSlots = WEEKLY_CLASSES[(day + 1) % 7] || WEEKLY_CLASSES[1];
        slot = tomorrowSlots[0];
        dayPrefix = 'Tomorrow';
      }
      return { dayPrefix, slot };
    }

    return {
      FIELD_LIMITS,
      BILLING_CYCLES,
      WEEKLY_CLASSES,
      clampNumber,
      validateCoreFields,
      buildTrialRecord,
      buildInquiryRecord,
      buildContactRecord,
      calculateMacroTargets,
      calculateStrengthZones,
      getBillingQuote,
      serializeRecordsToCsv,
      getNextClass,
    };
  }

  const api = { createAppLogic };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.createAppLogic = createAppLogic;
    root.AppLogic = createAppLogic({
      clampText: root.clampText,
      isValidPhone: root.isValidPhone,
      isValidEmail: root.isValidEmail,
      estimateOneRepMax: root.estimateOneRepMax,
      sanitizeCsvCell: root.sanitizeCsvCell,
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
