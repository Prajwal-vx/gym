/* ============================================================
   IRONFORGE GYM — Main Application Script
   UI orchestration only. Calculations, validation payloads and
   CSV shaping live in js/app-logic.js; member domain logic lives
   in js/member-service.js; persistence lives in js/data-store.js.
   ============================================================ */

const AppLogic = window.AppLogic;

/* ===== FORM ACCESSIBILITY & AUTOCOMPLETE ===== */
document.querySelectorAll('.form-group').forEach(group => {
  const control = group.querySelector('input, select, textarea');
  const label = group.querySelector('label');
  if (control && label) {
    if (!label.htmlFor && control.id) label.htmlFor = control.id;
    if (!control.id && label.textContent.trim()) control.setAttribute('aria-label', label.textContent.trim());
    label.classList.toggle('required', Boolean(control.required));
  }
});

document.querySelectorAll('input, select, textarea').forEach(control => {
  const id = control.id || '';
  if (/-name$/.test(id)) control.autocomplete = 'name';
  else if (/-email$/.test(id) || id === 'member-email') control.autocomplete = 'email';
  else if (/-phone$/.test(id)) control.autocomplete = 'tel';
  else if (id === 'member-password') control.autocomplete = 'current-password';
  else if (id === 'new-member-password') control.autocomplete = 'new-password';
});

/* ===== NAVBAR & SCROLL ===== */
const navbar = document.getElementById('navbar');
const backTop = document.getElementById('backTop');
const scrollProgress = document.getElementById('scrollProgress');
const sections = document.querySelectorAll('section[id]');
const navLinks = document.querySelectorAll('.nav-links a[href^="#"]');

function onScrollUpdate() {
  const scrollY = window.scrollY;
  if (navbar) navbar.classList.toggle('scrolled', scrollY > 40);
  if (backTop) backTop.classList.toggle('visible', scrollY > 400);
  if (scrollProgress) {
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const progress = docHeight > 0 ? Math.min(1, Math.max(0, scrollY / docHeight)) : 0;
    scrollProgress.style.transform = `scaleX(${progress.toFixed(4)})`;
  }

  const marker = scrollY + 140;
  sections.forEach(section => {
    const top = section.offsetTop;
    const height = section.offsetHeight;
    const id = section.getAttribute('id');
    if (marker >= top && marker < top + height) {
      navLinks.forEach(link => {
        const isActive = link.getAttribute('href') === '#' + id;
        link.classList.toggle('active-link', isActive);
        if (isActive) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
    }
  });
}

window.addEventListener('scroll', onScrollUpdate, { passive: true });

/* ===== MOBILE MENU ===== */
function toggleMenu() {
  const hamburger = document.getElementById('hamburger');
  const navLinksEl = document.getElementById('navLinks');
  if (!hamburger || !navLinksEl) return;
  const isOpen = navLinksEl.classList.toggle('open');
  hamburger.classList.toggle('active', isOpen);
  hamburger.setAttribute('aria-expanded', String(isOpen));
  hamburger.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
}

document.querySelectorAll('.nav-links a, .nav-links button').forEach(link => {
  link.addEventListener('click', () => {
    const hamburger = document.getElementById('hamburger');
    const navLinksEl = document.getElementById('navLinks');
    hamburger?.classList.remove('active');
    navLinksEl?.classList.remove('open');
    if (hamburger) {
      hamburger.setAttribute('aria-expanded', 'false');
      hamburger.setAttribute('aria-label', 'Open navigation');
    }
  });
});

/* ===== SCROLL REVEAL ===== */
function revealOnScroll() {
  document.querySelectorAll('.features-grid, .programs-grid, .trainers-grid, .plans-grid, .testimonials-grid, .gallery-grid').forEach(grid => {
    [...grid.querySelectorAll('.reveal')].forEach((el, idx) => {
      el.style.setProperty('--stagger', `${Math.min(idx, 4) * 60}ms`);
    });
  });

  const targets = document.querySelectorAll('.reveal:not(.visible)');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          obs.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px 40px 0px', threshold: 0.01 });
    targets.forEach(el => observer.observe(el));
  } else {
    targets.forEach(el => el.classList.add('visible'));
  }
}

/* ===== SMOOTH SCROLL ===== */
function smoothScrollTo(selector) {
  const el = document.querySelector(selector);
  if (!el) return;
  const offset = (navbar ? navbar.offsetHeight : 0) + 16;
  const top = el.getBoundingClientRect().top + window.pageYOffset - offset;
  window.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener('click', (e) => {
    const target = anchor.getAttribute('href');
    if (target && target.length > 1 && document.querySelector(target)) {
      e.preventDefault();
      smoothScrollTo(target);
    }
  });
});

/* ===== MODALS ===== */
let lastModalTrigger = null;
let lastLightboxTrigger = null;

function selectOptionByText(selectEl, text) {
  if (!selectEl || !text) return;
  for (let i = 0; i < selectEl.options.length; i++) {
    if (selectEl.options[i].text === text || selectEl.options[i].value === text) {
      selectEl.selectedIndex = i;
      return;
    }
  }
}

function openTrialModal(programName, timeSlot) {
  const modal = document.getElementById('trialModal');
  if (!modal) return;
  lastModalTrigger = document.activeElement;
  modal.classList.add('active');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'trialModalTitle');
  document.body.style.overflow = 'hidden';

  const dateInput = document.getElementById('trial-date');
  if (dateInput) dateInput.min = new Date().toISOString().split('T')[0];
  if (programName) selectOptionByText(document.getElementById('trial-class'), programName);
  if (timeSlot) selectOptionByText(document.getElementById('trial-time'), timeSlot);

  requestAnimationFrame(() => modal.querySelector('input, button, select')?.focus());
}

function openInquiryModal(plan, presetNote) {
  const modal = document.getElementById('inquiryModal');
  if (!modal) return;
  lastModalTrigger = document.activeElement;
  modal.classList.add('active');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'inquiryModalTitle');
  document.body.style.overflow = 'hidden';

  if (plan) selectOptionByText(document.getElementById('inq-plan'), plan);
  const noteEl = document.getElementById('inq-note');
  if (noteEl && presetNote) noteEl.value = presetNote;

  requestAnimationFrame(() => modal.querySelector('input, button, select')?.focus());
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove('active');
  if (!document.querySelector('.modal-overlay.active')) {
    document.body.style.overflow = '';
    if (lastModalTrigger?.isConnected) lastModalTrigger.focus();
    lastModalTrigger = null;
  }
  if (id === 'adminPanel') {
    adminCancelPasscodeChange();
    adminUnlocked = false;
  }
}

