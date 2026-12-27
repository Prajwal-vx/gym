/* ============================================================
   IRONFORGE GYM — Member account feature
   Member session, registration, membership state, and dashboard actions.
============================================================ */

function formatCurrency(amount) {
  const num = Number(amount) || 0;
  return '₹' + num.toLocaleString('en-IN');
}

function addDays(dateValue, days) {
  const date = new Date(dateValue);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

async function ensureMemberSeedData() {
  const members = getData(STORAGE.members);
  if (members.length > 0) return members;

  const now = new Date();
  // Hash the demo password for security
  let passwordHash = null;
  try {
    passwordHash = await hashMemberPassword('ironforge123');
  } catch (err) {
    console.error('Failed to hash demo password:', err);
    // Fallback to plaintext if crypto fails (should not happen in modern browsers)
    passwordHash = { v: 0, plaintext: 'ironforge123' };
  }

  const sample = {
    id: Date.now(),
    name: 'Aarav Sharma',
    email: 'member@ironforge.in',
    phone: '+91 98765 43210',
    plan: 'Elite',
    password: passwordHash,
    amount: 2999,
    lastPaymentDate: new Date(now.getTime() - 20 * 86400000).toISOString().slice(0, 10),
    nextDueDate: addDays(now, 4),
    createdAt: now.toISOString(),
    notifications: [
      { id: Date.now() + 1, type: 'payment', message: createPaymentReminderText('Elite', 2999, addDays(now, 4)), createdAt: now.toISOString() },
    ],
    prs: [
      { id: Date.now() + 2, lift: 'Back Squat', weight: 120, reps: 5, oneRm: 140, date: now.toISOString().slice(0, 10) },
      { id: Date.now() + 3, lift: 'Bench Press', weight: 85, reps: 5, oneRm: 99, date: now.toISOString().slice(0, 10) },
      { id: Date.now() + 4, lift: 'Deadlift', weight: 150, reps: 3, oneRm: 165, date: now.toISOString().slice(0, 10) },
    ],
  };

  localStorage.setItem(STORAGE.members, JSON.stringify([sample]));
  return [sample];
}

function getCurrentMember() {
  try {
    const raw = localStorage.getItem(STORAGE.memberSession);
    if (!raw) return null;
    const session = JSON.parse(raw);
    return session && session.id ? session : null;
  } catch (err) {
    return null;
  }
}

const VALID_PLANS = Object.freeze({
  Starter: 1499,
  Elite: 2999,
  Champion: 4999,
});

function setCurrentMember(member) {
  if (!member) {
    localStorage.removeItem(STORAGE.memberSession);
    return;
  }
  const safeSession = {
    id: member.id,
    name: member.name,
    email: member.email,
    phone: member.phone,
    plan: member.plan,
    amount: member.amount,
    lastPaymentDate: member.lastPaymentDate,
    nextDueDate: member.nextDueDate,
    createdAt: member.createdAt,
    notifications: Array.isArray(member.notifications) ? member.notifications : [],
    prs: Array.isArray(member.prs) ? member.prs : [],
  };
  localStorage.setItem(STORAGE.memberSession, JSON.stringify(safeSession));
}

function getMemberStatus(member) {
  const dueDate = member && member.nextDueDate ? member.nextDueDate : null;
  return getMembershipStatus(dueDate);
}

async function getMemberByCredentials(email, phone, password) {
  const memberEmail = String(email || '').trim().toLowerCase();
  const memberPhone = String(phone || '').trim().replace(/[^0-9]/g, '');
  const memberPassword = String(password || '').trim();
  if (!memberEmail && !memberPhone) return null;
  const members = getData(STORAGE.members);
  const candidate = members.find(member => {
    const matchesEmail = memberEmail && member.email && member.email.toLowerCase() === memberEmail;
    const matchesPhone = memberPhone && member.phone && member.phone.replace(/[^0-9]/g, '') === memberPhone;
    return matchesEmail || matchesPhone;
  });
  if (!candidate) return null;

  // Check password - handle both hashed (v1) and legacy plaintext (v0)
  if (candidate.password && typeof candidate.password === 'object' && candidate.password.v === 1) {
    const isValid = await verifyMemberPassword(memberPassword, candidate.password);
    return isValid ? candidate : null;
  } else if (candidate.password && typeof candidate.password === 'object' && candidate.password.v === 0) {
    // Legacy plaintext - should be migrated, but accept for now
    return candidate.password.plaintext === memberPassword ? candidate : null;
  } else if (typeof candidate.password === 'string') {
    // Very old plaintext - accept for migration
    return candidate.password === memberPassword ? candidate : null;
  }
  return null;
}

function saveMemberRecord(member) {
  const members = getData(STORAGE.members);
  const idx = members.findIndex(item => item.id === member.id);
  if (idx >= 0) {
    members[idx] = member;
  } else {
    members.unshift(member);
  }
  localStorage.setItem(STORAGE.members, JSON.stringify(members));
  return member;
}

function renderMemberNotifications(member) {
  const list = document.getElementById('member-notifications');
  if (!list) return;
  const notifications = Array.isArray(member.notifications) ? member.notifications : [];
  if (!notifications.length) {
    list.innerHTML = '<div class="member-empty">No payment reminders yet.</div>';
    return;
  }
  list.innerHTML = notifications.slice(0, 5).map(item => `
    <div class="member-notice">
      <span class="notice-pill ${item.type === 'payment' ? 'payment' : 'info'}">${item.type === 'payment' ? 'Payment' : 'Info'}</span>
      <p>${escapeHtml(item.message || 'Membership update')}</p>
      <small>${new Date(item.createdAt || Date.now()).toLocaleDateString()}</small>
    </div>
  `).join('');
}

function renderMemberDashboard() {
  const member = getCurrentMember();
  const panel = document.getElementById('memberDashboard');
  if (!panel) return;
  const contact = document.getElementById('contact');
  if (contact && !document.getElementById('main-content')?.contains(panel)) contact.before(panel);
  if (!member) {
    panel.hidden = true;
    return;
  }
  const status = getMemberStatus(member);
  const summaryStatus = document.getElementById('member-status');
  const nameEl = document.getElementById('member-name');
  const planEl = document.getElementById('member-plan');
  const dueEl = document.getElementById('member-next-due');
  const amountEl = document.getElementById('member-amount');
  const balanceEl = document.getElementById('member-balance');
  if (summaryStatus) {
    summaryStatus.textContent = status.label;
    summaryStatus.className = 'member-badge ' + status.state;
  }
  if (nameEl) nameEl.textContent = member.name;
  if (planEl) planEl.textContent = member.plan;
  if (dueEl) dueEl.textContent = member.nextDueDate;
  if (amountEl) amountEl.textContent = formatCurrency(member.amount);
  if (balanceEl) balanceEl.textContent = status.state === 'overdue' ? 'Needs attention. Please settle the outstanding payment.' : status.message;
  const planSelect = document.getElementById('member-plan-select');
  if (planSelect) planSelect.value = member.plan || 'Elite';
  const passIdEl = document.getElementById('member-pass-id');
  if (passIdEl) passIdEl.textContent = 'ID: #IF-' + String(member.id).slice(-4).padStart(4, '0');
  const accessEl = document.getElementById('member-access-badge');
  if (accessEl) {
    const has247 = member.plan === 'Elite' || member.plan === 'Champion';
    accessEl.textContent = has247 ? '24/7 Keycard Active' : 'Staffed Hours (6 AM – 10 PM)';
    accessEl.classList.toggle('is-limited', !has247);
  }
  renderMemberNotifications(member);
  renderMemberBookings(member);
  renderMemberPrs(member);
  if (typeof refreshTimetableUI === 'function') refreshTimetableUI();
  const wasHidden = panel.hidden;
  panel.hidden = false;
  if (wasHidden) panel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

function refreshAdminMemberList() {
  const members = getData(STORAGE.members);
  const list = document.getElementById('admin-members-list');
  if (!list) return;
  const page = adminPage('admin-members-list', members, ['name', 'email', 'phone', 'plan'], refreshAdminMemberList);
  if (!members.length) {
    list.innerHTML = '<div class="member-empty">No members yet.</div>';
    return;
  }

  if (!page.items.length) {
    list.innerHTML = '<div class="member-empty">No members match your search.</div>';
    return;
  }
  list.innerHTML = page.items.map(member => {
    const status = getMemberStatus(member);
    return `
      <div class="member-admin-row">
        <div class="member-admin-main">
          <h4>${escapeHtml(member.name)}</h4>
          <p>${escapeHtml(member.email)} • ${escapeHtml(member.plan)}</p>
          <small class="member-status-badge ${status.state}">${status.label}</small>
        </div>
        <div class="member-meta">
          <span>Due: ${escapeHtml(member.nextDueDate || 'No date')}</span>
          <span>Amount: ${formatCurrency(member.amount)}</span>
          <span>Phone: ${escapeHtml(member.phone || 'N/A')}</span>
        </div>
        <div class="member-admin-actions">
          <button type="button" data-member-action="remind" data-member-id="${member.id}">Send reminder</button>
          <button type="button" data-member-action="pay" data-member-id="${member.id}">Mark paid</button>
        </div>
      </div>
    `;
  }).join('');
}

function refreshAdminMemberStats() {
  const members = getData(STORAGE.members);
  const totalEl = document.getElementById('total-members');
  const dueSoonEl = document.getElementById('due-soon-members');
  const overdueEl = document.getElementById('overdue-members');
  if (totalEl) totalEl.textContent = String(members.length);
  if (dueSoonEl) dueSoonEl.textContent = String(members.filter(m => getMemberStatus(m).state === 'dueSoon').length);
  if (overdueEl) overdueEl.textContent = String(members.filter(m => getMemberStatus(m).state === 'overdue').length);
}

function refreshAllMemberData() {
  renderMemberDashboard();
  refreshAdminMemberList();
  refreshAdminMemberStats();
}

function openMemberLoginModal() {
  const modal = document.getElementById('authModal');
  if (modal) {
    lastModalTrigger = document.activeElement;
    modal.classList.add('active');
    modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'authModalTitle');
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => modal.querySelector('input, button')?.focus());
  }
}

