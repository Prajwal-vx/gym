/* ============================================================
   IRONFORGE GYM — Member portal UI layer
   ------------------------------------------------------------
   Thin presentation/event layer over MemberService
   (js/member-service.js). Keeps existing global function names
   so the rest of the application and markup keep working.
   ============================================================ */

const VALID_PLANS = MemberService.VALID_PLANS;
const CLASS_CAP = MemberService.CLASS_CAP;

function formatCurrency(amount) {
  const num = Number(amount) || 0;
  return '₹' + num.toLocaleString('en-IN');
}

function addDays(dateValue, days) {
  return MemberService.addDays(dateValue, days);
}

async function ensureMemberSeedData() {
  return MemberService.ensureMemberSeedData();
}

function getCurrentMember() {
  return MemberService.getCurrentMember();
}

function setCurrentMember(member) {
  return MemberService.setCurrentMember(member);
}

function getMemberStatus(member) {
  return MemberService.getMemberStatus(member);
}

async function getMemberByCredentials(email, phone, password) {
  return MemberService.getMemberByCredentials(email, phone, password);
}

function saveMemberRecord(member) {
  return MemberService.saveMemberRecord(member);
}

function adminAccessGranted() {
  return typeof adminUnlocked !== 'undefined' && adminUnlocked === true;
}