document.addEventListener('keydown', (e) => {
  const navLinksEl = document.getElementById('navLinks');
  const hamburger = document.getElementById('hamburger');
  if (e.key === 'Escape' && navLinksEl?.classList.contains('open')) {
    navLinksEl.classList.remove('open');
    hamburger?.classList.remove('active');
    hamburger?.setAttribute('aria-expanded', 'false');
    hamburger?.setAttribute('aria-label', 'Open navigation');
    hamburger?.focus();
  }
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.active').forEach(m => closeModal(m.id));
    closeLightbox();
  }
  if (document.getElementById('lightbox')?.classList.contains('active')) {
    if (e.key === 'ArrowLeft') stepLightbox(-1);
    if (e.key === 'ArrowRight') stepLightbox(1);
  }
  if (e.key === 'Tab') {
    const modal = document.querySelector('.modal-overlay.active, .lightbox.active');
    if (!modal) return;
    const items = [...modal.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]')].filter(el => el.getClientRects().length);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

/* ===== FORM SUBMISSIONS & VALIDATION ===== */
const FIELD_LIMITS = AppLogic.FIELD_LIMITS;

function field(id, limit) {
  const el = document.getElementById(id);
  return clampText(el ? el.value : '', limit);
}

function formCoreValues(prefix) {
  return {
    name: field(prefix + '-name', FIELD_LIMITS.name),
    phone: field(prefix + '-phone', FIELD_LIMITS.phone),
    email: field(prefix + '-email', FIELD_LIMITS.email),
  };
}

function clearFieldError(input) {
  if (!input) return;
  input.removeAttribute('aria-invalid');
  const errorId = input.id + '-error';
  document.getElementById(errorId)?.remove();
  if (input.getAttribute('aria-describedby') === errorId) input.removeAttribute('aria-describedby');
}

function showFieldError(input, message) {
  const group = input?.closest('.form-group');
  if (!group || !input.id) return;
  const errorId = input.id + '-error';
  let errorEl = document.getElementById(errorId);
  if (!errorEl) {
    errorEl = document.createElement('p');
    errorEl.id = errorId;
    errorEl.className = 'field-error';
    errorEl.setAttribute('role', 'alert');
    group.appendChild(errorEl);
  }
  errorEl.textContent = message;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', errorId);
}

function validateCoreFields(values, prefix) {
  if (prefix) {
    ['name', 'phone', 'email'].forEach(key => clearFieldError(document.getElementById(prefix + '-' + key)));
  }
  const result = AppLogic.validateCoreFields(values);
  if (!result.ok) {
    showToast(result.message);
    if (prefix) {
      const input = document.getElementById(prefix + '-' + result.field);
      if (input) {
        showFieldError(input, stripStatusMessage(result.message));
        input.focus();
      }
    }
    return { ok: false };
  }
  return { ok: true, ...result.fields };
}

function submitTrial(e) {
  e.preventDefault();
  const core = validateCoreFields(formCoreValues('trial'), 'trial');
  if (!core.ok) return;
  const data = AppLogic.buildTrialRecord({
    name: core.name,
    phone: core.phone,
    email: core.email,
    class: field('trial-class', FIELD_LIMITS.choice),
    date: field('trial-date', 10),
    time: field('trial-time', FIELD_LIMITS.choice),
    note: field('trial-note', FIELD_LIMITS.note),
  }, { id: newId(), timestamp: new Date().toLocaleString() });
  if (!saveData(STORAGE.trials, data)) return;
  closeModal('trialModal');
  showToast('Trial class booked. Use WhatsApp if you need instant confirmation.');
  e.target.reset();
}

function submitMembership(e) {
  e.preventDefault();
  const core = validateCoreFields(formCoreValues('inq'), 'inq');
  if (!core.ok) return;
  const data = AppLogic.buildInquiryRecord({
    name: core.name,
    phone: core.phone,
    email: core.email,
    plan: field('inq-plan', FIELD_LIMITS.choice),
    goal: field('inq-goal', FIELD_LIMITS.choice),
    experience: field('inq-experience', FIELD_LIMITS.choice),
    note: field('inq-note', FIELD_LIMITS.note),
  }, { id: newId(), timestamp: new Date().toLocaleString() });
  if (!saveData(STORAGE.inquiries, data)) return;
  closeModal('inquiryModal');
  showToast('Inquiry saved locally. Send via WhatsApp to reach our desk immediately.');
  e.target.reset();
}

function submitInquiry(e) {
  e.preventDefault();
  const core = validateCoreFields(formCoreValues('cf'), 'cf');
  if (!core.ok) return;
  const data = AppLogic.buildContactRecord({
    name: core.name,
    phone: core.phone,
    email: core.email,
    interest: field('cf-interest', FIELD_LIMITS.choice),
    message: field('cf-message', FIELD_LIMITS.message),
  }, { id: newId(), timestamp: new Date().toLocaleString() });
  if (!saveData(STORAGE.messages, data)) return;
  showToast('Message saved locally. You can also send it directly via WhatsApp.');
  e.target.reset();
}

/* ===== WHATSAPP HANDOFF ===== */
const GYM_WHATSAPP = normalizePhoneDigits(window.IRONFORGE_CONFIG?.gymWhatsApp || '919876543210');

function waHandoff(title, lines) {
  if (!GYM_WHATSAPP) {
    showToast('⚠️ WhatsApp contact is not configured yet.');
    return;
  }
  const body = lines.filter(l => l && l.value).map(l => '* ' + l.label + ': ' + l.value).join('\n');
  const text = encodeURIComponent(title + '\n' + body);
  window.open('https://wa.me/' + GYM_WHATSAPP + '?text=' + text, '_blank', 'noopener,noreferrer');
}

function trialHandoffFromForm() {
  const core = validateCoreFields(formCoreValues('trial'), 'trial');
  if (!core.ok) return;
  waHandoff('IRONFORGE — Free trial class booking', [
    { label: 'Name', value: core.name },
    { label: 'Phone', value: core.phone },
    { label: 'Email', value: core.email },
    { label: 'Class', value: field('trial-class', FIELD_LIMITS.choice) },
    { label: 'Preferred date', value: field('trial-date', 10) },
    { label: 'Preferred time', value: field('trial-time', FIELD_LIMITS.choice) },
    { label: 'Notes', value: field('trial-note', FIELD_LIMITS.note) },
  ]);
}

function inquiryHandoffFromForm() {
  const core = validateCoreFields(formCoreValues('inq'), 'inq');
  if (!core.ok) return;
  waHandoff('IRONFORGE — Membership inquiry', [
    { label: 'Name', value: core.name },
    { label: 'Phone', value: core.phone },
    { label: 'Email', value: core.email },
    { label: 'Interested plan', value: field('inq-plan', FIELD_LIMITS.choice) },
    { label: 'Goal', value: field('inq-goal', FIELD_LIMITS.choice) },
    { label: 'Experience', value: field('inq-experience', FIELD_LIMITS.choice) },
    { label: 'Notes', value: field('inq-note', FIELD_LIMITS.note) },
  ]);
}

function contactHandoffFromForm() {
  const core = validateCoreFields(formCoreValues('cf'), 'cf');
  if (!core.ok) return;
  waHandoff('IRONFORGE — Contact message', [
    { label: 'Name', value: core.name },
    { label: 'Phone', value: core.phone },
    { label: 'Email', value: core.email },
    { label: 'Topic', value: field('cf-interest', FIELD_LIMITS.choice) },
    { label: 'Message', value: field('cf-message', FIELD_LIMITS.message) },
  ]);
}

function openWhatsApp(number) {
  const msg = encodeURIComponent("Hello IRONFORGE! I'd like to ask about memberships and trial classes.");
  const destination = normalizePhoneDigits(number || window.IRONFORGE_CONFIG?.gymWhatsApp || '');
  if (!destination) {
    showToast('WhatsApp contact is not configured yet.');
    return;
  }
  window.open(`https://wa.me/${destination}?text=${msg}`, '_blank', 'noopener,noreferrer');
}

/* ===== TRAINING CALCULATORS ===== */
function switchCalcTab(tab) {
  const panels = {
    macros: document.getElementById('calc-panel-macros'),
    '1rm': document.getElementById('calc-panel-1rm'),
    plates: document.getElementById('calc-panel-plates'),
  };
  const tabs = {
    macros: document.getElementById('calc-tab-macros'),
    '1rm': document.getElementById('calc-tab-1rm'),
    plates: document.getElementById('calc-tab-plates'),
  };
  Object.keys(panels).forEach(key => {
    const active = key === tab;
    if (panels[key]) panels[key].hidden = !active;
    tabs[key]?.classList.toggle('active', active);
    tabs[key]?.setAttribute('aria-selected', String(active));
  });
}

function calculateMacros(e) {
  if (e) e.preventDefault();
  const result = AppLogic.calculateMacroTargets({
    sex: document.getElementById('calc-sex')?.value || 'male',
    age: document.getElementById('calc-age')?.value,
    weight: document.getElementById('calc-weight')?.value,
    height: document.getElementById('calc-height')?.value,
    activity: document.getElementById('calc-activity')?.value,
    goal: document.getElementById('calc-goal')?.value || 'maintain',
  });
  const { tdee, targetKcal, proteinG, fatG, carbsG, recommendedProgram } = result;
  const container = document.getElementById('calc-macros-result');
  if (!container) return;

  container.innerHTML = `
    <div class="calc-metrics-grid">
      <div class="calc-metric highlight"><span>Daily Target</span><strong>${targetKcal.toLocaleString('en-IN')} kcal</strong></div>
      <div class="calc-metric"><span>Protein</span><strong>${proteinG} g</strong></div>
      <div class="calc-metric"><span>Carbohydrates</span><strong>${carbsG} g</strong></div>
      <div class="calc-metric"><span>Dietary Fat</span><strong>${fatG} g</strong></div>
    </div>
    <div class="calc-recommendation">
      <p>Estimated maintenance: <strong>${tdee.toLocaleString('en-IN')} kcal/day</strong>. Recommended track: <strong>${escapeHtml(recommendedProgram)}</strong>.</p>
      <button type="button" class="btn-secondary" data-calc-book="${escapeHtml(recommendedProgram)}">Book ${escapeHtml(recommendedProgram)} Trial</button>
    </div>
  `;
  container.querySelector('[data-calc-book]')?.addEventListener('click', (ev) => {
    openTrialModal(ev.currentTarget.getAttribute('data-calc-book'));
  });
}

function calculateOneRepMax(e) {
  if (e) e.preventDefault();
  const lift = document.getElementById('orm-lift')?.value || 'Back Squat';
  const { weight, reps, oneRm, heavy, hypertrophy, volume } = AppLogic.calculateStrengthZones(
    document.getElementById('orm-weight')?.value,
    document.getElementById('orm-reps')?.value
  );

  const container = document.getElementById('calc-1rm-result');
  if (!container) return;

  container.innerHTML = `
    <div class="calc-metrics-grid">
      <div class="calc-metric highlight"><span>Estimated 1RM (${escapeHtml(lift)})</span><strong>${oneRm} kg</strong></div>
      <div class="calc-metric"><span>Strength (85% &middot; 3&ndash;5 reps)</span><strong>${heavy} kg</strong><button type="button" class="calc-mini-load" data-load-bar="${heavy}">Load on bar</button></div>
      <div class="calc-metric"><span>Hypertrophy (75% &middot; 8&ndash;10 reps)</span><strong>${hypertrophy} kg</strong><button type="button" class="calc-mini-load" data-load-bar="${hypertrophy}">Load on bar</button></div>
      <div class="calc-metric"><span>Technique (65% &middot; 12+ reps)</span><strong>${volume} kg</strong><button type="button" class="calc-mini-load" data-load-bar="${volume}">Load on bar</button></div>
    </div>
    <div class="calc-recommendation">
      <p>Calculated with the Epley formula. Save this benchmark to your Member Portal or book a coached strength session.</p>
      <div class="calc-rec-actions">
        <button type="button" class="btn-primary" data-save-pr="${escapeHtml(lift)}" data-save-weight="${weight}" data-save-reps="${reps}">Save as My PR</button>
        <button type="button" class="btn-secondary" data-action="open-trial" data-program="Powerlifting &amp; Strength">Book Strength Trial</button>
      </div>
    </div>
  `;
}

function loadWeightOnBarbell(weightKg) {
  const input = document.getElementById('plate-target');
  if (input) input.value = String(weightKg);
  switchCalcTab('plates');
  calculatePlateLoader();
}

function plateClassSuffix(kg) {
  return String(kg).replace('.', '_');
}

function calculatePlateLoader(e) {
  if (e) e.preventDefault();
  const targetKg = AppLogic.clampNumber(document.getElementById('plate-target')?.value, 1, 1000, 100);
  const barKg = Number(document.getElementById('plate-bar')?.value) === 15 ? 15 : 20;
  const useCollars = document.getElementById('plate-collars')?.value === '1';

  const result = calculateBarbellPlates(targetKg, barKg, useCollars);
  const container = document.getElementById('calc-plates-result');
  if (!container) return;

  const summary = result.perSide.length
    ? result.perSide.map(p => `${p} kg`).join(' + ')
    : 'Empty bar only';

  const sleevePlates = result.perSide.map(p => `
    <span class="bar-plate plate-${plateClassSuffix(p)}" title="${p} kg">${p}</span>
  `).join('');

  const exactNote = result.remainderKg > 0
    ? `Closest loadable weight: <strong>${result.achievedKg} kg</strong> (${result.remainderKg} kg below target with 1.25 kg minimum plates).`
    : `Exact load: <strong>${result.achievedKg} kg</strong> (${result.barKg} kg bar${result.collarKg ? ' + 5 kg collars' : ''}).`;

  container.innerHTML = `
    <div class="barbell-visual" aria-label="Barbell sleeve plate layout">
      <div class="barbell-shaft"><span>${result.barKg} kg</span></div>
      <div class="barbell-collar-inner"></div>
      <div class="barbell-sleeve">${sleevePlates}${result.collarKg ? '<span class="bar-collar-lock" title="2.5 kg competition collar">C</span>' : ''}</div>
    </div>
    <div class="calc-metrics-grid">
      <div class="calc-metric highlight"><span>Loaded Weight</span><strong>${result.achievedKg} kg</strong></div>
      <div class="calc-metric"><span>Per Side</span><strong>${escapeHtml(summary)}</strong></div>
      <div class="calc-metric"><span>Bar + Collars</span><strong>${result.barKg + result.collarKg} kg</strong></div>
      <div class="calc-metric"><span>Plates / Side</span><strong>${result.perSide.length}</strong></div>
    </div>
    <div class="calc-recommendation">
      <p>${exactNote}</p>
      <button type="button" class="btn-secondary" data-action="open-trial" data-program="Powerlifting &amp; Strength">Try Our Eleiko Racks</button>
    </div>
  `;
}

/* ===== MEMBERSHIP BILLING TOGGLE ===== */
let currentBillingCycle = 'monthly';
function setBillingCycle(cycle, btn) {
  const quote = AppLogic.getBillingQuote(0, cycle);
  currentBillingCycle = quote.cycle;
  document.querySelectorAll('.billing-btn').forEach(b => {
    const active = b === btn;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });

  document.querySelectorAll('.plan-card[data-monthly]').forEach(card => {
    const base = Number(card.dataset.monthly) || 0;
    const discounted = AppLogic.getBillingQuote(base, currentBillingCycle).price;
    const note = quote.note;
    const priceWrap = card.querySelector('.plan-price');
    const valEl = card.querySelector('.price-val');
    const noteEl = card.querySelector('.plan-billing-note');
    if (valEl) valEl.textContent = discounted.toLocaleString('en-IN');
    if (noteEl) noteEl.textContent = note;
    if (priceWrap) {
      priceWrap.classList.remove('is-updating');
      void priceWrap.offsetWidth;
      priceWrap.classList.add('is-updating');
    }
  });
}

/* ===== SCHEDULE & GALLERY FILTERS ===== */
function filterSchedule(type, btn) {
  document.querySelectorAll('#schedule .filter-pill').forEach(p => {
    const active = p === btn;
    p.classList.toggle('active', active);
    p.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('#schedule .class-slot').forEach(slot => {
    const slotType = slot.dataset.type || 'all';
    const match = type === 'all' || slotType === type;
    slot.classList.toggle('dimmed', !match);
  });
}

function filterGallery(category, btn) {
  document.querySelectorAll('#gallery .filter-pill').forEach(p => {
    const active = p === btn;
    p.classList.toggle('active', active);
    p.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('#galleryGrid .gallery-item').forEach(item => {
    const itemCat = item.dataset.category || 'all';
    const show = category === 'all' || itemCat === category;
    item.classList.toggle('is-hidden', !show);
  });
}

/* ===== FAQ ACCORDION ===== */
function toggleFaq(btn) {
  const item = btn.closest('.faq-item');
  if (!item) return;
  const isOpen = item.classList.toggle('open');
  btn.setAttribute('aria-expanded', String(isOpen));
}

/* ===== COPY ADDRESS ===== */
function copyAddress() {
  const addr = document.getElementById('gym-address')?.textContent?.trim();
  if (!addr) return;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(addr).then(() => showToast('Address copied to clipboard.')).catch(() => showToast('Copy failed — address is Bandra West, Mumbai 400050.'));
  } else {
    showToast('Address: ' + addr);
  }
}

/* ===== ADMIN PANEL & SECURITY ===== */
const AdminAuth = createAdminAuth(getRawStorage() || undefined);
const ADMIN_DATA_KEYS = Object.freeze([STORAGE.inquiries, STORAGE.trials, STORAGE.messages, STORAGE.photos]);
let adminUnlocked = false;

function showAdminView(view) {
  const setup = document.getElementById('adminSetup');
  const login = document.getElementById('adminLogin');
  const dash = document.getElementById('adminDashboard');
  if (!setup || !login || !dash) return;
  setup.hidden = view !== 'setup';
  login.hidden = view !== 'login';
  dash.hidden = view !== 'dashboard';
}

function openAdminPanel() {
  const panel = document.getElementById('adminPanel');
  if (panel) {
    lastModalTrigger = document.activeElement;
    panel.classList.add('active');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'IRONFORGE admin access and dashboard');
    requestAnimationFrame(() => panel.querySelector('input, button')?.focus());
  }
  document.body.style.overflow = 'hidden';
  adminUnlocked = false;
  if (!AdminAuth.isProvisioned()) {
    showAdminView('setup');
  } else {
    showAdminView('login');
    updateLockMessage();
  }
}

function adminSetBusy(busy) {
  ['admin-pass', 'admin-pass-new', 'admin-pass-confirm', 'admin-pass-current', 'admin-pass-next', 'admin-pass-next-confirm'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = busy;
  });
  document.querySelectorAll('#adminLogin button, #adminSetup button, #admin-passcode-change button').forEach(b => { b.disabled = busy; });
}

function updateLockMessage() {
  const msg = document.getElementById('admin-lock-msg');
  if (!msg) return;
  const state = AdminAuth.getLockState();
  if (state.locked) {
    msg.textContent = 'Too many failed attempts. Locked for ' + Math.ceil(state.retryAfterMs / 1000) + 's.';
    msg.hidden = false;
  } else if (state.attempts > 0) {
    msg.textContent = state.attempts + ' failed attempt(s) so far.';
    msg.hidden = false;
  } else {
    msg.hidden = true;
  }
}

async function adminProvision() {
  // A provisioned browser must change its passcode through AdminAuth.change
  // (which verifies the current passcode), never by re-provisioning.
  if (AdminAuth.isProvisioned()) {
    showAdminView('login');
    showToast('⚠️ Admin access is already configured. Enter the current passcode.');
    return;
  }
  const passNew = document.getElementById('admin-pass-new');
  const passConfirm = document.getElementById('admin-pass-confirm');
  if (!passNew || !passConfirm) return;
  if (passNew.value !== passConfirm.value) {
    showToast('⚠️ Passcodes do not match.');
    return;
  }
  adminSetBusy(true);
  try {
    await AdminAuth.provision(passNew.value);
    passNew.value = '';
    passConfirm.value = '';
    unlockAdminDashboard();
  } catch (err) {
    showToast('⚠️ ' + err.message);
  } finally {
    adminSetBusy(false);
  }
}

async function adminLogin() {
  const state = AdminAuth.getLockState();
  if (state.locked) {
    updateLockMessage();
    showToast('⚠️ Admin access is temporarily locked. Try again in ' + Math.ceil(state.retryAfterMs / 1000) + 's.');
    return;
  }
  const passInput = document.getElementById('admin-pass');
  const pass = passInput ? passInput.value : '';
  if (!pass) {
    showToast('⚠️ Enter the admin passcode.');
    return;
  }
  adminSetBusy(true);
  try {
    const result = await AdminAuth.verify(pass);
    if (result.ok) {
      if (passInput) passInput.value = '';
      unlockAdminDashboard();
    } else if (result.locked) {
      showToast('⚠️ Too many failed attempts. Locked for ' + Math.ceil(result.retryAfterMs / 1000) + 's.');
      updateLockMessage();
    } else if (result.provisionRequired) {
      showAdminView('setup');
    } else {
      showToast('❌ Incorrect passcode.');
      updateLockMessage();
    }
  } catch (err) {
    showToast('⚠️ ' + err.message);
  } finally {
    adminSetBusy(false);
  }
}

function unlockAdminDashboard() {
  adminUnlocked = true;
  showAdminView('dashboard');
  loadAdminData();
  showToast('Admin dashboard unlocked.');
}

function adminChangePasscode() {
  if (!adminUnlocked) return;
  const panel = document.getElementById('admin-passcode-change');
  if (!panel) return;
  panel.hidden = false;
  panel.querySelector('input')?.focus();
}

async function adminSubmitPasscodeChange() {
  if (!adminUnlocked) return;
  const currentInput = document.getElementById('admin-pass-current');
  const nextInput = document.getElementById('admin-pass-next');
  const confirmInput = document.getElementById('admin-pass-next-confirm');
  if (!currentInput || !nextInput || !confirmInput) return;
  if (nextInput.value !== confirmInput.value) {
    showToast('⚠️ New passcodes do not match.');
    return;
  }
  adminSetBusy(true);
  try {
    const result = await AdminAuth.change(currentInput.value, nextInput.value);
    if (result.ok) {
      adminCancelPasscodeChange();
      showToast('Passcode changed.');
    } else if (result.locked) {
      updateLockMessage();
      showToast('⚠️ Locked — try again in ' + Math.ceil(result.retryAfterMs / 1000) + 's.');
    } else {
      updateLockMessage();
      showToast('❌ Current passcode is incorrect, or the new one violates policy.');
    }
  } catch (err) {
    showToast('⚠️ ' + err.message);
  } finally {
    currentInput.value = '';
    nextInput.value = '';
    confirmInput.value = '';
    adminSetBusy(false);
  }
}

function adminCancelPasscodeChange() {
  ['admin-pass-current', 'admin-pass-next', 'admin-pass-next-confirm'].forEach(id => {
    const input = document.getElementById(id);
    if (input) input.value = '';
  });
  const panel = document.getElementById('admin-passcode-change');
  if (panel) panel.hidden = true;
}

function adminResetAccess() {
  if (!window.confirm('Reset admin access?\n\nThis deletes the admin passcode AND all locally stored inquiries, trials, messages and photos in THIS browser. Member accounts are kept. This cannot be undone.')) return;
  AdminAuth.reset();
  ADMIN_DATA_KEYS.forEach(key => removeData(key));
  adminUnlocked = false;
  adminCancelPasscodeChange();
  adminPages.clear();
  renderPublicGalleryPhotos();
  showToast('Admin access reset. Set a new passcode.');
  showAdminView('setup');
}

document.getElementById('admin-pass')?.addEventListener('keydown', e => { if (e.key === 'Enter') adminLogin(); });
document.getElementById('admin-pass-confirm')?.addEventListener('keydown', e => { if (e.key === 'Enter') adminProvision(); });

function loadAdminData() {
  if (!adminUnlocked) return;
  loadAdminInquiries();
  loadAdminTrials();
  loadAdminPhotos();
  updateAdminStats();
  if (typeof refreshAdminMemberList === 'function') refreshAdminMemberList();
  if (typeof refreshAdminMemberStats === 'function') refreshAdminMemberStats();
}

function updateAdminStats() {
  if (!adminUnlocked) return;
  const inq = getData(STORAGE.inquiries);
  const tri = getData(STORAGE.trials);
  const msg = getData(STORAGE.messages);
  const totalInqEl = document.getElementById('total-inquiries');
  const totalTriEl = document.getElementById('total-trials');
  const totalMsgEl = document.getElementById('total-messages');
  if (totalInqEl) totalInqEl.textContent = inq.length + msg.length;
  if (totalTriEl) totalTriEl.textContent = tri.length;
  if (totalMsgEl) totalMsgEl.textContent = msg.length;
}

function loadAdminInquiries() {
  if (!adminUnlocked) return;
  const inqList = document.getElementById('inquiries-list');
  if (!inqList) return;
  const inquiries = [...getData(STORAGE.inquiries), ...getData(STORAGE.messages)];
  inquiries.sort((a, b) => b.id - a.id);
  const page = adminPage('inquiries-list', inquiries, ['name', 'phone', 'email', 'type', 'plan', 'goal', 'interest', 'message', 'note'], loadAdminInquiries);
  if (inquiries.length === 0) {
    inqList.innerHTML = '<div class="member-empty">No inquiries yet.</div>';
    return;
  }
  if (!page.items.length) {
    inqList.innerHTML = '<div class="member-empty">No inquiries match your search.</div>';
    return;
  }
  inqList.innerHTML = page.items.map(item => {
    const phoneDigits = normalizePhoneDigits(item.phone);
    return `
    <div class="inquiry-item">
      <div class="badge">${escapeHtml(item.type)}</div>
      <h4>${escapeHtml(item.name)} &mdash; ${escapeHtml(item.phone)}</h4>
      <p>
        ${item.email ? 'Email: ' + escapeHtml(item.email) + '<br>' : ''}
        ${item.plan ? 'Plan: ' + escapeHtml(item.plan) + '<br>' : ''}
        ${item.goal ? 'Goal: ' + escapeHtml(item.goal) + '<br>' : ''}
        ${item.interest ? 'Topic: ' + escapeHtml(item.interest) + '<br>' : ''}
        ${item.message ? escapeHtml(item.message) + '<br>' : ''}
        ${item.note ? escapeHtml(item.note) + '<br>' : ''}
        <small>${escapeHtml(item.timestamp)}</small>
      </p>
      <div class="inquiry-actions">
        <a href="https://wa.me/${phoneDigits}" target="_blank" rel="noopener noreferrer"><button type="button"><i class="fab fa-whatsapp" aria-hidden="true"></i> WhatsApp</button></a>
        <a href="tel:${escapeHtml(sanitizeTel(item.phone))}"><button type="button"><i class="fas fa-phone" aria-hidden="true"></i> Call</button></a>
      </div>
    </div>`;
  }).join('');
}

function loadAdminTrials() {
  if (!adminUnlocked) return;
  const triList = document.getElementById('trials-list');
  if (!triList) return;
  const trials = getData(STORAGE.trials);
  const page = adminPage('trials-list', trials, ['name', 'phone', 'email', 'class', 'date', 'time', 'note'], loadAdminTrials);
  if (trials.length === 0) {
    triList.innerHTML = '<div class="member-empty">No trial bookings yet.</div>';
    return;
  }
  if (!page.items.length) {
    triList.innerHTML = '<div class="member-empty">No trial bookings match your search.</div>';
    return;
  }
  triList.innerHTML = page.items.map(item => {
    const phoneDigits = normalizePhoneDigits(item.phone);
    return `
    <div class="inquiry-item">
      <div class="badge">Trial &middot; ${escapeHtml(item.class || 'General')}</div>
      <h4>${escapeHtml(item.name)} &mdash; ${escapeHtml(item.phone)}</h4>
      <p>
        ${item.email ? 'Email: ' + escapeHtml(item.email) + '<br>' : ''}
        Slot: ${escapeHtml(item.date || 'Date not set')} at ${escapeHtml(item.time)}<br>
        ${item.note ? escapeHtml(item.note) + '<br>' : ''}
        <small>${escapeHtml(item.timestamp)}</small>
      </p>
      <div class="inquiry-actions">
        <a href="https://wa.me/${phoneDigits}" target="_blank" rel="noopener noreferrer"><button type="button"><i class="fab fa-whatsapp" aria-hidden="true"></i> WhatsApp</button></a>
        <a href="tel:${escapeHtml(sanitizeTel(item.phone))}"><button type="button"><i class="fas fa-phone" aria-hidden="true"></i> Call</button></a>
      </div>
    </div>`;
  }).join('');
}

const adminPages = new Map();
const ADMIN_PAGE_SIZE = 20;
function adminPage(containerId, records, fields, render) {
  const container = document.getElementById(containerId);
  const searchId = { 'inquiries-list': 'admin-inquiry-search', 'trials-list': 'admin-trial-search', 'admin-members-list': 'admin-member-search' }[containerId];
  const query = (document.getElementById(searchId || '')?.value || '').trim().toLowerCase();
  const matches = query ? records.filter(record => fields.some(field => String(record[field] || '').toLowerCase().includes(query))) : records;
  const pages = Math.max(1, Math.ceil(matches.length / ADMIN_PAGE_SIZE));
  const page = Math.min(adminPages.get(containerId) || 1, pages);
  adminPages.set(containerId, page);
  let controls = document.getElementById(containerId + '-pages');
  if (!controls && container) {
    controls = document.createElement('nav');
    controls.id = containerId + '-pages';
    controls.className = 'list-pagination';
    controls.setAttribute('aria-label', 'List pages');
    container.after(controls);
  }
  if (controls) {
    controls.hidden = pages <= 1;
    controls.replaceChildren();
    if (pages > 1) {
      const makeButton = (label, destination, disabled) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.disabled = disabled;
        button.addEventListener('click', () => { adminPages.set(containerId, destination); render(); });
        return button;
      };
      const status = document.createElement('span');
      status.textContent = `Page ${page} of ${pages}`;
      status.setAttribute('aria-live', 'polite');
      controls.append(makeButton('Previous', page - 1, page === 1), status, makeButton('Next', page + 1, page === pages));
    }
  }
  return { items: matches.slice((page - 1) * ADMIN_PAGE_SIZE, page * ADMIN_PAGE_SIZE) };
}

function debounceListSearch(containerId, render) {
  let timer;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(() => { adminPages.set(containerId, 1); render(); }, 250);
  };
}

function exportAdminCsv(kind) {
  if (!adminUnlocked) return;
  let rows = [];
  if (kind === 'inquiries') rows = [...getData(STORAGE.inquiries), ...getData(STORAGE.messages)];
  else if (kind === 'trials') rows = getData(STORAGE.trials);
  else if (kind === 'members') rows = getData(STORAGE.members).map(m => ({ id: m.id, name: m.name, email: m.email, phone: m.phone, plan: m.plan, amount: m.amount, nextDueDate: m.nextDueDate }));

  if (!rows.length) {
    showToast('⚠️ Nothing to export yet.');
    return;
  }
  const csv = AppLogic.serializeRecordsToCsv(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ironforge-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Exported ' + kind + ' CSV.');
}

const CLEARABLE_DATA = Object.freeze({
  inquiries: STORAGE.inquiries,
  trials: STORAGE.trials,
  messages: STORAGE.messages,
  photos: STORAGE.photos,
});

function clearData(type) {
  if (!adminUnlocked || !Object.prototype.hasOwnProperty.call(CLEARABLE_DATA, type)) return;
  if (confirm('Are you sure you want to clear all ' + type + '?')) {
    if (!removeData(CLEARABLE_DATA[type])) return;
    if (type === 'inquiries') { adminPages.set('inquiries-list', 1); loadAdminInquiries(); }
    if (type === 'trials') { adminPages.set('trials-list', 1); loadAdminTrials(); }
    if (type === 'photos') { loadAdminPhotos(); renderPublicGalleryPhotos(); }
    updateAdminStats();
    showToast('Data cleared.');
  }
}

function switchAdminTab(tab, btn) {
  if (!adminUnlocked) return;
  document.querySelectorAll('.admin-tab').forEach(t => {
    const active = t === btn;
    t.classList.toggle('active', active);
    t.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('.admin-section').forEach(s => { s.hidden = true; });
  const section = document.getElementById('admin-' + tab);
  if (section) section.hidden = false;
  if (tab === 'gallery') loadAdminPhotos();
}

/* ===== PHOTO UPLOAD & PUBLIC GALLERY INTEGRATION ===== */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_PHOTOS = 20;

function readMagicBytes(file) {
  return file.slice(0, 16).arrayBuffer().then(buf => new Uint8Array(buf));
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Read failed'));
    reader.readAsDataURL(file);
  });
}

async function optimizeGalleryPhoto(file, dataUrl) {
  // Keep animated formats and existing WebP files unchanged.
  if (!['image/jpeg', 'image/png'].includes(file.type)) return dataUrl;
  try {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return dataUrl;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const optimized = canvas.toDataURL('image/webp', 0.82);
    return optimized.startsWith('data:image/webp;') && optimized.length < dataUrl.length ? optimized : dataUrl;
  } catch {
    return dataUrl;
  }
}

async function uploadPhotos(e) {
  if (!adminUnlocked) return;
  const input = e.target;
  const files = Array.from(input.files || []);
  input.value = '';
  if (files.length === 0) return;

  const photos = getData(STORAGE.photos);
  const rejected = [];
  let accepted = 0;

  for (const file of files) {
    if (photos.length + accepted >= MAX_PHOTOS) {
      rejected.push(file.name + ': storage limit (' + MAX_PHOTOS + ' photos)');
      continue;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      rejected.push(file.name + ': too large (max 5 MB)');
      continue;
    }
    try {
      const magic = await readMagicBytes(file);
      if (!sniffImageType(magic)) {
        rejected.push(file.name + ': not a supported image (png/jpg/gif/webp)');
        continue;
      }
      const dataUrl = await readFileAsDataURL(file);
      if (!isValidImageDataUrl(dataUrl)) {
        rejected.push(file.name + ': invalid image data');
        continue;
      }
      const optimized = await optimizeGalleryPhoto(file, dataUrl);
      if (!isValidImageDataUrl(optimized)) {
        rejected.push(file.name + ': invalid image data');
        continue;
      }
      photos.push({ id: newId(), src: optimized, name: clampText(file.name, 120) });
      accepted++;
    } catch (err) {
      rejected.push(file.name + ': could not be read');
    }
  }

  if (accepted > 0) {
    if (replaceData(STORAGE.photos, photos, { silent: true })) {
      loadAdminPhotos();
      renderPublicGalleryPhotos();
      showToast(accepted + ' photo(s) added' + (rejected.length ? ' — ' + rejected.length + ' skipped.' : '.'));
    } else {
      showToast('⚠️ Storage full — upload fewer or smaller photos.');
      loadAdminPhotos();
    }
  } else {
    showToast('⚠️ ' + rejected.join(' · '));
  }
}

function loadAdminPhotos() {
  if (!adminUnlocked) return;
  const photos = getData(STORAGE.photos);
  const grid = document.getElementById('admin-photos');
  if (!grid) return;
  grid.textContent = '';

  const visible = photos.filter(p => p && isValidImageDataUrl(p.src));
  if (visible.length === 0) {
    const p = document.createElement('p');
    p.className = 'member-empty';
    p.textContent = photos.length ? 'No displayable photos (invalid entries skipped).' : 'No photos uploaded yet.';
    grid.appendChild(p);
    return;
  }

  visible.forEach(p => {
    const item = document.createElement('div');
    item.className = 'admin-photo-item';
    const img = document.createElement('img');
    img.setAttribute('src', p.src);
    img.setAttribute('alt', clampText(p.name, 120));
    img.setAttribute('loading', 'lazy');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = 'Delete photo';
    btn.setAttribute('aria-label', 'Delete photo');
    const icon = document.createElement('i');
    icon.className = 'fas fa-times';
    btn.appendChild(icon);
    btn.addEventListener('click', () => deletePhoto(p.id));

    item.appendChild(img);
    item.appendChild(btn);
    grid.appendChild(item);
  });
}

function deletePhoto(id) {
  if (!adminUnlocked) return;
  const photos = getData(STORAGE.photos).filter(p => p.id !== id);
  if (!replaceData(STORAGE.photos, photos, { silent: true })) {
    showToast('⚠️ Could not delete photo. Browser storage is unavailable.');
    return;
  }
  loadAdminPhotos();
  renderPublicGalleryPhotos();
  showToast('Photo deleted.');
}

function renderPublicGalleryPhotos() {
  const grid = document.getElementById('galleryGrid');
  if (!grid) return;
  grid.querySelectorAll('[data-uploaded-photo="true"]').forEach(el => el.remove());

  const photos = getData(STORAGE.photos).filter(p => p && isValidImageDataUrl(p.src));
  photos.forEach(p => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'gallery-item reveal visible';
    item.dataset.category = 'strength';
    item.dataset.uploadedPhoto = 'true';
    item.dataset.photoId = String(p.id);
    const safeTitle = clampText(p.name.replace(/\.[^.]+$/, ''), 60) || 'Gym Photo';
    item.setAttribute('aria-label', 'Open ' + safeTitle + ' photo');

    const img = document.createElement('img');
    img.setAttribute('src', p.src);
    img.setAttribute('alt', safeTitle);
    img.setAttribute('loading', 'lazy');

    const overlay = document.createElement('span');
    overlay.className = 'gallery-overlay';
    const icon = document.createElement('i');
    icon.className = 'fas fa-expand';
    icon.setAttribute('aria-hidden', 'true');
    const span = document.createElement('span');
    span.textContent = safeTitle;
    overlay.appendChild(icon);
    overlay.appendChild(span);

    item.appendChild(img);
    item.appendChild(overlay);
    grid.appendChild(item);
  });
}

/* ===== GALLERY LIGHTBOX ===== */
let currentLightboxIndex = -1;
let currentPhotoKey = '';

function readPhotoLikes() {
  return getObject(STORAGE.photoLikes, {});
}

function showPhotoLike(item) {
  const all = [...document.querySelectorAll('#galleryGrid .gallery-item')];
  currentPhotoKey = item.dataset.photoId ? 'upload-' + item.dataset.photoId : 'gallery-' + all.indexOf(item);
  updatePhotoLikeButton(Boolean(readPhotoLikes()[currentPhotoKey]));
}

function updatePhotoLikeButton(liked) {
  const button = document.getElementById('lightbox-like');
  if (!button) return;
  button.setAttribute('aria-pressed', String(liked));
  button.textContent = liked ? '♥ Liked' : '♡ Like photo';
}

function togglePhotoLike() {
  if (!currentPhotoKey) return;
  const likes = readPhotoLikes();
  const previous = Boolean(likes[currentPhotoKey]);
  updatePhotoLikeButton(!previous);
  likes[currentPhotoKey] = !previous;
  if (!setObject(STORAGE.photoLikes, likes, { silent: true })) {
    updatePhotoLikeButton(previous);
    showToast('Could not save your like.');
  }
}

function getVisibleGalleryItems() {
  return [...document.querySelectorAll('#galleryGrid .gallery-item:not(.is-hidden)')];
}

function openLightbox(el) {
  const items = getVisibleGalleryItems();
  currentLightboxIndex = items.indexOf(el);
  showPhotoLike(el);
  const img = el.querySelector('img');
  const caption = el.querySelector('.gallery-overlay span');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightbox = document.getElementById('lightbox');

  if (img && lightboxImg) {
    lightboxImg.src = img.src;
    lightboxImg.alt = img.alt || caption?.textContent || '';
  }
  if (caption && lightboxCaption) lightboxCaption.textContent = caption.textContent;
  if (lightbox) {
    lastLightboxTrigger = el;
    lightbox.classList.add('active');
    lightbox.setAttribute('role', 'dialog');
    lightbox.setAttribute('aria-modal', 'true');
    lightbox.setAttribute('aria-labelledby', 'lightbox-caption');
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => lightbox.querySelector('.lightbox-close')?.focus());
  }
}