function toggleMemberAuth(mode) {
  const loginPanel = document.getElementById('member-login-panel');
  const registerPanel = document.getElementById('member-register-panel');
  if (loginPanel) loginPanel.hidden = mode !== 'login';
  if (registerPanel) registerPanel.hidden = mode !== 'register';
  document.getElementById('member-login-tab')?.setAttribute('aria-selected', String(mode === 'login'));
  document.getElementById('member-register-tab')?.setAttribute('aria-selected', String(mode === 'register'));
  document.getElementById('member-login-tab')?.classList.toggle('active', mode === 'login');
  document.getElementById('member-register-tab')?.classList.toggle('active', mode === 'register');
}

async function handleMemberLogin(event) {
  event.preventDefault();
  const email = document.getElementById('member-email')?.value || '';
  const phone = document.getElementById('member-phone')?.value || '';
  const password = document.getElementById('member-password')?.value || '';
  const member = await getMemberByCredentials(email, phone, password);
  if (!member) {
    showToast('❌ Invalid member login. Try the demo account or sign up.');
    return;
  }
  setCurrentMember(member);
  closeModal('authModal');
  renderMemberDashboard();
  showToast('Welcome back, ' + member.name + '.');
}

async function handleMemberRegister(event) {
  event.preventDefault();
  const name = clampText(document.getElementById('new-member-name')?.value || '', 80);
  const email = clampText(document.getElementById('new-member-email')?.value || '', 254);
  const phone = clampText(document.getElementById('new-member-phone')?.value || '', 24);
  const rawPlan = document.getElementById('new-member-plan')?.value || 'Starter';
  const plan = Object.prototype.hasOwnProperty.call(VALID_PLANS, rawPlan) ? rawPlan : 'Starter';
  const password = String(document.getElementById('new-member-password')?.value || '');
  if (!name) {
    showToast('⚠️ Please enter your full name.');
    return;
  }
  if (!isValidEmail(email)) {
    showToast('⚠️ Please enter a valid email address.');
    return;
  }
  if (!isValidPhone(phone)) {
    showToast('⚠️ Please enter a valid phone number.');
    return;
  }
  if (password.trim().length < 8) {
    showToast('⚠️ Password must be at least 8 characters.');
    return;
  }

  const members = getData(STORAGE.members);
  const phoneDigits = phone.replace(/[^0-9]/g, '');
  const exists = members.find(member =>
    (member.email && member.email.toLowerCase() === email.toLowerCase()) ||
    (member.phone && member.phone.replace(/[^0-9]/g, '') === phoneDigits)
  );
  if (exists) {
    showToast('⚠️ This member already exists. Please log in instead.');
    toggleMemberAuth('login');
    return;
  }

  let passwordHash = null;
  try {
    passwordHash = await hashMemberPassword(password.trim());
  } catch (err) {
    console.error('Failed to hash password:', err);
    showToast('⚠️ Security error: could not secure password. Please try a modern browser.');
    return;
  }

  const amount = VALID_PLANS[plan];
  const member = {
    id: Date.now(),
    name,
    email: email.trim(),
    phone: phone.trim(),
    plan,
    password: passwordHash,
    amount,
    lastPaymentDate: new Date().toISOString().slice(0, 10),
    nextDueDate: addDays(new Date(), 30),
    createdAt: new Date().toISOString(),
    notifications: [{ id: Date.now(), type: 'info', message: 'Welcome to IRONFORGE! Your membership is active and your profile is ready.', createdAt: new Date().toISOString() }],
  };

  saveMemberRecord(member);
  setCurrentMember(member);
  document.getElementById('member-register-form')?.reset();
  closeModal('authModal');
  renderMemberDashboard();
  showToast('✅ Membership created successfully.');
}

