'use strict';

/**
 * 悠然 · 会员礼遇专页
 * 独立页面：公开礼遇预览、会员登录、当前等级、进度、专属礼遇与藏境私人邀约入口。
 */
(() => {
  const TOKEN_KEY = 'youran_member_token';
  const LANG_KEY = 'youran_language';
  let lang = localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'zh';
  const state = {
    config: { tiers: [], benefits: [] }, member: null, privateLunch: null,
    notifications: [], notificationsLoaded: false, toastTimer: null,
    booking: {
      modalOpen: false, type: null, sessions: [], reservations: [], order: null,
      selectedId: '', step: 'select', busy: false, message: '', error: '',
      lastFocus: null, inerted: [], closeTimer: null
    }
  };

  const T = {
    zh: {
      skip: '跳至主要内容', back: '返回悠然', langToggle: 'EN',
      heroEyebrow: 'THE YOURAN CIRCLE · 悠然会', heroTitle: '会员礼遇', heroEn: 'MEMBER PRIVILEGES',
      heroLead: '以味为契，以心相待。一席悠然，礼遇不止于此。',
      statTiers: '会员身份', statBenefits: '专属礼遇', statSeasons: '四季相待',
      quote: '味有尽时，礼无终期。', quoteBy: '悠然会 · 会员礼遇',
      tiersEyebrow: 'THE TIERS', tiersTitle: '层阶有度 · 礼遇相生', tiersLead: '累计消费自动升级，等级越高，礼遇愈深。',
      benefitsEyebrow: 'THE PRIVILEGES', benefitsTitle: '专属礼遇', benefitsLead: '从一席私宴到一封邀约，每一重礼遇，皆为知味之人而设。',
      innerEyebrow: 'FOR THE INNER CIRCLE', innerTitle: '米总私人午餐 · 由您择时', innerLead: '藏境会员专属的私人邀约，由您选择日期与时间，餐厅与您确认。',
      innerCta: '前往会员中心选择时间 →', footerTag: '融合百味 · 悠然自得', footerNote: '悠然会员礼遇 · 每一重礼遇，皆为知味之人而设。',
      guestKicker: 'WELCOME TO THE CIRCLE', guestTitle: '已是悠然会员？', guestLead: '登录后，查看您的当前等级与已解锁礼遇。手机号首次登录将自动成为会员。',
      phoneLabel: '手机号', nameLabel: '称呼（选填）', phonePlaceholder: '请输入 11 位手机号', namePlaceholder: '如何称呼您',
      loginBtn: '入席 · 查看我的礼遇', loggingIn: '正在入席…', phoneInvalid: '请输入正确的 11 位手机号', loginError: '登录未成功，请稍后再试',
      guestNote: '会员权益按累计消费自动解锁；登录后可查看已有礼遇。',
      partyTitle: '预约主厨的 Party', partyLead: '每月 5、15、25 号晚上举行，每场五席；主厨挚友（第 4 级，累计消费满 ¥100,000）及以上会员可免费预约，不收取费用；每人每月 1 次，使用正常场次名额。', partyCta: '免费预约主厨的 Party →', partyCtaLocked: '主厨挚友及以上可预约',
      lunchTitle: '预约米总的午餐 · 四季拍卖', lunchLead: '一年 4 场，分别在春、夏、秋、冬四季之初举行；仅至臻典藏及以上会员可预约线下拍卖座位提醒。', lunchCta: '预约米总的午餐 →',
      bookingPartyKicker: "CHEF'S PRIVATE SOIRÉE", bookingLunchKicker: 'LUNCH WITH MR. MI', bookingPartyTitle: '预约主厨的 Party', bookingLunchTitle: '预约米总的午餐', bookingPartyLead: '每月 5、15、25 号晚上举行，每场五席；会员礼遇免费预约，不收取费用；请选择参加的场次，每人每月限 1 次。', bookingLunchLead: '一年 4 场，四季之初举行；请选择您想登记拍卖座位提醒的场次。', bookingPartyNote: '预约免费，不产生支付；但会占用本月正常场次名额，每人每月限 1 次。', bookingLunchNote: '预约仅登记拍卖座位提醒，不代表已获得席位；最终席位以线下拍卖为准。', bookingSubmitParty: '确认免费预约', bookingSubmitLunch: '提交拍卖座位提醒', bookingSubmitting: '正在提交…', bookingPayNow: '确认支付 {amount}', bookingPaying: '正在支付…', bookingDone: '完成', bookingOrderCreated: '预约订单已创建，请确认支付', bookingPendingOrder: '您有一笔待支付的主厨 Party 订单，请继续完成支付', bookingPaid: '预约成功，已加入您的会员消费累计', bookingFreeSuccess: '预约成功 · 本次免费，已占用本月正常名额', bookingLunchSuccess: '已登记本场拍卖座位提醒', bookingError: '操作未成功，请稍后重试', bookingLoading: '正在准备可预约场次…', bookingNoSessions: '暂无可预约场次', bookingChooseSession: '请先选择场次', bookingSessionFull: '本场已约满', bookingRemaining: '剩余 {remaining} / {total} 席', bookingReserved: '已预约', bookingAlreadyThisMonth: '本月已购买过主厨的 Party，每人每月限 1 次', bookingFullParty: '本场主厨 Party 已约满，请选择其他场次', bookingSessionUnavailable: '该场次已结束或不可预约', bookingPartyUnavailable: '主厨的 Party 暂未开放预约', bookingOrderNo: '预约订单号', bookingAmount: '应付金额',
      activityTitle: '近期活动', activityEmpty: '近期暂无活动通知', activityLoading: '正在读取活动通知…', activityViewFull: '点击放大查看',
      memberEyebrow: 'YOUR MEMBERSHIP', greeting: '见字如晤，{name}', memberCentre: '进入会员中心', logout: '退出会员',
      tierCurrent: '当前等级', spendLabel: '累计消费 {amount}',
    tierThreshold: '累计消费 {amount}', tierStarter: '入会即享', tierStarterPerk: '开启悠然会员礼遇',
    infiniteThreshold: '∞ · 最高权限专属', infiniteCurrent: '∞ · 无限等级 · 全站礼遇已开启', infiniteSpend: '无限尊享 · 无消费上限',
    progressText: '已行至下一重礼遇的 {percent}% · {next}', needSpend: '尚需累计消费 {amount}', highest: '已臻藏境 · 礼遇已圆满',
      nextHidden: '更高一重礼遇，静候相逢', span: '满 {amount} 即启',
      benefitThreshold: '累计消费满 {amount}', unlocked: '已解锁', locked: '待解锁', contactLabel: '专属联系方式', copy: '复制', copied: '已复制',
      tierEmpty: '会员等级静候揭晓。', benefitsEmpty: '礼遇静候揭晓。',
      innerEmpty: '尚未提交私人午餐邀约时间', innerStatus: '您的私人午餐邀约时间：{time} · {status}',
      inviteStatus: { pending: '待确认', contacted: '已联系', completed: '已完成', cancelled: '已取消' },
      toastLogin: '欢迎回来，{name}', toastLogout: '已退出会员', toastCopied: '已复制到剪贴板', loadError: '页面加载未成，请稍后刷新重试。',
      noDescription: '悠然会员专属礼遇，达标自动解锁。'
    },
    en: {
      skip: 'Skip to main content', back: 'Back to Youran', langToggle: '中文',
      heroEyebrow: 'THE YOURAN CIRCLE', heroTitle: 'Member Privileges', heroEn: 'MEMBER PRIVILEGES',
      heroLead: 'A table kept for those who savour. At Youran, welcome goes beyond the plate.',
      statTiers: 'Membership tiers', statBenefits: 'Curated privileges', statSeasons: 'Seasons of care',
      quote: 'Taste passes; courtesy endures.', quoteBy: 'The Youran Circle',
      tiersEyebrow: 'THE TIERS', tiersTitle: 'Degrees of welcome', tiersLead: 'Cumulative spending opens each new tier, and with it a deeper measure of care.',
      benefitsEyebrow: 'THE PRIVILEGES', benefitsTitle: 'Privileges reserved for you', benefitsLead: 'From a private dinner to a personal invitation — each privilege is kept for those who savour.',
      innerEyebrow: 'FOR THE INNER CIRCLE', innerTitle: 'A private lunch with Mr. Mi · your time', innerLead: 'An invitation reserved for Inner Circle members. Choose a date and time; the restaurant will confirm with you.',
      innerCta: 'Choose your time in the member centre →', footerTag: 'Blended flavours · quiet contentment', footerNote: 'Youran member privileges · a seat kept for those who savour.',
      guestKicker: 'WELCOME TO THE CIRCLE', guestTitle: 'Already a Youran member?', guestLead: 'Sign in to see your current tier and unlocked privileges. New phone numbers become members on first sign-in.',
      phoneLabel: 'Mobile number', nameLabel: 'Name (optional)', phonePlaceholder: '11-digit mobile number', namePlaceholder: 'How may we address you?',
      loginBtn: 'Enter · view my privileges', loggingIn: 'Entering…', phoneInvalid: 'Please enter a valid 11-digit mobile number', loginError: 'Sign-in was not completed. Please try again.',
      guestNote: 'Privileges unlock automatically with cumulative spending; sign in to see the ones you already hold.',
      partyTitle: 'Reserve the Chef’s Party', partyLead: 'Held on the evenings of the 5th, 15th and 25th each month, five seats per evening. Available for free to Chef’s Circle (tier 4, cumulative spending of ¥100,000 or more) and above; one reservation per member per month, using a regular seat.', partyCta: 'Reserve the Chef’s Party for free →', partyCtaLocked: 'Available from Chef’s Circle and above',
      lunchTitle: 'Reserve lunch with Mr. Mi · Seasonal auction', lunchLead: 'Four times a year at the beginning of each season. Auction-seat reminders are open only to Legacy Circle members and above.', lunchCta: 'Reserve lunch with Mr. Mi →',
      bookingPartyKicker: "CHEF'S PRIVATE SOIRÉE", bookingLunchKicker: 'LUNCH WITH MR. MI', bookingPartyTitle: 'Reserve the Chef’s Party', bookingLunchTitle: 'Reserve lunch with Mr. Mi', bookingPartyLead: 'Held on the evenings of the 5th, 15th and 25th each month, five seats per evening. Free for members as a privilege — choose the evening you would like to attend; once per member per month.', bookingLunchLead: 'Four dates a year at the beginning of each season. Choose the date for which you would like an auction-seat reminder.', bookingPartyNote: 'Booking is free and no payment is required. It still uses a regular seat for the month, with a limit of one per member per month.', bookingLunchNote: 'A reminder is not a guaranteed seat; final seats are allocated at the offline auction.', bookingSubmitParty: 'Confirm free reservation', bookingSubmitLunch: 'Register auction-seat reminder', bookingSubmitting: 'Submitting…', bookingPayNow: 'Confirm payment {amount}', bookingPaying: 'Paying…', bookingDone: 'Done', bookingOrderCreated: 'Your reservation order is ready for payment', bookingPendingOrder: 'You have an unpaid Chef’s Party order. Please complete payment.', bookingPaid: 'Reservation confirmed and added to your membership spending', bookingFreeSuccess: 'Reservation confirmed · free this time · a regular seat for this month has been used', bookingLunchSuccess: 'Your auction-seat reminder is registered', bookingError: 'The action did not complete. Please try again.', bookingLoading: 'Preparing available sessions…', bookingNoSessions: 'No sessions available for booking', bookingChooseSession: 'Please select a session first', bookingSessionFull: 'Fully booked', bookingRemaining: '{remaining} of {total} seats left', bookingReserved: 'Reserved', bookingAlreadyThisMonth: 'You have already booked the Chef’s Party this month. Limit 1 per member per month.', bookingFullParty: 'This Chef’s Party session is fully booked. Please choose another.', bookingSessionUnavailable: 'That session has ended or is unavailable', bookingPartyUnavailable: 'Chef’s Party bookings are not open at the moment', bookingOrderNo: 'Reservation order', bookingAmount: 'Amount due',
      activityTitle: 'Recent activity', activityEmpty: 'No activity notices at the moment', activityLoading: 'Reading activity notices…', activityViewFull: 'Click to enlarge',
      memberEyebrow: 'YOUR MEMBERSHIP', greeting: 'Welcome, {name}', memberCentre: 'Open the member centre', logout: 'Sign out',
      tierCurrent: 'Current tier', spendLabel: 'Cumulative spend {amount}',
    tierThreshold: 'Cumulative spend {amount}', tierStarter: 'From your first visit', tierStarterPerk: 'Begin your Youran privileges',
    infiniteThreshold: '∞ · Supreme privilege only', infiniteCurrent: '∞ · Infinite tier · every privilege unlocked', infiniteSpend: 'Unlimited privileges · no spending cap',
    progressText: '{percent}% toward the next privilege · {next}', needSpend: '{amount} more in cumulative spending', highest: 'Inner Circle reached · every privilege is open',
      nextHidden: 'A further privilege waits beyond', span: 'Opens at {amount}',
      benefitThreshold: 'Cumulative spend {amount}', unlocked: 'Unlocked', locked: 'Awaiting', contactLabel: 'Private contact', copy: 'Copy', copied: 'Copied',
      tierEmpty: 'The tiers are on their way.', benefitsEmpty: 'The privileges are on their way.',
      innerEmpty: 'No private lunch time submitted yet', innerStatus: 'Your private lunch invitation: {time} · {status}',
      inviteStatus: { pending: 'Pending', contacted: 'Contacted', completed: 'Completed', cancelled: 'Cancelled' },
      toastLogin: 'Welcome back, {name}', toastLogout: 'Signed out', toastCopied: 'Copied to clipboard', loadError: 'This page could not be loaded. Please refresh and try again.',
      noDescription: 'A privilege reserved for Youran members, unlocked with cumulative spending.'
    }
  };

  function tr(key, vars = {}) {
    let value = T[lang];
    for (const part of String(key).split('.')) {
      if (value && typeof value === 'object' && part in value) value = value[part];
      else { value = undefined; break; }
    }
    if (typeof value !== 'string') return key;
    return value.replace(/\{(\w+)\}/g, (match, name) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match));
  }

  function tx(obj, base) {
    if (!obj) return '';
    return lang === 'en'
      ? (obj[`${base}_en`] || obj[`${base}_zh`] || '')
      : (obj[`${base}_zh`] || obj[`${base}_en`] || '');
  }

  function $(id) { return document.getElementById(id); }

  function el(tag, className = '', text = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function fmt(amount) {
    return `¥${Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }

  function pad(value) { return String(value).padStart(2, '0'); }

  function roman(value) {
    const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
    return numerals[value - 1] || String(value);
  }

  function token() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (error) { return ''; }
  }

  async function readJson(response) {
    let payload = null;
    try { payload = await response.json(); } catch (error) { payload = null; }
    return { response, payload };
  }

  function showToast(message) {
    const toast = $('benefitsToast');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => { toast.hidden = true; }, 2800);
  }

  function applyStaticText() {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.documentElement.dataset.locale = lang;
    document.querySelectorAll('[data-b]').forEach((element) => { element.textContent = tr(element.dataset.b); });
    const langToggle = $('benefitsLangToggle');
    if (langToggle) langToggle.textContent = tr('langToggle');
  }

  function visibleTiers() {
    const tiers = state.config && Array.isArray(state.config.tiers) ? state.config.tiers : [];
    return tiers
      .filter((tier) => !tier.hidden || (state.member && state.member.tier && tier.id === state.member.tier.id))
      .slice()
      .sort((a, b) => Number(Boolean(a.special)) - Number(Boolean(b.special)) || Number(a.threshold) - Number(b.threshold));
  }

  function visibleBenefits() {
    if (state.member) return Array.isArray(state.member.benefits) ? state.member.benefits.slice() : [];
    return state.config && Array.isArray(state.config.benefits) ? state.config.benefits.slice() : [];
  }

  function updateStats() {
    const tierCount = $('benefitsTierCount');
    const benefitCount = $('benefitsBenefitCount');
    if (tierCount) tierCount.textContent = pad(visibleTiers().length);
    if (benefitCount) benefitCount.textContent = pad(visibleBenefits().length);
  }

  function renderMemberCard() {
    const box = $('benefitsMemberCard');
    if (!box) return;
    box.replaceChildren();
    if (!state.member) {
      box.append(
        el('p', 'benefits-member-kicker', tr('guestKicker')),
        el('h3', '', tr('guestTitle')),
        el('p', 'benefits-member-lead', tr('guestLead'))
      );
      const form = el('form', 'benefits-login-form');
      form.id = 'benefitsLoginForm';
      form.noValidate = true;
      const phoneField = el('div', 'benefits-field');
      const phoneLabel = el('label', '', tr('phoneLabel'));
      phoneLabel.htmlFor = 'benefitsPhoneInput';
      const phoneInput = document.createElement('input');
      phoneInput.id = 'benefitsPhoneInput'; phoneInput.name = 'phone'; phoneInput.type = 'tel';
      phoneInput.inputMode = 'tel'; phoneInput.autocomplete = 'tel'; phoneInput.maxLength = 16;
      phoneInput.placeholder = tr('phonePlaceholder');
      phoneField.append(phoneLabel, phoneInput);
      const nameField = el('div', 'benefits-field');
      const nameLabel = el('label', '', tr('nameLabel'));
      nameLabel.htmlFor = 'benefitsNameInput';
      const nameInput = document.createElement('input');
      nameInput.id = 'benefitsNameInput'; nameInput.name = 'name'; nameInput.type = 'text';
      nameInput.maxLength = 30; nameInput.autocomplete = 'name'; nameInput.placeholder = tr('namePlaceholder');
      nameField.append(nameLabel, nameInput);
      const submit = el('button', 'benefits-btn benefits-btn-dark benefits-member-login-btn', tr('loginBtn'));
      submit.type = 'submit'; submit.id = 'benefitsLoginSubmit';
      form.append(phoneField, nameField, submit);
      const error = el('p', 'benefits-form-error', '');
      error.id = 'benefitsLoginError'; error.hidden = true; error.setAttribute('role', 'alert');
      box.append(form, error, el('p', 'benefits-form-note', tr('guestNote')));
      form.addEventListener('submit', (event) => { event.preventDefault(); login(); });
      return;
    }

    const member = state.member;
    const tier = member.tier || {};
    const welcome = el('div', 'benefits-member-welcome');
    const copy = el('div');
    copy.append(el('p', 'benefits-member-kicker', tr('memberEyebrow')));
    copy.append(el('h3', '', tr('greeting', { name: member.name || '悠然会员' })));
    const tierLine = el('div', 'benefits-member-tierline');
    const tierBadge = el('span', 'benefits-member-tier-badge', `${tier.icon || '✦'} ${tx(tier, 'name') || ''}`);
    tierLine.append(tierBadge, el('span', '', member.supreme ? tr('infiniteSpend') : tr('spendLabel', { amount: fmt(member.total_spend) })));
    copy.append(tierLine);
    const actions = el('div', 'benefits-member-actions');
    const centre = el('a', 'benefits-btn benefits-btn-outline', tr('memberCentre'));
    centre.href = '/?openMember=1';
    const logout = el('button', 'benefits-btn benefits-btn-outline', tr('logout'));
    logout.type = 'button'; logout.id = 'benefitsLogoutBtn';
    logout.addEventListener('click', () => logoutMember());
    actions.append(centre, logout);
    welcome.append(copy, actions);
    box.append(welcome);

    if (member.progress && typeof member.progress.percent === 'number') {
      const progress = el('div', 'benefits-member-progress');
      const track = el('div', 'benefits-progress-track');
      const fill = el('div', 'benefits-progress-fill');
      fill.style.width = `${Math.max(0, Math.min(100, member.progress.percent))}%`;
      track.appendChild(fill);
      progress.appendChild(track);
      let text = '';
      if (member.supreme) text = tr('infiniteCurrent');
      else if (member.tier && member.tier.id === 'innercircle') text = tr('highest');
      else if (member.next_tier) {
        const next = member.next_tier.hidden ? tr('nextHidden') : tx(member.next_tier, 'name');
        text = tr('progressText', { percent: member.progress.percent, next });
        if (Number(member.progress.remaining) > 0) text += ` · ${tr('needSpend', { amount: fmt(member.progress.remaining) })}`;
      }
      if (text) progress.appendChild(el('p', 'benefits-member-progress-text', text));
      box.append(progress);
    }
    box.append(el('p', 'benefits-member-quote', '— 悠然会'));
  }

  function renderTiers() {
    const grid = $('benefitsTiers');
    if (!grid) return;
    grid.replaceChildren();
    const tiers = visibleTiers();
    if (!tiers.length) { grid.appendChild(el('p', 'benefits-empty', tr('tierEmpty'))); return; }
    const currentId = state.member && state.member.tier ? state.member.tier.id : '';
    tiers.forEach((tier, index) => {
      const card = el('article', `benefits-tier-card${tier.hidden ? ' is-inner' : ''}${tier.special ? ' is-infinite' : ''}${tier.id === currentId ? ' is-current' : ''}`);
      const top = el('div', 'benefits-tier-top');
      top.append(el('span', 'benefits-tier-roman', roman(index + 1)));
      if (tier.id === currentId) top.append(el('span', 'benefits-tier-current', tr('tierCurrent')));
      card.append(top, el('span', 'benefits-tier-icon', tier.icon || '✦'));
      card.append(el('h3', '', tx(tier, 'name')), el('p', 'benefits-tier-en', tx(tier, 'name_en') || ''));
      card.append(el('p', 'benefits-tier-threshold',
        tier.special ? tr('infiniteThreshold') : Number(tier.threshold) === 0 ? tr('tierStarter') : tr('tierThreshold', { amount: fmt(tier.threshold) })));
      const perks = el('ul', 'benefits-tier-perks');
      const list = Array.isArray(tier.perks) ? tier.perks : [];
      if (!list.length) perks.append(el('li', 'benefits-perk-empty', tr('tierStarterPerk')));
      else list.forEach((perk) => perks.appendChild(el('li', '', tx(perk, 'name'))));
      card.append(perks);
      grid.appendChild(card);
    });
  }

  async function copyText(text, button) {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; }
    } catch (error) { ok = false; }
    if (!ok) {
      const area = document.createElement('textarea');
      area.value = text; area.style.position = 'fixed'; area.style.opacity = '0';
      document.body.appendChild(area); area.select();
      try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
      area.remove();
    }
    if (ok) {
      showToast(tr('toastCopied'));
      if (button) {
        const original = button.textContent;
        button.textContent = tr('copied');
        window.setTimeout(() => { button.textContent = original; }, 1500);
      }
    }
  }

  function renderBenefits() {
    const grid = $('benefitsGrid');
    if (!grid) return;
    grid.replaceChildren();
    const benefits = visibleBenefits().slice().sort((a, b) => Number(a.threshold) - Number(b.threshold));
    if (!benefits.length) { grid.appendChild(el('p', 'benefits-empty', tr('benefitsEmpty'))); return; }
    benefits.forEach((benefit, index) => {
      const unlocked = Boolean(state.member && benefit.unlocked);
      const isInner = Boolean(benefit.hidden) || Number(benefit.threshold) >= 1000000;
      const card = el('article', `benefits-benefit-card${isInner ? ' is-inner' : ''}${unlocked ? '' : ' is-locked'}`);
      const top = el('div', 'benefits-benefit-top');
      top.append(el('span', 'benefits-benefit-index', pad(index + 1)), el('span', `benefits-benefit-state${unlocked ? ' is-open' : ''}`, unlocked ? tr('unlocked') : tr('locked')));
      card.append(top, el('h3', '', tx(benefit, 'name')));
      const description = tx(benefit, 'description');
      card.append(el('p', 'benefits-benefit-desc', description || tr('noDescription')));
      if (state.member && unlocked && benefit.contact) {
        const contact = el('div', 'benefits-contact');
        contact.append(el('span', 'benefits-contact-label', tr('contactLabel')), el('code', '', benefit.contact));
        const copy = el('button', 'benefits-copy', tr('copy'));
        copy.type = 'button';
        copy.addEventListener('click', () => copyText(benefit.contact, copy));
        contact.appendChild(copy);
        card.append(contact);
      }
      const foot = el('div', 'benefits-benefit-foot');
      foot.append(el('span', 'benefits-benefit-threshold', tr('benefitThreshold', { amount: fmt(benefit.threshold) })));
      card.append(foot);
      grid.appendChild(card);
    });
  }

  function canBookParty(member = state.member) {
    return Boolean(member && (Number(member.total_spend) >= 100000
      || ['chef', 'legend', 'innercircle'].includes(member.tier && member.tier.id)));
  }

  function canBookLunch(member = state.member) {
    return Boolean(member && (Number(member.total_spend) >= 500000
      || ['legend', 'innercircle'].includes(member.tier && member.tier.id)));
  }

  function renderMemberHub() {
    const hub = $('benefitsMemberHub');
    if (!hub) return;
    const loggedIn = Boolean(state.member);
    hub.hidden = !loggedIn;
    if (loggedIn) {
      const partyAllowed = canBookParty();
      const lunchAllowed = canBookLunch();
      const partyCard = $('benefitsPartyCard');
      const lunchCard = $('benefitsLunchCard');
      const stack = $('benefitsBookingStack');
      if (partyCard) partyCard.hidden = !partyAllowed;
      if (lunchCard) lunchCard.hidden = !lunchAllowed;
      if (stack) stack.hidden = !partyAllowed && !lunchAllowed;
      hub.classList.toggle('is-notice-only', !partyAllowed && !lunchAllowed);
    }
    renderActivity();
  }

  function formatNoticeDate(value) {
    const date = new Date(value || '');
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'zh-CN', { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  }

  function renderActivity() {
    const list = $('benefitsActivityList');
    if (!list) return;
    list.replaceChildren();
    if (!state.notificationsLoaded) {
      list.appendChild(el('p', 'benefits-activity-empty', tr('activityLoading')));
      return;
    }
    const rows = Array.isArray(state.notifications) ? state.notifications : [];
    if (!rows.length) {
      list.appendChild(el('p', 'benefits-activity-empty', tr('activityEmpty')));
      return;
    }
    rows.slice(0, 4).forEach((row) => {
      const item = el('article', 'benefits-activity-item');
      const published = formatNoticeDate(row.publishedAt || row.createdAt);
      item.dataset.activityTitle = row.title || '';
      item.dataset.activityContent = row.content || '';
      item.dataset.activityDate = published;
      item.tabIndex = 0;
      item.setAttribute('role', 'button');
      item.setAttribute('aria-label', `${row.title || ''} · ${tr('activityViewFull')}`);
      const meta = el('div', 'benefits-activity-meta');
      meta.append(el('span', 'benefits-activity-date', published), el('strong', 'benefits-activity-title', row.title || ''));
      item.append(meta, el('p', 'benefits-activity-content', row.content || ''), el('span', 'activity-item-more', tr('activityViewFull')));
      list.appendChild(item);
    });
  }

  async function loadNotifications() {
    try {
      const { response, payload } = await readJson(await fetch('/api/notifications', { cache: 'no-store' }));
      if (response.ok && payload && payload.success && Array.isArray(payload.data)) state.notifications = payload.data;
    } catch (error) { /* keep last list */ }
    state.notificationsLoaded = true;
    renderActivity();
  }

  /** 在礼遇专页看过完整权益后，将这些权益标记为已查看，回到首页时不再重复弹窗。 */
  async function ackPendingBenefits() {
    if (!state.member || !Array.isArray(state.member.pending_benefits) || !state.member.pending_benefits.length) return;
    try {
      const { response, payload } = await readJson(await fetch('/api/member/notifications/ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}`, Accept: 'application/json' },
        body: JSON.stringify({ benefits: state.member.pending_benefits })
      }));
      if (response.ok && payload && payload.success) state.member = payload.data;
    } catch (error) { /* viewing privileges must not be blocked by this */ }
  }

  async function memberFetch(path, options = {}) {
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (token()) headers.Authorization = `Bearer ${token()}`;
    const { response, payload } = await readJson(await fetch(path, {
      method: options.method || 'GET', headers, cache: 'no-store',
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    }));
    return {
      response, payload,
      data: payload && payload.success ? payload.data : null,
      message: payload && payload.message ? payload.message : ''
    };
  }

  function bookingCopy() {
    if (state.booking.type === 'party') {
      return {
        kicker: tr('bookingPartyKicker'), title: tr('bookingPartyTitle'),
        lead: tr('bookingPartyLead'), note: tr('bookingPartyNote')
      };
    }
    return {
      kicker: tr('bookingLunchKicker'), title: tr('bookingLunchTitle'),
      lead: tr('bookingLunchLead'), note: tr('bookingLunchNote')
    };
  }

  function sessionUnavailable(session) {
    const b = state.booking;
    if (!session) return true;
    if (b.type === 'party') return Number(session.remaining) <= 0;
    return b.reservations.some((row) => row.sessionId === session.id);
  }

  function chooseBookingSelection() {
    const b = state.booking;
    let selected = b.sessions.find((session) => session.id === b.selectedId && !sessionUnavailable(session));
    if (!selected) selected = b.sessions.find((session) => !sessionUnavailable(session)) || null;
    b.selectedId = selected ? selected.id : '';
    return selected;
  }

  function renderBooking() {
    const b = state.booking;
    const modal = $('benefitsBookingModal');
    if (!modal || !b.type) return;
    const copy = bookingCopy();
    const kicker = $('benefitsBookingKicker');
    const title = $('benefitsBookingTitle');
    const lead = $('benefitsBookingLead');
    const note = $('benefitsBookingNote');
    const status = $('benefitsBookingStatus');
    const error = $('benefitsBookingError');
    const submit = $('benefitsBookingSubmit');
    const sessionsEl = $('benefitsBookingSessions');
    if (kicker) kicker.textContent = copy.kicker;
    if (title) title.textContent = copy.title;
    if (lead) lead.textContent = copy.lead;
    if (note) note.textContent = copy.note;
    if (status) { status.textContent = b.message || ''; status.hidden = !b.message; }
    if (error) { error.textContent = b.error || ''; error.hidden = !b.error; }
    if (sessionsEl) {
      sessionsEl.replaceChildren();
      sessionsEl.hidden = false;
      if (b.step === 'pay' && b.order) {
        const summary = el('div', 'benefits-booking-order');
        summary.append(
          el('span', 'benefits-booking-order-label', tr('bookingOrderNo')),
          el('strong', 'benefits-booking-order-value', b.order.orderNo || '—'),
          el('span', 'benefits-booking-order-label', tr('bookingAmount')),
          el('strong', 'benefits-booking-order-value', fmt(b.order.total))
        );
        sessionsEl.appendChild(summary);
      } else if (b.step === 'select') {
        chooseBookingSelection();
        if (!b.sessions.length) {
          sessionsEl.appendChild(el('p', 'benefits-booking-empty', b.busy ? tr('bookingLoading') : tr('bookingNoSessions')));
        } else {
          b.sessions.forEach((session) => {
            const reserved = b.type === 'lunch' && b.reservations.some((row) => row.sessionId === session.id);
            const full = b.type === 'party' && Number(session.remaining) <= 0;
            const unavailable = reserved || full;
            const label = el('label', `benefits-booking-session${unavailable ? ' is-disabled' : ''}${session.id === b.selectedId ? ' is-selected' : ''}`);
            const input = document.createElement('input');
            input.type = 'radio';
            input.name = 'benefitsBookingSession';
            input.value = session.id;
            input.checked = session.id === b.selectedId;
            input.disabled = unavailable || b.busy;
            input.addEventListener('change', () => {
              if (unavailable) return;
              b.selectedId = session.id;
              renderBooking();
            });
            const copyEl = el('span', 'benefits-booking-session-copy');
            copyEl.append(
              el('strong', 'benefits-booking-session-title', tx(session, 'label')),
              el('small', 'benefits-booking-session-desc', tx(session, 'schedule'))
            );
            let badgeText = '';
            if (b.type === 'party') {
              badgeText = full ? tr('bookingSessionFull')
                : tr('bookingRemaining', { remaining: Number(session.remaining) || 0, total: Number(session.capacity) || 5 });
            } else if (reserved) {
              badgeText = tr('bookingReserved');
            }
            const badge = el('span', `benefits-booking-session-state${unavailable ? ' is-muted' : ''}`, badgeText);
            label.append(input, copyEl, badge);
            sessionsEl.appendChild(label);
          });
        }
      } else {
        sessionsEl.hidden = true;
      }
    }
    if (submit) {
      let text = tr('bookingDone');
      let disabled = false;
      if (b.step === 'select') {
        text = b.busy ? tr('bookingLoading') : (b.type === 'party' ? tr('bookingSubmitParty') : tr('bookingSubmitLunch'));
        disabled = b.busy || !b.selectedId || !b.sessions.length;
      } else if (b.step === 'pay') {
        text = b.busy ? tr('bookingPaying') : tr('bookingPayNow', { amount: fmt(b.order ? b.order.total : 0) });
        disabled = b.busy || !b.order;
      } else {
        text = tr('bookingDone');
      }
      submit.disabled = disabled;
      submit.textContent = text;
    }
    const close = $('benefitsBookingClose');
    if (close) close.disabled = b.busy;
  }

  async function loadBookingSessions() {
    const b = state.booking;
    b.busy = true;
    b.error = '';
    b.message = '';
    b.order = null;
    b.step = 'select';
    b.sessions = [];
    b.reservations = [];
    b.selectedId = '';
    renderBooking();
    try {
      const eventsRes = await readJson(await fetch('/api/events', { cache: 'no-store' }));
      if (!eventsRes.response.ok || !eventsRes.payload || !eventsRes.payload.success) throw new Error(tr('bookingError'));
      const events = Array.isArray(eventsRes.payload.data) ? eventsRes.payload.data : [];
      if (b.type === 'party') {
        const event = events.find((row) => row.id === 'chefParty');
        b.sessions = event && Array.isArray(event.sessions) ? event.sessions.slice() : [];
      } else {
        const event = events.find((row) => row.id === 'miLunch');
        b.sessions = event && Array.isArray(event.sessions) ? event.sessions.slice() : [];
        const res = await memberFetch('/api/events/mi-lunch/reservation');
        b.reservations = res.response.ok && res.data && Array.isArray(res.data.reservations) ? res.data.reservations : [];
      }
      b.busy = false;
      chooseBookingSelection();
      renderBooking();
      const card = $('benefitsBookingCard');
      if (b.modalOpen && card) card.focus({ preventScroll: true });
    } catch (error) {
      b.busy = false;
      b.error = tr('bookingError');
      renderBooking();
    }
  }

  async function openBenefitsBooking(type) {
    const b = state.booking;
    if (!state.member || b.modalOpen) return;
    if (type === 'party' && !canBookParty()) return;
    if (type === 'lunch' && !canBookLunch()) return;
    const modal = $('benefitsBookingModal');
    if (!modal) return;
    window.clearTimeout(b.closeTimer);
    b.closeTimer = null;
    b.modalOpen = true;
    b.type = type;
    b.selectedId = '';
    b.order = null;
    b.step = 'select';
    b.busy = true;
    b.message = '';
    b.error = '';
    b.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    b.inerted = [...document.body.children]
      .filter((element) => element !== modal)
      .map((element) => ({ element, inert: Boolean(element.inert) }));
    b.inerted.forEach(({ element }) => { element.inert = true; });
    modal.hidden = false;
    document.body.classList.add('benefits-booking-open');
    window.requestAnimationFrame(() => modal.classList.add('is-open'));
    renderBooking();
    await loadBookingSessions();
  }

  function closeBenefitsBooking() {
    const b = state.booking;
    if (!b.modalOpen || b.busy) return;
    b.modalOpen = false;
    const modal = $('benefitsBookingModal');
    if (modal) modal.classList.remove('is-open');
    document.body.classList.remove('benefits-booking-open');
    b.inerted.forEach(({ element, inert }) => { element.inert = inert; });
    b.inerted = [];
    const target = b.lastFocus;
    b.lastFocus = null;
    window.clearTimeout(b.closeTimer);
    b.closeTimer = window.setTimeout(() => {
      if (!b.modalOpen && modal) modal.hidden = true;
    }, 240);
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
    }
  }

  function trapBookingFocus(event) {
    const card = $('benefitsBookingCard');
    if (!card) return;
    const list = [...card.querySelectorAll('button:not([disabled]):not([hidden]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((element) => element.getClientRects().length > 0);
    if (!list.length) { event.preventDefault(); card.focus(); return; }
    const first = list[0];
    const last = list[list.length - 1];
    if (event.shiftKey && (document.activeElement === first || !card.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !card.contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  }

  function bookingReasonMessage(info) {
    if (!info) return tr('bookingError');
    if (info.reason === 'limit_reached') return tr('bookingAlreadyThisMonth');
    if (info.reason === 'session_full') return tr('bookingFullParty');
    if (info.reason === 'session_unavailable') return tr('bookingSessionUnavailable');
    if (info.reason === 'inactive') return tr('bookingPartyUnavailable');
    return info.message || tr('bookingError');
  }

  async function submitPartyBooking(session) {
    const b = state.booking;
    try {
      const eligibility = await memberFetch(`/api/events/chef-party/eligibility?sessionId=${encodeURIComponent(session.id)}`);
      if (!eligibility.response.ok || !eligibility.payload || !eligibility.payload.success) {
        throw new Error(eligibility.message || tr('bookingError'));
      }
      const info = eligibility.data || {};
      if (!info.eligible) {
        if (info.reason === 'pending_order' && info.order) {
          b.order = info.order;
          b.step = 'pay';
          b.message = tr('bookingPendingOrder');
          b.busy = false;
          renderBooking();
          return;
        }
        b.busy = false;
        b.error = bookingReasonMessage(info);
        renderBooking();
        return;
      }
      const reserveRes = await memberFetch('/api/events/chef-party/member-reserve', {
        method: 'POST', body: { sessionId: session.id }
      });
      if (!reserveRes.response.ok || !reserveRes.data) throw new Error(reserveRes.message || tr('bookingError'));
      b.order = reserveRes.data.order || null;
      b.step = 'success';
      b.message = tr('bookingFreeSuccess');
      b.busy = false;
      const me = await memberFetch('/api/member/me');
      if (me.response.ok && me.data) state.member = me.data;
      renderAll();
      renderBooking();
    } catch (error) {
      b.busy = false;
      b.error = error.message || tr('bookingError');
      renderBooking();
    }
  }

  async function payBookingOrder() {
    const b = state.booking;
    if (!b.order || !b.order.id) return;
    b.busy = true;
    b.error = '';
    renderBooking();
    try {
      const res = await readJson(await fetch(`/api/orders/${encodeURIComponent(b.order.id)}/pay`, {
        method: 'POST', headers: { Accept: 'application/json' }
      }));
      if (!res.response.ok || !res.payload || !res.payload.success) throw new Error((res.payload && res.payload.message) || tr('bookingError'));
      b.order = res.payload.data || b.order;
      b.step = 'success';
      b.message = tr('bookingPaid');
      b.busy = false;
      const me = await memberFetch('/api/member/me');
      if (me.response.ok && me.data) state.member = me.data;
      renderAll();
      renderBooking();
    } catch (error) {
      b.busy = false;
      b.error = error.message || tr('bookingError');
      renderBooking();
    }
  }

  async function submitLunchBooking(session) {
    const b = state.booking;
    try {
      const res = await memberFetch('/api/events/mi-lunch/reservations', {
        method: 'POST', body: { sessionId: session.id }
      });
      if (!res.response.ok || !res.data) {
        b.busy = false;
        b.error = res.message || tr('bookingError');
        renderBooking();
        return;
      }
      if (res.data.reservation) {
        b.reservations = [
          ...b.reservations.filter((row) => row.sessionId !== res.data.reservation.sessionId),
          res.data.reservation
        ];
      }
      b.step = 'success';
      b.message = tr('bookingLunchSuccess');
      b.busy = false;
      renderBooking();
    } catch (error) {
      b.busy = false;
      b.error = error.message || tr('bookingError');
      renderBooking();
    }
  }

  async function handleBookingSubmit() {
    const b = state.booking;
    if (b.busy) return;
    if (b.step === 'success') { closeBenefitsBooking(); return; }
    if (b.step === 'pay') { await payBookingOrder(); return; }
    if (b.step !== 'select') return;
    const session = b.sessions.find((row) => row.id === b.selectedId);
    if (!session) {
      b.error = tr('bookingChooseSession');
      renderBooking();
      return;
    }
    b.busy = true;
    b.error = '';
    b.message = '';
    renderBooking();
    if (b.type === 'party') await submitPartyBooking(session);
    else await submitLunchBooking(session);
  }

  function bindBookingEvents() {
    const partyOpen = $('benefitsPartyOpen');
    const lunchOpen = $('benefitsLunchOpen');
    const submit = $('benefitsBookingSubmit');
    const modal = $('benefitsBookingModal');
    if (partyOpen) partyOpen.addEventListener('click', () => { openBenefitsBooking('party'); });
    if (lunchOpen) lunchOpen.addEventListener('click', () => { openBenefitsBooking('lunch'); });
    if (submit) submit.addEventListener('click', handleBookingSubmit);
    if (modal) {
      modal.addEventListener('click', (event) => {
        if (event.target.closest && event.target.closest('[data-benefits-booking-close]')) {
          event.preventDefault();
          closeBenefitsBooking();
        }
      });
    }
    document.addEventListener('keydown', (event) => {
      if (!state.booking.modalOpen) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeBenefitsBooking();
        return;
      }
      if (event.key === 'Tab') {
        event.stopImmediatePropagation();
        trapBookingFocus(event);
      }
    }, true);
  }

  function renderAll() {
    applyStaticText();
    renderMemberCard();
    renderTiers();
    renderBenefits();
    updateStats();
    renderMemberHub();
    if (state.booking.modalOpen) renderBooking();
  }

  async function loadData() {
    const configRes = await readJson(await fetch('/api/member/config', { cache: 'no-store' }));
    if (configRes.response.ok && configRes.payload && configRes.payload.success) state.config = configRes.payload.data;
    let member = null;
    let currentToken = token();
    if (currentToken) {
      try {
        const meRes = await readJson(await fetch('/api/member/me', {
          headers: { Authorization: `Bearer ${currentToken}`, Accept: 'application/json' }, cache: 'no-store'
        }));
        if (meRes.response.ok && meRes.payload && meRes.payload.success) member = meRes.payload.data;
        else if (meRes.response.status === 401) { try { localStorage.removeItem(TOKEN_KEY); } catch (error) { /* ignore */ } currentToken = ''; }
      } catch (error) { member = null; }
    }
    state.member = member;
    await loadNotifications();
    if (member) await ackPendingBenefits();
    renderAll();
  }

  async function login() {
    const form = $('benefitsLoginForm');
    if (!form) return;
    const phone = (form.querySelector('#benefitsPhoneInput')?.value || '').replace(/[\s-]+/g, '');
    const name = (form.querySelector('#benefitsNameInput')?.value || '').trim();
    const submit = $('benefitsLoginSubmit');
    const error = $('benefitsLoginError');
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      if (error) { error.textContent = tr('phoneInvalid'); error.hidden = false; }
      form.querySelector('#benefitsPhoneInput')?.focus();
      return;
    }
    if (submit) { submit.disabled = true; submit.textContent = tr('loggingIn'); }
    if (error) error.hidden = true;
    try {
      const { response, payload } = await readJson(await fetch('/api/member/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ phone, ...(name ? { name } : {}) })
      }));
      if (!response.ok || !payload || !payload.success) {
        throw new Error((payload && payload.message) || tr('loginError'));
      }
      try { localStorage.setItem(TOKEN_KEY, payload.data.token); } catch (error) { /* ignore */ }
      state.member = payload.data.member;
      state.privateLunch = null;
      await loadNotifications();
      await ackPendingBenefits();
      renderAll();
      showToast(tr('toastLogin', { name: state.member.name || '悠然会员' }));
    } catch (error) {
      if (error) { error.textContent = error.message || tr('loginError'); error.hidden = false; }
      if (submit) { submit.disabled = false; submit.textContent = tr('loginBtn'); }
    }
  }

  async function logoutMember() {
    const currentToken = token();
    if (currentToken) {
      try { await fetch('/api/member/logout', { method: 'POST', headers: { Authorization: `Bearer ${currentToken}` } }); } catch (error) { /* ignore */ }
    }
    try { localStorage.removeItem(TOKEN_KEY); } catch (error) { /* ignore */ }
    state.member = null;
    state.privateLunch = null;
    renderAll();
    showToast(tr('toastLogout'));
  }

  function bindLanguageToggle() {
    const button = $('benefitsLangToggle');
    if (!button) return;
    button.addEventListener('click', () => {
      lang = lang === 'zh' ? 'en' : 'zh';
      try { localStorage.setItem(LANG_KEY, lang); } catch (error) { /* ignore */ }
      renderAll();
    });
  }

  async function init() {
    bindLanguageToggle();
    bindBookingEvents();
    applyStaticText();
    try { await loadData(); } catch (error) { renderAll(); showToast(tr('loadError')); }
  }

  init();
})();