function stepLightbox(delta) {
  const items = getVisibleGalleryItems();
  if (!items.length) return;
  currentLightboxIndex = (currentLightboxIndex + delta + items.length) % items.length;
  const target = items[currentLightboxIndex];
  showPhotoLike(target);
  const img = target.querySelector('img');
  const caption = target.querySelector('.gallery-overlay span');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  if (img && lightboxImg) {
    lightboxImg.src = img.src;
    lightboxImg.alt = img.alt || caption?.textContent || '';
  }
  if (caption && lightboxCaption) lightboxCaption.textContent = caption.textContent;
}

function closeLightbox() {
  currentPhotoKey = '';
  const lightbox = document.getElementById('lightbox');
  if (lightbox) {
    lightbox.classList.remove('active');
    if (lastLightboxTrigger?.isConnected) lastLightboxTrigger.focus();
    lastLightboxTrigger = null;
    if (!document.querySelector('.modal-overlay.active')) document.body.style.overflow = '';
  }
}

/* ===== TOAST ===== */
function stripStatusMessage(message) {
  return String(message).replace(/^[✅❌⚠️📣📩🎯👋🔓\s]+/u, '');
}

let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById('toast');
  const toastMsg = document.getElementById('toast-msg');
  const icon = toast?.querySelector('i');
  const isError = /^[⚠❌]/u.test(msg);
  const cleanMessage = stripStatusMessage(msg);
  if (toastMsg) toastMsg.textContent = cleanMessage;
  if (icon) {
    icon.className = isError ? 'fas fa-circle-exclamation' : 'fas fa-circle-check';
    icon.setAttribute('aria-hidden', 'true');
  }
  if (toast) {
    toast.dataset.state = isError ? 'error' : 'success';
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 4000);
  }
}