function sendMemberReminder(memberId) {
  const members = getData(STORAGE.members);
  const member = members.find(item => item.id === Number(memberId));
  if (!member) return;
  const message = createPaymentReminderText(member.plan, member.amount, member.nextDueDate);
  member.notifications = [{ id: Date.now(), type: 'payment', message, createdAt: new Date().toISOString() }, ...(member.notifications || [])].slice(0, 6);
  localStorage.setItem(STORAGE.members, JSON.stringify(members));
  if (getCurrentMember()?.id === member.id) setCurrentMember(member);
  renderMemberDashboard();
  refreshAdminMemberList();
  showToast('Reminder sent to ' + member.name + '.');
}

function markMemberPaid(memberId) {
  const members = getData(STORAGE.members);
  const member = members.find(item => item.id === Number(memberId));
  if (!member) return;
  const today = new Date().toISOString().slice(0, 10);
  member.lastPaymentDate = today;
  member.nextDueDate = addDays(today, 30);
  member.notifications = [{ id: Date.now(), type: 'info', message: 'Payment received. Your membership is active until ' + member.nextDueDate + '.', createdAt: new Date().toISOString() }, ...(member.notifications || [])].slice(0, 6);
  localStorage.setItem(STORAGE.members, JSON.stringify(members));
  if (getCurrentMember()?.id === member.id) setCurrentMember(member);
  renderMemberDashboard();
  refreshAdminMemberList();
  showToast('Payment recorded for ' + member.name + '.');
}