function renderMemberNotifications(member) {
  const list = document.getElementById('member-notifications');
  if (!list) return;
  const notifications = Array.isArray(member.notifications) ? member.notifications : [];
  if (!notifications.length) {
    list.innerHTML = '<div class="member-empty">No payment reminders yet.</div>';
    return;
  }
  list.innerHTML = notifications.slice(0, 5).map(item => {
    const isPayment = item.type === 'payment';
    const created = new Date(item.createdAt || Date.now());
    const dateLabel = Number.isNaN(created.getTime()) ? '' : created.toLocaleDateString();
    return `
    <div class="member-notice">
      <span class="notice-pill ${isPayment ? 'payment' : 'info'}">${isPayment ? 'Payment' : 'Info'}</span>
      <p>${escapeHtml(item.message || 'Membership update')}</p>
      <small>${escapeHtml(dateLabel)}</small>
    </div>
  `;
  }).join('');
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
    const memberId = escapeHtml(String(member.id));
    return `
      <div class="member-admin-row">
        <div class="member-admin-main">
          <h4>${escapeHtml(member.name)}</h4>
          <p>${escapeHtml(member.email)} • ${escapeHtml(member.plan)}</p>
          <small class="member-status-badge ${status.state}">${escapeHtml(status.label)}</small>
        </div>
        <div class="member-meta">
          <span>Due: ${escapeHtml(member.nextDueDate || 'No date')}</span>
          <span>Amount: ${formatCurrency(member.amount)}</span>
          <span>Phone: ${escapeHtml(member.phone || 'N/A')}</span>
        </div>
        <div class="member-admin-actions">
          <button type="button" data-member-action="remind" data-member-id="${memberId}">Send reminder</button>
          <button type="button" data-member-action="pay" data-member-id="${memberId}">Mark paid</button>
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
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'authModalTitle');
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

let memberAuthBusy = false;

function setMemberFormBusy(form, busy) {
  if (!form) return;
  form.querySelectorAll('button[type="submit"]').forEach(button => { button.disabled = busy; });
  form.setAttribute('aria-busy', String(busy));
}

async function handleMemberLogin(event) {
  event.preventDefault();
  if (memberAuthBusy) return;
  const form = event.target;
  const email = document.getElementById('member-email')?.value || '';
  const phone = document.getElementById('member-phone')?.value || '';
  const password = document.getElementById('member-password')?.value || '';
  memberAuthBusy = true;
  setMemberFormBusy(form, true);
  try {
    const member = await getMemberByCredentials(email, phone, password);
    if (!member) {
      showToast('❌ Invalid member login. Try the demo account or sign up.');
      return;
    }
    if (!setCurrentMember(member)) {
      showToast('⚠️ Could not start your session. Browser storage may be unavailable.');
      return;
    }
    closeModal('authModal');
    renderMemberDashboard();
    showToast('Welcome back, ' + member.name + '.');
  } catch (err) {
    console.error('Member login failed:', err);
    showToast('⚠️ Could not sign in right now. Please try again.');
  } finally {
    memberAuthBusy = false;
    setMemberFormBusy(form, false);
  }
}

async function handleMemberRegister(event) {
  event.preventDefault();
  if (memberAuthBusy) return;
  const form = event.target;
  memberAuthBusy = true;
  setMemberFormBusy(form, true);
  try {
    const result = await MemberService.registerMember({
      name: document.getElementById('new-member-name')?.value || '',
      email: document.getElementById('new-member-email')?.value || '',
      phone: document.getElementById('new-member-phone')?.value || '',
      plan: document.getElementById('new-member-plan')?.value || 'Starter',
      password: document.getElementById('new-member-password')?.value || '',
    });
    if (!result.ok) {
      showToast(result.message);
      if (result.code === 'DUPLICATE_MEMBER') toggleMemberAuth('login');
      return;
    }
    document.getElementById('member-register-form')?.reset();
    closeModal('authModal');
    renderMemberDashboard();
    showToast('✅ Membership created successfully.');
  } catch (err) {
    console.error('Member registration failed:', err);
    showToast('⚠️ Could not create your membership right now. Please try again.');
  } finally {
    memberAuthBusy = false;
    setMemberFormBusy(form, false);
  }
}

function sendMemberReminder(memberId) {
  if (!adminAccessGranted()) return false;
  const result = MemberService.sendMemberReminder(Number(memberId));
  if (!result.ok) return false;
  renderMemberDashboard();
  refreshAdminMemberList();
  showToast('Reminder sent to ' + result.member.name + '.');
  return true;
}

function markMemberPaid(memberId) {
  if (!adminAccessGranted()) return false;
  const result = MemberService.markMemberPaid(Number(memberId));
  if (!result.ok) return false;
  renderMemberDashboard();
  refreshAdminMemberList();
  refreshAdminMemberStats();
  showToast('Payment recorded for ' + result.member.name + '.');
  return true;
}

function switchMemberPlan() {
  const current = getCurrentMember();
  const select = document.getElementById('member-plan-select');
  if (!current || !select) return;
  const result = MemberService.switchMemberPlan(current.id, select.value);
  if (!result.ok) return;
  renderMemberDashboard();
  refreshAdminMemberList();
  showToast('Membership plan updated to ' + result.member.plan + '.');
}

function handleMemberDashboardAction(event) {
  if (!adminAccessGranted()) return;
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

function getClassBookings() {
  return MemberService.getClassBookings();
}

function makeSlotKey(day, time, program) {
  return MemberService.makeSlotKey(day, time, program);
}

function getSlotBookingCount(slotKey) {
  return MemberService.getSlotBookingCount(slotKey);
}

function isMemberBooked(memberId, slotKey) {
  return MemberService.isMemberBooked(memberId, slotKey);
}

function toggleMemberClassBooking(day, time, program) {
  const member = getCurrentMember();
  if (!member) return false;
  const result = MemberService.toggleMemberClassBooking(member.id, day, time, program);
  if (!result.ok) {
    if (result.message) showToast(result.message);
    return false;
  }
  renderMemberBookings(getCurrentMember() || member);
  if (typeof refreshTimetableUI === 'function') refreshTimetableUI();
  if (result.action === 'cancelled') {
    showToast(`Cancelled spot for ${result.program} (${result.day} ${result.time}).`);
  } else {
    showToast(`Spot reserved: ${result.program} (${result.day} at ${result.time}).`);
  }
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
  const result = MemberService.saveMemberPr(current.id, lift, weight, reps);
  if (!result.ok) {
    if (result.message) showToast(result.message);
    return false;
  }
  renderMemberPrs(result.member);
  showToast(`PR logged: ${result.entry.lift} — ${result.entry.weight} kg × ${result.entry.reps} (Est. 1RM: ${result.entry.oneRm} kg).`);
  return true;
}

function deleteMemberPr(prId) {
  const current = getCurrentMember();
  if (!current) return;
  const result = MemberService.deleteMemberPr(current.id, prId);
  if (!result.ok) return;
  renderMemberPrs(result.member);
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
        <button type="button" class="member-pr-del" aria-label="Remove PR" data-delete-pr="${escapeHtml(String(pr.id))}"><i class="fas fa-times" aria-hidden="true"></i></button>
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