/* ===== HERO LIVE FLOOR STATUS ===== */
function updateHeroFloorStatus() {
  const statusEl = document.getElementById('hero-open-status');
  const hoursEl = document.getElementById('hero-today-hours');
  const classEl = document.getElementById('hero-next-class');
  const metaEl = document.getElementById('hero-next-meta');
  const bookBtn = document.getElementById('hero-next-book-btn');
  if (!statusEl || !classEl || !metaEl || !bookBtn) return;

  const now = new Date();
  const day = now.getDay(); // 0=Sun .. 6=Sat
  const hour = now.getHours() + now.getMinutes() / 60;
  const isWeekend = day === 0 || day === 6;
  const openHr = isWeekend ? 6 : 5;
  const closeHr = isWeekend ? 22 : 23;
  const isOpen = hour >= openHr && hour < closeHr;

  statusEl.textContent = isOpen ? 'Open Now' : 'Closed';
  statusEl.classList.toggle('closed', !isOpen);
  if (hoursEl) hoursEl.textContent = isWeekend ? '6:00 AM – 10:00 PM' : '5:00 AM – 11:00 PM';

  const { dayPrefix, slot: nextSlot } = AppLogic.getNextClass(now);
  classEl.textContent = nextSlot.name;
  metaEl.textContent = `${dayPrefix} · ${nextSlot.time} · Coach ${nextSlot.coach}`;
  bookBtn.dataset.program = nextSlot.name;
  bookBtn.dataset.time = nextSlot.time;
}