function switchMemberPlan() {
  const current = getCurrentMember();
  const select = document.getElementById('member-plan-select');
  if (!current || !select) return;
  const rawPlan = select.value;
  if (!Object.prototype.hasOwnProperty.call(VALID_PLANS, rawPlan)) return;
  const newPlan = rawPlan;
  const newAmount = VALID_PLANS[newPlan];
  const members = getData(STORAGE.members);
  const member = members.find(item => item.id === current.id);
  if (!member) return;
  member.plan = newPlan;
  member.amount = newAmount;
  member.notifications = [{
    id: Date.now(),
    type: 'info',
    message: 'Plan updated to ' + newPlan + ' (' + formatCurrency(newAmount) + '/mo).',
    createdAt: new Date().toISOString(),
  }, ...(member.notifications || [])].slice(0, 6);
  localStorage.setItem(STORAGE.members, JSON.stringify(members));
  setCurrentMember(member);
  renderMemberDashboard();
  refreshAdminMemberList();
  showToast('Membership plan updated to ' + newPlan + '.');
}

function handleMemberDashboardAction(event) {
  const item = event.target.closest('[data-member-action]');
  if (!item) return;
  const id = Number(item.dataset.memberId);
  const action = item.dataset.memberAction;
  if (action === 'remind') sendMemberReminder(id);
  if (action === 'pay') markMemberPaid(id);
}