/* ===== TIMETABLE: TODAY HIGHLIGHT & MEMBER SPOT RESERVATIONS ===== */
function refreshTimetableUI() {
  const table = document.querySelector('#schedule .schedule-table');
  if (!table) return;
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const todayColIdx = new Date().getDay() === 0 ? 7 : new Date().getDay(); // Mon=1 .. Sun=7
  const headers = [...table.querySelectorAll('thead th')];
  headers.forEach((th, idx) => th.classList.toggle('is-today', idx === todayColIdx));

  const member = typeof getCurrentMember === 'function' ? getCurrentMember() : null;
  const bookings = typeof getClassBookings === 'function' ? getClassBookings() : [];
  const slotCounts = new Map();
  const memberSlots = new Set();
  bookings.forEach(booking => {
    slotCounts.set(booking.slotKey, (slotCounts.get(booking.slotKey) || 0) + 1);
    if (member && booking.memberId === member.id) memberSlots.add(booking.slotKey);
  });
  table.querySelectorAll('tbody tr').forEach(tr => {
    const cells = [...tr.querySelectorAll('td')];
    cells.forEach((td, idx) => {
      td.classList.toggle('is-today', idx === todayColIdx);
      const btn = td.querySelector('.class-slot[data-program]');
      if (!btn || idx === 0) return;
      const dayLabel = headers[idx]?.textContent?.trim() || dayNames[idx % 7];
      btn.dataset.day = dayLabel;
      const time = btn.dataset.time || '';
      const program = btn.dataset.program || '';
      const slotKey = typeof makeSlotKey === 'function' ? makeSlotKey(dayLabel, time, program) : `${dayLabel}|${time}|${program}`;
      const bookedCount = slotCounts.get(slotKey) || 0;
      const isMine = Boolean(member && memberSlots.has(slotKey));

      btn.classList.toggle('is-booked', isMine);
      let badge = btn.querySelector('.slot-cap');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'slot-cap';
        btn.appendChild(badge);
      }
      badge.textContent = isMine ? 'Booked' : `${Math.max(0, 16 - bookedCount)}/16 left`;
    });
  });
}

/* ===== CENTRAL EVENT BINDING (CSP-STRICT, NO INLINE HANDLERS) ===== */
function bindUiEvents() {
  document.addEventListener('click', (event) => {
    const target = event.target;

    // Admin member actions (delegated in the single UI click handler).
    const memberActionEl = target.closest('[data-member-action]');
    if (memberActionEl) {
      if (typeof handleMemberDashboardAction === 'function') {
        handleMemberDashboardAction({ target: memberActionEl });
      }
      return;
    }

    // Modal backdrop close (unless inside modal content)
    const stopPropEl = target.closest('[data-stop-propagation="true"]');
    const closeModalEl = target.closest('[data-close-modal]');
    if (closeModalEl && (!stopPropEl || closeModalEl.matches('button'))) {
      closeModal(closeModalEl.dataset.closeModal);
      return;
    }

    const closeLightboxEl = target.closest('[data-close-lightbox="true"]');
    if (closeLightboxEl && (!stopPropEl || closeLightboxEl.matches('button'))) {
      closeLightbox();
      return;
    }

    const stepBtn = target.closest('[data-lightbox-step]');
    if (stepBtn) {
      stepLightbox(Number(stepBtn.dataset.lightboxStep) || 1);
      return;
    }

    const actionEl = target.closest('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      if (action === 'toggle-menu') toggleMenu();
      else if (action === 'open-member') openMemberLoginModal();
      else if (action === 'open-trial') {
        const isScheduleSlot = Boolean(actionEl.closest('#schedule .class-slot'));
        const activeMember = typeof getCurrentMember === 'function' ? getCurrentMember() : null;
        if (isScheduleSlot && activeMember && typeof toggleMemberClassBooking === 'function') {
          toggleMemberClassBooking(actionEl.dataset.day || 'Today', actionEl.dataset.time || '', actionEl.dataset.program || '');
        } else {
          openTrialModal(actionEl.dataset.program, actionEl.dataset.time);
        }
      }
      else if (action === 'open-inquiry') {
        const plan = actionEl.dataset.plan;
        let note = actionEl.dataset.note;
        if (!note && plan && currentBillingCycle !== 'monthly') {
          const card = actionEl.closest('.plan-card[data-monthly]');
          const price = card?.querySelector('.price-val')?.textContent || '';
          note = `Interested in ${currentBillingCycle} billing${price ? ` (₹${price}/mo)` : ''}.`;
        }
        openInquiryModal(plan, note);
      }
      else if (action === 'scroll-to') smoothScrollTo(actionEl.dataset.target);
      else if (action === 'scroll-top') scrollToTop();
      else if (action === 'copy-address') copyAddress();
      else if (action === 'open-whatsapp') openWhatsApp();
      else if (action === 'wa-contact') contactHandoffFromForm();
      else if (action === 'wa-trial') trialHandoffFromForm();
      else if (action === 'wa-inquiry') inquiryHandoffFromForm();
      else if (action === 'member-logout') logoutMember();
      else if (action === 'member-switch-plan') switchMemberPlan();
      else if (action === 'fill-demo-member') fillDemoMemberCredentials();
      else if (action === 'open-admin') openAdminPanel();
      else if (action === 'admin-provision') adminProvision();
      else if (action === 'admin-login') adminLogin();
      else if (action === 'admin-reset') adminResetAccess();
      else if (action === 'admin-change-pass') adminChangePasscode();
      else if (action === 'admin-change-pass-submit') adminSubmitPasscodeChange();
      else if (action === 'admin-change-pass-cancel') adminCancelPasscodeChange();
      return;
    }

    const loadBarBtn = target.closest('[data-load-bar]');
    if (loadBarBtn) {
      loadWeightOnBarbell(loadBarBtn.dataset.loadBar);
      return;
    }

    const savePrBtn = target.closest('[data-save-pr]');
    if (savePrBtn) {
      const activeMember = typeof getCurrentMember === 'function' ? getCurrentMember() : null;
      if (!activeMember) {
        showToast('Log in to the Member Portal to save PRs.');
        openMemberLoginModal();
      } else {
        saveMemberPr(savePrBtn.dataset.savePr, savePrBtn.dataset.saveWeight, savePrBtn.dataset.saveReps);
      }
      return;
    }

    const cancelBookingBtn = target.closest('[data-cancel-booking]');
    if (cancelBookingBtn) {
      const [day, time, program] = String(cancelBookingBtn.dataset.cancelBooking || '').split('|');
      if (day && program) toggleMemberClassBooking(day, time, program);
      return;
    }

    const deletePrBtn = target.closest('[data-delete-pr]');
    if (deletePrBtn) {
      deleteMemberPr(deletePrBtn.dataset.deletePr);
      return;
    }

    const calcTabBtn = target.closest('[data-calc-tab]');
    if (calcTabBtn) {
      switchCalcTab(calcTabBtn.dataset.calcTab);
      return;
    }

    const galleryFilterBtn = target.closest('[data-gallery-filter]');
    if (galleryFilterBtn) {
      filterGallery(galleryFilterBtn.dataset.galleryFilter, galleryFilterBtn);
      return;
    }

    const scheduleFilterBtn = target.closest('[data-schedule-filter]');
    if (scheduleFilterBtn) {
      filterSchedule(scheduleFilterBtn.dataset.scheduleFilter, scheduleFilterBtn);
      return;
    }

    const billingBtn = target.closest('[data-billing]');
    if (billingBtn) {
      setBillingCycle(billingBtn.dataset.billing, billingBtn);
      return;
    }

    const memberAuthBtn = target.closest('[data-member-auth]');
    if (memberAuthBtn) {
      toggleMemberAuth(memberAuthBtn.dataset.memberAuth);
      return;
    }

    const adminTabBtn = target.closest('[data-admin-tab]');
    if (adminTabBtn) {
      switchAdminTab(adminTabBtn.dataset.adminTab, adminTabBtn);
      return;
    }

    const exportBtn = target.closest('[data-export-csv]');
    if (exportBtn) {
      exportAdminCsv(exportBtn.dataset.exportCsv);
      return;
    }

    const clearBtn = target.closest('[data-clear-data]');
    if (clearBtn) {
      clearData(clearBtn.dataset.clearData);
      return;
    }

    const faqBtn = target.closest('.faq-question');
    if (faqBtn) {
      toggleFaq(faqBtn);
      return;
    }

    const galleryItem = target.closest('#galleryGrid .gallery-item');
    if (galleryItem) {
      openLightbox(galleryItem);
    }
  });

  document.getElementById('calc-macros-form')?.addEventListener('submit', calculateMacros);
  document.getElementById('calc-1rm-form')?.addEventListener('submit', calculateOneRepMax);
  document.getElementById('calc-plates-form')?.addEventListener('submit', calculatePlateLoader);
  document.getElementById('contact-form')?.addEventListener('submit', submitInquiry);
  document.getElementById('trial-form')?.addEventListener('submit', submitTrial);
  document.getElementById('inquiry-form')?.addEventListener('submit', submitMembership);
  document.getElementById('member-login-form')?.addEventListener('submit', handleMemberLogin);
  document.getElementById('member-register-form')?.addEventListener('submit', handleMemberRegister);
  document.getElementById('member-pr-form')?.addEventListener('submit', handleMemberPrSubmit);

  document.getElementById('admin-inquiry-search')?.addEventListener('input', debounceListSearch('inquiries-list', loadAdminInquiries));
  document.getElementById('admin-trial-search')?.addEventListener('input', debounceListSearch('trials-list', loadAdminTrials));
  document.getElementById('admin-member-search')?.addEventListener('input', debounceListSearch('admin-members-list', () => refreshAdminMemberList()));

  document.getElementById('photo-upload-trigger')?.addEventListener('click', () => {
    document.getElementById('photo-input')?.click();
  });
  document.getElementById('photo-input')?.addEventListener('change', uploadPhotos);

  document.addEventListener('input', (event) => {
    const control = event.target.closest?.('[aria-invalid="true"]');
    if (control) clearFieldError(control);
  });
}