function logoutMember() {
  setCurrentMember(null);
  renderMemberDashboard();
  if (typeof refreshTimetableUI === 'function') refreshTimetableUI();
  showToast('👋 Member session ended.');
}

function fillDemoMemberCredentials() {
  const emailEl = document.getElementById('member-email');
  const passEl = document.getElementById('member-password');
  if (emailEl) emailEl.value = 'member@ironforge.in';
  if (passEl) passEl.value = 'ironforge123';
  passEl?.focus();
}

/* ===== CLASS BOOKINGS (16-ATHLETE CAP) ===== */
const CLASS_CAP = 16;

function getClassBookings() {
  return getData(STORAGE.classBookings);
}

function makeSlotKey(day, time, program) {
  return `${day}|${time}|${program}`;
}

function getSlotBookingCount(slotKey) {
  return getClassBookings().filter(b => b.slotKey === slotKey).length;
}

function isMemberBooked(memberId, slotKey) {
  if (!memberId) return false;
  return getClassBookings().some(b => b.memberId === memberId && b.slotKey === slotKey);
}

function toggleMemberClassBooking(day, time, program) {
  const member = getCurrentMember();
  if (!member) return false;
  const slotKey = makeSlotKey(day, time, program);
  const bookings = getClassBookings();
  const existingIdx = bookings.findIndex(b => b.memberId === member.id && b.slotKey === slotKey);

  if (existingIdx >= 0) {
    bookings.splice(existingIdx, 1);
    localStorage.setItem(STORAGE.classBookings, JSON.stringify(bookings));
    renderMemberBookings(member);
    if (typeof refreshTimetableUI === 'function') refreshTimetableUI();
    showToast(`Cancelled spot for ${program} (${day} ${time}).`);
    return true;
  }

  const currentCount = bookings.filter(b => b.slotKey === slotKey).length;
  if (currentCount >= CLASS_CAP) {
    showToast('⚠️ This class is at the 16-athlete cap.');
    return false;
  }

  bookings.unshift({
    id: Date.now(),
    memberId: member.id,
    slotKey,
    day,
    time,
    program,
    bookedAt: new Date().toISOString(),
  });
  if (bookings.length > MAX_RECORDS) bookings.length = MAX_RECORDS;
  localStorage.setItem(STORAGE.classBookings, JSON.stringify(bookings));
  renderMemberBookings(member);
  if (typeof refreshTimetableUI === 'function') refreshTimetableUI();
  showToast(`Spot reserved: ${program} (${day} at ${time}).`);
  return true;
}

function renderMemberBookings(member) {
  const list = document.getElementById('member-bookings');
  if (!list || !member) return;
  const mine = getClassBookings().filter(b => b.memberId === member.id);
  if (!mine.length) {
    list.innerHTML = '<div class="member-empty">No classes reserved yet. Click any slot in the Weekly Timetable to reserve your spot.</div>';
    return;
  }
  list.innerHTML = mine.map(b => `
    <div class="member-booking-row">
      <div>
        <strong>${escapeHtml(b.program)}</strong>
        <small>${escapeHtml(b.day)} &middot; ${escapeHtml(b.time)}</small>
      </div>
      <button type="button" class="btn-secondary member-mini-btn" data-cancel-booking="${escapeHtml(b.slotKey)}">Cancel</button>
    </div>
  `).join('');
}