/* ===== INITIALIZATION ===== */
document.addEventListener('DOMContentLoaded', () => {
  bindUiEvents();
  document.querySelectorAll('.billing-btn, .filter-pill, .admin-tab').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.classList.contains('active')));
  });
  document.getElementById('lightbox-like')?.addEventListener('click', togglePhotoLike);
  document.querySelectorAll('img[loading="lazy"]').forEach(image => {
    if (image.complete) return;
    image.classList.add('image-pending');
    const finish = () => image.classList.remove('image-pending');
    image.addEventListener('load', finish, { once: true });
    image.addEventListener('error', finish, { once: true });
  });
  const year = document.getElementById('copyright-year');
  if (year) year.textContent = String(new Date().getFullYear());

  const config = window.IRONFORGE_CONFIG || {};
  document.querySelectorAll('[data-config="phone"]').forEach(link => {
    if (config.contactPhone) {
      const dial = sanitizeTel(config.contactPhone);
      if (dial) link.href = `tel:${dial}`;
      link.textContent = config.contactPhone;
    }
  });
  document.querySelectorAll('[data-config="email"]').forEach(link => {
    if (config.contactEmail) {
      link.href = `mailto:${config.contactEmail}`;
      link.textContent = config.contactEmail;
    }
  });

  revealOnScroll();
  onScrollUpdate();
  updateHeroFloorStatus();
  refreshTimetableUI();
  renderPublicGalleryPhotos();
  calculateMacros();
  calculateOneRepMax();
  calculatePlateLoader();
});