/* ===== MEMBER STRENGTH PR TRACKER ===== */
function saveMemberPr(lift, weight, reps) {
  const current = getCurrentMember();
  if (!current) return false;
  const cleanLift = clampText(lift, 60);
  const w = Number(weight);
  const r = Math.min(12, Math.max(1, Math.round(Number(reps) || 1)));
  if (!cleanLift || !Number.isFinite(w) || w <= 0) {
    showToast('⚠️ Enter a valid lift and weight.');
    return false;
  }
  const oneRm = estimateOneRepMax(w, r);
  const members = getData(STORAGE.members);
  const member = members.find(m => m.id === current.id);
  if (!member) return false;

  const entry = {
    id: Date.now(),
    lift: cleanLift,
    weight: w,
    reps: r,
    oneRm,
    date: new Date().toISOString().slice(0, 10),
  };
  member.prs = [entry, ...(Array.isArray(member.prs) ? member.prs : [])].slice(0, 20);
  localStorage.setItem(STORAGE.members, JSON.stringify(members));
  setCurrentMember(member);
  renderMemberPrs(member);
  showToast(`PR logged: ${cleanLift} — ${w} kg × ${r} (Est. 1RM: ${oneRm} kg).`);
  return true;
}

function deleteMemberPr(prId) {
  const current = getCurrentMember();
  if (!current) return;
  const members = getData(STORAGE.members);
  const member = members.find(m => m.id === current.id);
  if (!member) return;
  member.prs = (Array.isArray(member.prs) ? member.prs : []).filter(p => p.id !== Number(prId));
  localStorage.setItem(STORAGE.members, JSON.stringify(members));
  setCurrentMember(member);
  renderMemberPrs(member);
  showToast('PR entry removed.');
}

function handleMemberPrSubmit(event) {
  event.preventDefault();
  const lift = document.getElementById('member-pr-lift')?.value || 'Back Squat';
  const weight = document.getElementById('member-pr-weight')?.value;
  const reps = document.getElementById('member-pr-reps')?.value;
  if (saveMemberPr(lift, weight, reps)) {
    const wEl = document.getElementById('member-pr-weight');
    if (wEl) wEl.value = '';
  }
}

function renderMemberPrs(member) {
  const list = document.getElementById('member-prs');
  if (!list || !member) return;
  const prs = Array.isArray(member.prs) ? member.prs : [];
  if (!prs.length) {
    list.innerHTML = '<div class="member-empty">No PRs logged yet. Log a lift above or save directly from the 1RM Calculator.</div>';
    return;
  }
  list.innerHTML = prs.slice(0, 6).map(pr => `
    <div class="member-pr-row">
      <div>
        <strong>${escapeHtml(pr.lift)}</strong>
        <small>${escapeHtml(String(pr.weight))} kg &times; ${escapeHtml(String(pr.reps))} &middot; ${escapeHtml(pr.date || '')}</small>
      </div>
      <div class="member-pr-right">
        <span class="member-pr-1rm">${escapeHtml(String(pr.oneRm))} kg <small>1RM</small></span>
        <button type="button" class="member-pr-del" aria-label="Remove PR" data-delete-pr="${pr.id}"><i class="fas fa-times" aria-hidden="true"></i></button>
      </div>
    </div>
  `).join('');
}

window.addEventListener('load', async () => {
  await ensureMemberSeedData();
  refreshAllMemberData();
  toggleMemberAuth('login');
  window.addEventListener('storage', event => {
    if (!event.key || event.key === STORAGE.members || event.key === STORAGE.memberSession) refreshAllMemberData();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshAllMemberData();
  });
});

