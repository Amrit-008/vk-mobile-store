/* VK Mobile Store — app logic
 * Classic script (no ES modules) so it also runs from file:// — data comes from data.js (window.VK_DATA).
 */
(() => {
  'use strict';

  const {
    CURRENCIES, DEFAULT_STORE_SETTINGS, HERO_SLIDES, SERVICES, DEFAULT_PRODUCTS,
    CATEGORIES, VALUE_PROPS, FAQS,
  } = window.VK_DATA;

  const FACTORY = window.VK_FACTORY;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const MOBILE_NAV_QUERY = '(max-width: 1180px)';
  const isMobileNav = () => window.matchMedia(MOBILE_NAV_QUERY).matches;
  const smooth = () => (reduceMotion.matches ? 'auto' : 'smooth');

  /* ---------- Safe helpers ---------- */
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  function safeImageSrc(src) {
    const s = String(src || '').trim();
    return /^(https?:\/\/|data:image\/(png|jpe?g|webp|gif|avif);base64,)/i.test(s) ? s : '';
  }

  /* localStorage can throw (private mode, quota, corrupted JSON) — never let that blank the page. */
  const store = {
    getJSON(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch { return fallback; }
    },
    getRaw(key, fallback) {
      try { const v = localStorage.getItem(key); return v === null ? fallback : v; } catch { return fallback; }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
        return true;
      } catch { return false; }
    },
    del(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } },
  };

  /* ---------- State ---------- */
   // written ONLY by the owner admin panel (see notes in README/chat)

  ['vk_catalog_v2', 'vk_products', 'vk_slides', 'vk_settings'].forEach((k) => store.del(k)); // old browser-only copies

  const state = {
    slides: clone(HERO_SLIDES),
    sort: '',
    usedType: 'all',
    usedBrand: '',
    heroIdx: 0,
    filterCat: 'all',
    currency: 'INR',
    products: clone(DEFAULT_PRODUCTS),
    settings: { ...DEFAULT_STORE_SETTINGS },
    cart: [],
    wishlist: [],
    compare: [],
    rates: null,        // live exchange rates (INR -> X), filled by loadRates()
    ratesUpdated: 0,
    theme: document.documentElement.getAttribute('data-theme') || 'light',
    adminUnlocked: false,
  };

  const findProduct = (id) => state.products.find((p) => p.id === id);

  /* Stock: a number = units in hand; no number = not tracked (treated as available, no limit). */
  const stockOf = (p) => (p && p.stock !== undefined && p.stock !== null && p.stock !== '' && Number.isFinite(Number(p.stock)) ? Math.max(0, Math.floor(Number(p.stock))) : null);
  const maxQty = (p) => { const s = stockOf(p); return s === null ? 10 : Math.min(10, s); };
  const outOfStock = (p) => stockOf(p) === 0;
  function stockLabel(p) {
    const s = stockOf(p);
    if (s === null) return '';
    if (s === 0) return '<div class="product-stock out">Out of stock</div>';
    if (s <= 3) return `<div class="product-stock low">Only ${s} left</div>`;
    return '<div class="product-stock in">In stock</div>';
  }
  /* Phone cases, chargers etc. have no storage size. */
  const storageOf = (p) => (p.category === 'accessories' ? '' : (p.storage || ''));
  const batteryOf = (p) => (p.category === 'accessories' ? '' : (p.battery || ''));
  /* 0% EMI only makes sense on bigger purchases. */
  const EMI_MIN = 10000;
  const hasEmi = (p) => p.price >= EMI_MIN;

  // Drop cart / wishlist entries that point at products that no longer exist.
  state.cart = (store.getJSON('vk_cart', []) || [])
    .filter((c) => c && findProduct(c.id) && Number(c.qty) >= 1)
    .map((c) => ({ id: c.id, qty: Math.min(maxQty(findProduct(c.id)), Math.floor(Number(c.qty))) }))
    .filter((c) => c.qty >= 1);
  state.wishlist = (store.getJSON('vk_wish', []) || []).filter((id) => findProduct(id));

  const saveCart = () => store.set('vk_cart', state.cart);
  const saveWish = () => { store.set('vk_wish', state.wishlist); pushWishlist(); };
  store.del('vk_trade_credit'); // trade-in credit feature was removed

  /* Admin saves go to the server, which checks the login token. The token lives in memory only. */
  let adminToken = '';
  async function api(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}) },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Server not available.');
    return data;
  }
  let saveQueue = Promise.resolve();
  function push(key, value) {
    const copy = clone(value);
    saveQueue = saveQueue.then(() => api('/api/data', { key, value: copy }))
      .catch((err) => window.alert(`NOT SAVED: ${err.message} Reload the page and try again.`));
    return true;
  }
  const saveSettings = () => push('settings', state.settings);
  const saveCatalog = () => push('products', state.products);
  async function uploadImage(file) {
    const image = await fileToCompressedDataURL(file);
    return (await api('/api/upload', { image })).url;
  }

  // Rates are never hard-coded: they come from loadRates(). Until they arrive (or if they can't be
  // fetched and nothing is cached) everything is shown in INR, the store's own currency.
  function activeCurrency() {
    if (state.currency !== 'INR' && state.rates && state.rates[state.currency]) return state.currency;
    return 'INR';
  }
  function formatPrice(inrAmount) {
    const code = activeCurrency();
    const cur = CURRENCIES[code];
    const rate = code === 'INR' ? 1 : state.rates[code];
    const converted = Math.round(inrAmount * rate);
    return `${cur.symbol}${converted.toLocaleString(code === 'INR' ? 'en-IN' : 'en-US')}`;
  }
  const formatInr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;

  /* ---------- Toast ---------- */
  function showToast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => { t.hidden = true; }, 2800);
  }

  /* ---------- 1. Theme & currency ---------- */
  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    store.set('vk_theme', theme);
    $('#themeIcon').textContent = theme === 'dark' ? '☀️' : '🌙';
    $('#themeToggleBtn').setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#090d16' : '#ffffff');
  }
  applyTheme(state.theme);
  $('#themeToggleBtn').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));

  const currencySelect = $('#currencySelect');
  const RATES_KEY = 'vk_rates';
  const RATES_MAX_AGE = 12 * 60 * 60 * 1000; // refresh at most twice a day
  const RATES_URL = 'https://open.er-api.com/v6/latest/INR';

  function syncCurrencyUI() {
    const ready = Boolean(state.rates);
    $$('option', currencySelect).forEach((o) => { o.disabled = o.value !== 'INR' && !(ready && state.rates[o.value]); });
    currencySelect.value = activeCurrency();
    currencySelect.title = ready
      ? `Live rates, updated ${new Date(state.ratesUpdated).toLocaleString()}`
      : 'Live exchange rates unavailable — prices shown in INR';
  }

  function applyRates(rates, updated) {
    const clean = {};
    Object.keys(CURRENCIES).forEach((code) => {
      const r = Number(rates?.[code]);
      if (code !== 'INR' && Number.isFinite(r) && r > 0) clean[code] = r;
    });
    if (!Object.keys(clean).length) return false;
    state.rates = clean;
    state.ratesUpdated = updated;
    return true;
  }

  async function loadRates() {
    const cached = store.getJSON(RATES_KEY, null);
    if (cached && applyRates(cached.rates, cached.updated)) {
      const wantedNow = store.getRaw('vk_currency', 'INR');
      if (state.rates[wantedNow]) state.currency = wantedNow;
      syncCurrencyUI();
      renderAllPrices();
      if (Date.now() - cached.updated < RATES_MAX_AGE) return;
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(RATES_URL, { signal: ctrl.signal });
      clearTimeout(timer);
      const data = await res.json();
      if (data.result === 'success' && applyRates(data.rates, Date.now())) {
        store.set(RATES_KEY, { rates: state.rates, updated: state.ratesUpdated });
      }
    } catch { /* offline / blocked — keep cached rates if any, otherwise INR only */ }
    syncCurrencyUI();
    const wanted = store.getRaw('vk_currency', 'INR');
    if (state.rates && state.rates[wanted]) state.currency = wanted;
    syncCurrencyUI();
    renderAllPrices();
  }

  state.currency = store.getRaw('vk_currency', 'INR');
  if (!CURRENCIES[state.currency]) state.currency = 'INR';
  syncCurrencyUI();
  currencySelect.addEventListener('change', (e) => {
    state.currency = e.target.value;
    store.set('vk_currency', state.currency);
    renderAllPrices();
    showToast(`Currency switched to ${CURRENCIES[activeCurrency()].label}`);
  });

  function applyStoreSettings() {
    const s = state.settings;
    $$('.brand-text').forEach((el) => { el.textContent = s.name; });
    $('#footerGstin').textContent = s.gstin ? `GSTIN: ${s.gstin}` : '';
    const wa = `https://wa.me/${encodeURIComponent(s.whatsapp)}`;
    ['#whatsappFab', '#storeWhatsappLink', '#footerWhatsapp'].forEach((sel) => { const el = $(sel); if (el) el.href = wa; });
    const maps = $('#mapsLink');
    if (maps) maps.href = safeImageSrc(s.mapsUrl) || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address)}`;
    const frame = $('.location-map iframe');
    if (frame) frame.src = `https://maps.google.com/maps?q=${encodeURIComponent((s.mapPin || '').trim() || s.address)}&z=18&output=embed`;
    const rows = [['Address', s.address], ['Hours', s.hours], ['Phone / WhatsApp', s.phone]];
    $('#storeLocationDetails')?.replaceChildren(...rows.map(([k, v]) => {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = `${k}: `;
      li.append(strong, document.createTextNode(v));
      return li;
    }));
  }

  /* ---------- 2. Scroll progress (rAF-throttled, element cached) ---------- */
  const progressEl = $('#scrollProgress');
  let scrollTicking = false;
  function updateProgress() {
    const doc = document.documentElement;
    const max = doc.scrollHeight - window.innerHeight;
    const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    progressEl.style.transform = `scaleX(${ratio})`;
    scrollTicking = false;
  }
  window.addEventListener('scroll', () => {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(updateProgress);
  }, { passive: true });

  /* ---------- 3. Reveal-on-scroll (falls back to "visible" if unsupported) ---------- */
  const revealObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          revealObserver.unobserve(entry.target);
        }
      }
    }, { threshold: 0.05, rootMargin: '0px 0px -4% 0px' })
    : null;

  function observeReveals() {
    $$('.reveal:not(.visible)').forEach((el) => {
      if (revealObserver) revealObserver.observe(el); else el.classList.add('visible');
    });
  }

  /* ---------- 4. Hero carousel ---------- */
  function renderHero() {
    if (!$('#heroTrack')) return;
    $('.hero-carousel-wrap').hidden = !state.slides.length;
    state.heroIdx = Math.min(state.heroIdx, Math.max(0, state.slides.length - 1));
    $('#heroTrack').innerHTML = state.slides.map((s) => `
      <div class="hero-slide">
        <div>
          <span class="hero-slide-badge">${esc([s.badge, s.tag].filter(Boolean).join(' · '))}</span>
          <h2>${esc(s.title)}</h2>
          <p>${esc(s.tagline)}</p>
          <div class="hero-specs">${(s.specs || []).map((sp) => `<span>${esc(sp)}</span>`).join('')}</div>
          <div class="hero-actions">
            <button type="button" class="btn-primary" data-hero-order="${esc(s.title)}">Order now →</button>
            ${s.priceInr ? `<span class="hero-price-tag">From ${formatPrice(s.priceInr)}</span>` : ''}
          </div>
        </div>
        <div class="hero-visual" aria-hidden="true">${safeImageSrc(s.photo) ? `<img src="${esc(s.photo)}" alt="" />` : esc(s.image || '📱')}</div>
      </div>
    `).join('');

    $('#heroDots').innerHTML = state.slides.map((_, i) =>
      `<button type="button" class="hero-dot" data-dot="${i}" aria-label="Go to slide ${i + 1}"></button>`
    ).join('');
    syncHero();
  }

  // Off-screen slides are made inert so Tab can't focus them (focusing a hidden slide scrolls the
  // overflow:hidden carousel sideways and misaligns everything).
  function syncHero() {
    const slides = $$('.hero-slide');
    slides.forEach((slide, i) => {
      const active = i === state.heroIdx;
      slide.inert = !active;
      slide.setAttribute('aria-hidden', active ? 'false' : 'true');
    });
    $$('.hero-dot').forEach((d, i) => {
      d.classList.toggle('active', i === state.heroIdx);
      if (i === state.heroIdx) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
    });
    $('#heroTrack').style.transform = `translate3d(-${state.heroIdx * 100}%, 0, 0)`;
  }

  function goHero(idx, { userInitiated = false } = {}) {
    state.heroIdx = (idx + state.slides.length) % (state.slides.length || 1);
    syncHero();
    if (userInitiated) restartHeroTimer();
  }

  let heroTimer = null;
  function stopHeroTimer() { clearInterval(heroTimer); heroTimer = null; }
  function startHeroTimer() {
    stopHeroTimer();
    if (!$('#heroTrack')) return;
    if (reduceMotion.matches || document.hidden) return;
    heroTimer = setInterval(() => goHero(state.heroIdx + 1), Math.max(2, Number(state.settings.heroSeconds) || 5) * 1000);
  }
  function restartHeroTimer() { if (heroTimer) startHeroTimer(); }

  $('#heroPrev')?.addEventListener('click', () => goHero(state.heroIdx - 1, { userInitiated: true }));
  $('#heroNext')?.addEventListener('click', () => goHero(state.heroIdx + 1, { userInitiated: true }));
  $('#heroDots')?.addEventListener('click', (e) => {
    const dot = e.target.closest('[data-dot]');
    if (dot) goHero(Number(dot.dataset.dot), { userInitiated: true });
  });

  const heroWrap = $('.hero-carousel-wrap');
  heroWrap?.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') stopHeroTimer(); });
  heroWrap?.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') startHeroTimer(); });
  heroWrap?.addEventListener('focusin', stopHeroTimer);
  heroWrap?.addEventListener('focusout', startHeroTimer);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopHeroTimer(); else startHeroTimer(); });

  // Swipe support on touch devices
  let touchStartX = null;
  heroWrap?.addEventListener('touchstart', (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
  heroWrap?.addEventListener('touchend', (e) => {
    if (touchStartX === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    touchStartX = null;
    if (Math.abs(dx) > 50) goHero(state.heroIdx + (dx < 0 ? 1 : -1), { userInitiated: true });
  }, { passive: true });

  $('#heroTrack')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hero-order]');
    if (!btn) return;
    const title = btn.dataset.heroOrder.toLowerCase();
    const match = state.products.find((p) => p.name.toLowerCase() === title);
    if (match) addToCart(match.id);
    else {
      showToast('Not in stock online right now — browse the catalog or WhatsApp us.');
      location.href = 'buy.html';
    }
  });

  /* ---------- 5. Static grids ---------- */
  function renderCategories() {
    if (!$('#categoriesGrid')) return;
    $('#categoriesGrid').innerHTML = CATEGORIES.map((c) => {
      const n = state.products.filter((p) => p.category === c.id).length;
      const count = `${n} ${n === 1 ? 'item' : 'items'}${c.note ? ` · ${c.note}` : ''}`;
      return `
        <button type="button" class="cat-card" data-jump-cat="${esc(c.id)}">
          <span class="cat-icon" aria-hidden="true">${c.icon}</span>
          <span class="cat-label">${esc(c.label)}</span>
          <span class="cat-count">${esc(count)}</span>
        </button>`;
    }).join('');
  }

  const fill = (sel, html) => { const el = $(sel); if (el) el.innerHTML = html; };

  function renderGrids() {
    fill('#servicesGrid', SERVICES.map((s) => `
      <a href="${esc(s.target)}" class="service-card reveal">
        <span class="service-icon" aria-hidden="true">${s.icon}</span>
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.desc)}</p>
      </a>
    `).join(''));

    fill('#valueGrid', VALUE_PROPS.map((v) => `
      <div class="value-card reveal">
        <span class="service-icon" aria-hidden="true">${v.icon}</span>
        <h3>${esc(v.title)}</h3>
        <p>${esc(v.desc)}</p>
      </div>
    `).join(''));

    renderCategories();

    fill('#faqList', FAQS.map((f, i) => `
      <div class="faq-item ${i === 0 ? 'open' : ''}">
        <button type="button" class="faq-q" aria-expanded="${i === 0}">${esc(f.q)}<span class="faq-plus" aria-hidden="true">+</span></button>
        <div class="faq-a">${esc(f.a)}</div>
      </div>
    `).join(''));
  }

  /* ---------- 6. Product cards & carousels ---------- */
  const emojiFor = (p) => (p.category.includes('laptop') || p.category === 'macbooks' ? '💻'
    : p.category === 'accessories' ? '🎧' : '📱');

  function productThumbContent(p) {
    const src = safeImageSrc(p.image);
    return src
      ? `<img src="${esc(src)}" alt="${esc(p.name)}" loading="lazy" decoding="async" draggable="false" data-fallback="${emojiFor(p)}" />`
      : emojiFor(p);
  }

  function productCardHTML(p) {
    const wished = state.wishlist.includes(p.id);
    const compared = state.compare.includes(p.id);
    const inst = Math.round(p.price / 3);
    return `
      <article class="product-card" data-id="${esc(p.id)}">
        <div>
          <div class="product-top">
            <span class="product-badge">${esc(p.badge)}</span>
            <button type="button" class="wish-btn ${wished ? 'active' : ''}" data-wish="${esc(p.id)}"
              aria-pressed="${wished}" aria-label="Save ${esc(p.name)} to wishlist" title="Save to wishlist">${wished ? '❤️' : '🤍'}</button>
          </div>
          <div class="product-thumb" role="button" tabindex="0" aria-label="Quick view ${esc(p.name)}" data-quick="${esc(p.id)}">${productThumbContent(p)}</div>
          <h3 class="product-title" role="button" tabindex="0" data-quick="${esc(p.id)}">${esc(p.name)}</h3>
          <div class="product-meta">${[p.condition, storageOf(p)].filter(Boolean).map(esc).join(' · ')}</div>
          ${stockLabel(p)}
        </div>
        <div>
          <div class="product-price">${formatPrice(p.price)}</div>
          ${hasEmi(p) ? `<div class="product-inst">or 3 × ${formatPrice(inst)}/mo (0% EMI)</div>` : '<div class="product-inst" aria-hidden="true">&nbsp;</div>'}
          <div class="product-actions">
            <button type="button" class="btn-primary" data-add="${esc(p.id)}"${outOfStock(p) ? ' disabled' : ''}>${outOfStock(p) ? 'Out of stock' : 'Add to Cart'}</button>
            <button type="button" class="compare-toggle ${compared ? 'active' : ''}" data-compare="${esc(p.id)}"
              aria-pressed="${compared}" aria-label="Compare ${esc(p.name)}" title="Compare">⇄</button>
          </div>
        </div>
      </article>`;
  }

  /* Used section: anything whose condition says used / refurbished / pre-owned */
  const isUsed = (p) => p.category === 'used-iphones' || /^\s*(refurbished|used|pre-?owned|second[- ]?hand)\b/i.test(p.condition || '');
  function usedTypeOf(p) {
    if (p.category === 'ipads' || /\b(ipad|tab|tablet|pad)\b/i.test(p.name)) return 'tablet';
    if (p.category === 'laptops' || p.category === 'macbooks') return 'laptop';
    if (p.category === 'used-iphones' || p.category === 'new-iphones') return 'iphone';
    return p.category === 'android' ? 'android' : 'other';
  }
  const usedOfType = () => state.products.filter((p) => isUsed(p) && (state.usedType === 'all' || usedTypeOf(p) === state.usedType));
  const usedList = () => usedOfType().filter((p) => !state.usedBrand || p.brand === state.usedBrand);

  function syncUsedFilters() {
    const box = $('#usedFilters');
    if (!box) return;
    box.hidden = state.filterCat !== 'used';
    $$('#usedTypes [data-type]').forEach((b) => {
      const on = b.dataset.type === state.usedType;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const brands = [...new Set(usedOfType().map((p) => p.brand))].sort();
    $('#usedBrand').replaceChildren(new Option('All brands', ''), ...brands.map((x) => new Option(x, x)));
    $('#usedBrand').value = state.usedBrand;
  }

  function renderCarousels() {
    const inSection = (sec) => state.products.filter((p) => (p.sections || []).includes(sec));
    const groups = { phones: ['new-iphones', 'used-iphones', 'android'], 'laptop-all': ['laptops', 'macbooks'] };
    const wanted = groups[state.filterCat] || [state.filterCat];
    const newArrivals = state.filterCat === 'used'
      ? usedList()
      : state.products.filter((p) => state.filterCat === 'all' || wanted.includes(p.category));
    syncUsedFilters();
    if (state.sort) newArrivals.sort((x, y) => (state.sort === 'low' ? x.price - y.price : y.price - x.price));
    fill('#newArrivalsTrack', newArrivals.map(productCardHTML).join('')
      || '<p class="empty-note">No products in this category yet — check back soon or WhatsApp us.</p>');
    fill('#mostSellingTrack', inSection('most-selling').map(productCardHTML).join(''));
    fill('#usedIphonesTrack', inSection('used-iphones').map(productCardHTML).join(''));
    fill('#laptopsTrack', inSection('laptops').map(productCardHTML).join(''));
  }

  // Wishlist / compare toggles update buttons in place — no full re-render, so no image flicker,
  // no lost hover state and no carousel scroll jump.
  function syncCardStates() {
    $$('.wish-btn').forEach((b) => {
      const on = state.wishlist.includes(b.dataset.wish);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? '❤️' : '🤍';
    });
    $$('.compare-toggle').forEach((b) => {
      const on = state.compare.includes(b.dataset.compare);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  // Broken image URL → fall back to the emoji instead of a broken-image icon.
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.fallback === undefined) return;
    if (img.classList.contains('quick-view-img')) img.remove();
    else img.replaceWith(document.createTextNode(img.dataset.fallback));
  }, true);

  /* Carousel arrows: scroll by whole cards, so scroll-snap doesn't fight the animation */
  function carouselStep(viewport) {
    const track = viewport.firstElementChild;
    const card = viewport.querySelector('.product-card');
    const gap = track ? parseFloat(getComputedStyle(track).columnGap) || 18 : 18;
    const cardW = (card ? card.offsetWidth : 265) + gap;
    return Math.max(1, Math.floor(viewport.clientWidth / cardW)) * cardW;
  }

  /* Mouse drag-to-scroll (touch already scrolls natively) */
  function enableDragScroll(viewport) {
    let down = false; let moved = false; let startX = 0; let startLeft = 0;
    viewport.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      down = true; moved = false; startX = e.pageX; startLeft = viewport.scrollLeft;
    });
    window.addEventListener('mousemove', (e) => {
      if (!down) return;
      const dx = e.pageX - startX;
      if (!moved && Math.abs(dx) > 6) { moved = true; viewport.classList.add('dragging'); }
      if (moved) { viewport.scrollLeft = startLeft - dx; e.preventDefault(); }
    });
    window.addEventListener('mouseup', () => {
      if (!down) return;
      down = false;
      if (moved) {
        viewport.classList.remove('dragging');
        viewport._justDragged = true;
        setTimeout(() => { viewport._justDragged = false; }, 0);
      }
    });
    // Swallow the click that ends a drag so cards don't open by accident.
    viewport.addEventListener('click', (e) => {
      if (viewport._justDragged) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    viewport.addEventListener('dragstart', (e) => e.preventDefault());
  }
  $$('.carousel-viewport').forEach((vp) => {
    vp.setAttribute('tabindex', '0');
    vp.setAttribute('role', 'region');
    vp.setAttribute('aria-label', 'Product list — scroll sideways');
    enableDragScroll(vp);
  });

  /* Category filter */
  function setCategory(cat) {
    const usedPhones = cat === 'used-iphones';
    if (usedPhones) cat = 'used';
    const pill = $(`.filter-pill[data-cat="${CSS.escape(cat)}"]`);
    if (!pill) return false;
    state.usedType = usedPhones ? 'iphone' : 'all';
    state.usedBrand = '';
    state.filterCat = cat;
    $$('#catalogFilterPills .filter-pill').forEach((p) => {
      const on = p === pill;
      p.classList.toggle('active', on);
      p.setAttribute('aria-pressed', String(on));
    });
    renderCarousels();
    const vp = $('#newArrivalsTrack')?.parentElement;
    if (vp) vp.scrollLeft = 0;
    return true;
  }
  $('#catalogFilterPills')?.addEventListener('click', (e) => {
    const pill = e.target.closest('.filter-pill');
    if (pill) setCategory(pill.dataset.cat);
  });

  /* ---------- 7. Cart / wishlist / compare / quick view ---------- */
  function addToCart(id) {
    const prod = findProduct(id);
    if (!prod) return;
    if (outOfStock(prod)) { showToast(`${prod.name} is out of stock.`); return; }
    const existing = state.cart.find((c) => c.id === id);
    if (existing) {
      if (existing.qty >= maxQty(prod) && maxQty(prod) < 10) { showToast(`Only ${maxQty(prod)} in stock.`); return; }
      if (existing.qty >= 10) { showToast('Max 10 units per device — WhatsApp us for bulk orders.'); return; }
      existing.qty += 1;
    } else state.cart.push({ id, qty: 1 });
    saveCart();
    renderCart();
    showToast(`Added ${prod.name} to cart`);
  }

  function cartSubtotal() {
    return state.cart.reduce((sum, item) => {
      const p = findProduct(item.id);
      return sum + (p ? p.price * item.qty : 0);
    }, 0);
  }

  function renderCart() {
    const count = state.cart.reduce((sum, item) => sum + item.qty, 0);
    $('#cartCount').textContent = count;
    $('#cartCount').hidden = count === 0;
    $('#openCartBtn').setAttribute('aria-label', `Shopping cart, ${count} item${count === 1 ? '' : 's'}`);

    $('#cartItems').innerHTML = state.cart.length
      ? state.cart.map((item) => {
        const p = findProduct(item.id);
        if (!p) return '';
        return `
          <div class="cart-item">
            <div>
              <strong>${esc(p.name)}</strong>
              <div class="cart-item-sub">${formatPrice(p.price)} × ${item.qty} = ${formatPrice(p.price * item.qty)}</div>
            </div>
            <div class="cart-item-actions">
              <button type="button" class="ctrl-btn" data-qty="-1" data-cid="${esc(p.id)}" aria-label="Decrease quantity of ${esc(p.name)}">−</button>
              <span class="cart-qty" aria-live="polite">${item.qty}</span>
              <button type="button" class="ctrl-btn" data-qty="1" data-cid="${esc(p.id)}" aria-label="Increase quantity of ${esc(p.name)}">+</button>
              <button type="button" class="ctrl-btn danger" data-remove="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button>
            </div>
          </div>`;
      }).join('')
      : '<p class="empty-note">Your cart is empty. Add a device to get started!</p>';

    const total = cartSubtotal();
    $('#cartTotal').textContent = formatPrice(total);
    $('#cartInstalment').textContent = `Or 3 × ${formatPrice(Math.round(total / 3))}/mo (0% No-Cost EMI)`;
    $('#checkoutBtn').disabled = state.cart.length === 0;
  }

  function updateCompareBar() {
    const n = state.compare.length;
    $('#compareBar').hidden = n === 0;
    $('#compareBarText').textContent = n < 2
      ? `${n} device selected — pick at least 2 to compare`
      : `${n} devices selected to compare`;
  }

  function openQuickView(id) {
    const p = findProduct(id);
    if (!p) return;
    closeModal('searchModal', { restoreFocus: false });
    const src = safeImageSrc(p.image);
    const imgHtml = src
      ? `<img class="quick-view-img" src="${esc(src)}" alt="${esc(p.name)}" data-fallback="${emojiFor(p)}" />`
      : `<div class="quick-view-emoji" aria-hidden="true">${emojiFor(p)}</div>`;
    $('#quickViewBody').innerHTML = `
      ${imgHtml}
      <span class="pill-tag">${esc(p.brand)} · ${esc(p.badge)}</span>
      <h2 class="qv-title" id="quickViewTitle">${esc(p.name)}</h2>
      <p class="qv-meta">${[p.condition, storageOf(p), p.color, batteryOf(p) && `Battery: ${batteryOf(p)}`].filter(Boolean).map(esc).join(' · ')}</p>
      ${stockLabel(p)}
      <div class="qv-price">${formatPrice(p.price)}</div>
      ${hasEmi(p) ? `<p class="qv-emi">Pay 3 × ${formatPrice(Math.round(p.price / 3))}/mo (0% No-Cost EMI)</p>` : ''}
      <button type="button" class="btn-primary full" data-add="${esc(p.id)}"${outOfStock(p) ? ' disabled' : ''}>${outOfStock(p) ? 'Out of stock' : 'Add to Cart →'}</button>
    `;
    openModal('quickViewModal');
  }

  function renderAccount() {
    const wished = state.products.filter((p) => state.wishlist.includes(p.id));
    $('#accountBody').innerHTML = wished.length
      ? wished.map((p) => `
        <div class="cart-item">
          <div><strong>${esc(p.name)}</strong><div class="cart-item-sub">${formatPrice(p.price)}</div></div>
          <div class="cart-item-actions">
            <button type="button" class="ctrl-btn" data-add="${esc(p.id)}">Add</button>
            <button type="button" class="ctrl-btn danger" data-wish="${esc(p.id)}" aria-label="Remove ${esc(p.name)} from wishlist">✕</button>
          </div>
        </div>`).join('')
      : '<p class="empty-note">No saved devices yet. Tap 🤍 on any product to save it here!</p>';
  }

  function renderCompare() {
    const items = state.compare.map(findProduct).filter(Boolean);
    const row = (label, fn) => `<tr><td>${label}</td>${items.map((p) => `<td>${fn(p)}</td>`).join('')}</tr>`;
    $('#compareBody').innerHTML = `
      <table class="compare-table">
        <thead><tr><th scope="col">Spec</th>${items.map((p) => `<th scope="col">${esc(p.name)}</th>`).join('')}</tr></thead>
        <tbody>
          ${row('Price', (p) => `<strong>${formatPrice(p.price)}</strong>`)}
          ${row('Condition', (p) => esc(p.condition))}
          ${row('Storage', (p) => esc(storageOf(p) || '—'))}
          ${row('Colour', (p) => esc(p.color))}
          ${row('Battery', (p) => esc(batteryOf(p) || '—'))}
          ${row('3-Mo EMI', (p) => (hasEmi(p) ? `${formatPrice(Math.round(p.price / 3))}/mo` : '—'))}
        </tbody>
      </table>`;
  }

  /* One delegated click handler for all data-* actions */
  document.addEventListener('click', (e) => {
    const t = e.target;

    const addBtn = t.closest('[data-add]');
    if (addBtn) { addToCart(addBtn.dataset.add); return; }

    const wishBtn = t.closest('[data-wish]');
    if (wishBtn) {
      const id = wishBtn.dataset.wish;
      const idx = state.wishlist.indexOf(id);
      if (idx >= 0) state.wishlist.splice(idx, 1); else state.wishlist.push(id);
      saveWish();
      syncCardStates();
      if (!$('#accountModal').hidden) renderAccount();
      showToast(idx >= 0 ? 'Removed from wishlist' : 'Saved to wishlist');
      return;
    }

    const cmpBtn = t.closest('[data-compare]');
    if (cmpBtn) {
      const id = cmpBtn.dataset.compare;
      const idx = state.compare.indexOf(id);
      if (idx >= 0) state.compare.splice(idx, 1);
      else if (state.compare.length < 3) state.compare.push(id);
      else showToast('You can compare up to 3 devices at once');
      syncCardStates();
      updateCompareBar();
      return;
    }

    const quickEl = t.closest('[data-quick]');
    if (quickEl) { openQuickView(quickEl.dataset.quick); return; }

    const qtyBtn = t.closest('[data-qty]');
    if (qtyBtn) {
      const item = state.cart.find((c) => c.id === qtyBtn.dataset.cid);
      if (item) {
        const cap = maxQty(findProduct(item.id));
        if (Number(qtyBtn.dataset.qty) > 0 && item.qty >= cap && cap < 10) showToast(`Only ${cap} in stock.`);
        item.qty = Math.min(cap, item.qty + Number(qtyBtn.dataset.qty));
        if (item.qty <= 0) state.cart = state.cart.filter((c) => c !== item);
        saveCart();
        renderCart();
      }
      return;
    }

    const removeBtn = t.closest('[data-remove]');
    if (removeBtn) {
      state.cart = state.cart.filter((c) => c.id !== removeBtn.dataset.remove);
      saveCart();
      renderCart();
      return;
    }

    // Category cards open the Buy page already filtered
    const jump = t.closest('[data-jump-cat]');
    if (jump) { location.href = `buy.html?cat=${encodeURIComponent(jump.dataset.jumpCat)}#new-arrivals`; return; }

    const faqBtn = t.closest('.faq-q');
    if (faqBtn) {
      const open = faqBtn.parentElement.classList.toggle('open');
      faqBtn.setAttribute('aria-expanded', String(open));
      return;
    }

    // Close buttons for modals / drawers
    const closeId = t.closest('[data-close]')?.dataset.close;
    if (closeId) closeModal(closeId);
  });

  // Keyboard activation for role="button" elements (product thumbnails, titles, search rows)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest?.('[data-quick][role="button"]');
    if (el) { e.preventDefault(); openQuickView(el.dataset.quick); }
  });

  // Carousel arrow buttons
  document.addEventListener('click', (e) => {
    const ctrl = e.target.closest('.ctrl-btn[data-target]');
    if (!ctrl) return;
    const viewport = document.getElementById(ctrl.dataset.target)?.parentElement;
    if (viewport) viewport.scrollBy({ left: Number(ctrl.dataset.dir) * carouselStep(viewport), behavior: smooth() });
  });

  function renderAllPrices() {
    renderHero();
    renderCarousels();
    renderCart();
    if (!$('#accountModal').hidden) renderAccount();
    if (!$('#compareModal').hidden) renderCompare();
    if (!$('#searchModal').hidden) renderSearch($('#searchInput').value);
    if (!$('#adminModal').hidden && state.adminUnlocked) renderAdminProducts();
  }

  // Everything that changes after the catalog changes (admin add / remove / reset)
  function refreshCatalog() {
    state.cart = state.cart.filter((c) => findProduct(c.id));
    state.wishlist = state.wishlist.filter((id) => findProduct(id));
    state.compare = state.compare.filter((id) => findProduct(id));
    saveCart(); saveWish();
    renderCarousels();
    renderCategories();
    renderCart();
    updateCompareBar();
  }

  /* ---------- 9. Modals (focus trap, Esc, scroll lock) ---------- */
  const OVERLAY_IDS = ['searchModal', 'quickViewModal', 'compareModal', 'accountModal', 'cartDrawer', 'adminModal'];
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])';
  const visibleOverlays = () => OVERLAY_IDS.map((id) => document.getElementById(id)).filter((el) => el && !el.hidden);

  function openModal(id, focusSelector) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.hidden) el._opener = document.activeElement;
    el.hidden = false;
    document.documentElement.classList.add('modal-open');
    const target = (focusSelector && $(focusSelector, el))
      || $('.close-btn', el) || $(FOCUSABLE, el);
    if (target) requestAnimationFrame(() => target.focus({ preventScroll: true }));
  }

  function closeModal(id, { restoreFocus = true } = {}) {
    const el = document.getElementById(id);
    if (!el || el.hidden) return;
    el.hidden = true;
    if (id === 'adminModal') {
      state.adminUnlocked = false;
      adminToken = '';
      if (location.hash === '#vk-admin') history.replaceState(null, '', location.pathname + location.search);
    }
    if (!visibleOverlays().length) document.documentElement.classList.remove('modal-open');
    if (restoreFocus && el._opener && document.contains(el._opener)) el._opener.focus({ preventScroll: true });
    el._opener = null;
  }

  // Backdrop click closes — but only if the press AND release were both on the backdrop
  // (selecting text inside a field and releasing outside shouldn't close the dialog).
  let pressTarget = null;
  document.addEventListener('mousedown', (e) => { pressTarget = e.target; });
  document.addEventListener('click', (e) => {
    const t = e.target;
    if ((t.classList.contains('modal-backdrop') || t.classList.contains('drawer-backdrop')) && pressTarget === t) {
      closeModal(t.id);
    }
  });

  document.addEventListener('keydown', (e) => {
    const open = visibleOverlays();
    if (e.key === 'Escape') {
      if (open.length) { e.preventDefault(); closeModal(open[open.length - 1].id); }
      else if ($('#navLinks').classList.contains('open')) closeMobileMenu();
      return;
    }
    if (e.key === 'Tab' && open.length) { // simple focus trap
      const top = open[open.length - 1];
      const items = $$(FOCUSABLE, top).filter((n) => n.offsetParent !== null);
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (!top.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); openAdminModal(); }
  });

  /* Search */
  function renderSearch(q = '') {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const catLabel = (id) => (CATEGORIES.find((c) => c.id === id) || {}).label || '';
    const hay = (p) => [p.name, p.brand, p.color, p.storage, p.condition, catLabel(p.category)].join(' ').toLowerCase();
    const list = state.products.filter((p) => words.every((w) => hay(p).includes(w))).slice(0, 8);
    $('#searchResults').innerHTML = list.map((p) => `
      <div class="search-item" role="button" tabindex="0" data-quick="${esc(p.id)}">
        <div><strong>${esc(p.name)}</strong> <span class="search-sub">(${esc(p.condition)})</span></div>
        <strong>${formatPrice(p.price)}</strong>
      </div>`).join('') || '<p class="empty-note">No matching devices found. Try a brand or model name.</p>';
    renderSearch.first = list[0]?.id;
  }
  function openSearch() {
    openModal('searchModal', '#searchInput');
    $('#searchInput').value = '';
    renderSearch('');
  }
  $('#openSearchBtn').addEventListener('click', openSearch);
  $('#searchInput').addEventListener('input', (e) => renderSearch(e.target.value));
  $('#searchInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && renderSearch.first) { e.preventDefault(); openQuickView(renderSearch.first); }
  });

  $('#openCartBtn').addEventListener('click', () => openModal('cartDrawer'));
  $('#openAccountBtn').addEventListener('click', () => { renderAccount(); renderAuth(); openModal('accountModal'); });
  $('#openCompareBtn').addEventListener('click', () => {
    if (state.compare.length < 2) { showToast('Select at least 2 devices to compare'); return; }
    renderCompare();
    openModal('compareModal');
  });
  $('#clearCompareBtn').addEventListener('click', () => {
    state.compare = [];
    syncCardStates();
    updateCompareBar();
  });

  // Checkout: there is no payment gateway in a static site, so be honest about it — send the order to the
  // shop on WhatsApp (swap this function for Razorpay / Stripe Checkout when a backend exists).
  $('#checkoutBtn').addEventListener('click', async () => {
    if (!state.cart.length) { showToast('Your cart is empty!'); return; }
    const btn = $('#checkoutBtn');
    let order = null;
    if (auth.user) {
      btn.disabled = true;
      try { order = (await authApi('/api/orders', { items: state.cart })).order; }
      catch (err) { showToast(`Could not save the order to your account (${err.message}) Sending on WhatsApp anyway.`); }
      btn.disabled = false;
    } else showToast('Tip: sign in to keep track of your orders.');
    const rows = order
      ? order.items
      : state.cart.map((c) => { const p = findProduct(c.id); return p && { name: p.name, storage: storageOf(p), color: p.color, qty: c.qty, price: p.price }; }).filter(Boolean);
    const total = rows.reduce((sum, r) => sum + r.price * r.qty, 0);
    const msg = [
      `Hi ${state.settings.name}, I'd like to order${order ? ` (Order VK-${order.no})` : ''}:`,
      auth.user ? `Customer: ${[auth.user.name, auth.user.email].filter(Boolean).join(' · ')}` : '',
      ...rows.map((r) => `• ${r.name} (${[r.storage, r.color].filter(Boolean).join(', ')}) × ${r.qty} — ${formatInr(r.price * r.qty)}`),
      `Total: ${formatInr(total)}`,
      'Please confirm availability and payment options (UPI / card / EMI).',
    ].filter(Boolean).join('\n');
    if (order) {
      order.items.forEach((i) => { const p = findProduct(i.id); if (p && stockOf(p) !== null) p.stock = Math.max(0, stockOf(p) - i.qty); });
      state.cart = []; saveCart(); closeModal('cartDrawer'); loadOrders(); renderCarousels();
    }
    renderCart();
    const url = `https://wa.me/${encodeURIComponent(state.settings.whatsapp)}?text=${encodeURIComponent(msg)}`;
    if (!window.open(url, '_blank', 'noopener')) location.href = url;
  });

  /* ---------- Mobile nav ---------- */
  function closeMobileMenu() {
    $('#navLinks').classList.remove('open');
    $('#mobileMenuBtn').setAttribute('aria-expanded', 'false');
    $$('.has-dropdown.open').forEach((li) => li.classList.remove('open'));
  }
  $('#mobileMenuBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const open = $('#navLinks').classList.toggle('open');
    $('#mobileMenuBtn').setAttribute('aria-expanded', String(open));
  });
  $('#navLinks').addEventListener('click', (e) => {
    // plain links (not dropdown parents / filter links, which have their own handling) close the menu
    const a = e.target.closest('a');
    if (a && !a.dataset.filter) closeMobileMenu();
  });
  document.addEventListener('click', (e) => {
    if ($('#navLinks').classList.contains('open') && !e.target.closest('.pill-nav')) closeMobileMenu();
  });
  window.matchMedia(MOBILE_NAV_QUERY).addEventListener('change', closeMobileMenu);

  /* ---------- Tilt cards (only on mouse devices, only if motion allowed) ---------- */
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    $$('.tilt-card').forEach((card) => {
      let raf = 0;
      card.addEventListener('pointermove', (e) => {
        if (reduceMotion.matches || raf) return;
        raf = requestAnimationFrame(() => {
          const r = card.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width - 0.5;
          const y = (e.clientY - r.top) / r.height - 0.5;
          card.style.setProperty('--ry', `${(x * 6).toFixed(2)}deg`);
          card.style.setProperty('--rx', `${(-y * 6).toFixed(2)}deg`);
          raf = 0;
        });
      });
      card.addEventListener('pointerleave', () => {
        cancelAnimationFrame(raf); raf = 0;
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
      });
    });
  }

  /* ---------- 10. Owner admin panel (client-side only — see notes) ---------- */
  function openAdminModal() {
    state.adminUnlocked = false;
    $('#adminLockScreen').hidden = false;
    $('#adminDashboard').hidden = true;
    $('#adminPinError').hidden = true;
    $('#adminPinInput').value = '';
    openModal('adminModal', '#adminPinInput');
  }

  let logoClicks = 0;
  let logoTimer = null;
  $('#brandLogo').addEventListener('click', () => {
    logoClicks += 1;
    clearTimeout(logoTimer);
    logoTimer = setTimeout(() => { logoClicks = 0; }, 1200);
    if (logoClicks >= 5) { logoClicks = 0; openAdminModal(); }
  });
  if (location.hash === '#vk-admin') openAdminModal();
  window.addEventListener('hashchange', () => { if (location.hash === '#vk-admin') openAdminModal(); });

  /* Customers' orders change stock on the server, so the owner's page must start from the latest list. */
  async function syncCatalogFromServer() {
    await saveQueue; // let our own unsaved changes reach the server first
    try {
      const res = await fetch('/api/data', { cache: 'no-store' });
      const d = res.ok ? await res.json() : null;
      if (d && Array.isArray(d.products)) { state.products = d.products; refreshCatalog(); renderAdminProducts(); }
    } catch { /* offline or no database: keep what we have */ }
  }
  async function tryUnlock() {
    const err = $('#adminPinError');
    err.hidden = true;
    try {
      adminToken = (await api('/api/login', { password: $('#adminPinInput').value })).token;
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
      return;
    }
    state.adminUnlocked = true;
    $('#adminLockScreen').hidden = true;
    $('#adminDashboard').hidden = false;
    $('#adminPinInput').value = '';
    renderAdminProducts();
    loadAdminSettingsForm();
    syncCatalogFromServer();
  }
  $('#adminUnlockBtn').addEventListener('click', tryUnlock);
  $('#adminPinInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); tryUnlock(); } });

  const PANELS = { products: '#adminTabProducts', add: '#adminAddForm', slides: '#adminSlides', settings: '#adminSettingsForm', orders: '#adminOrders', publish: '#adminPublish' };
  function showAdminTab(name) {
    $$('[data-admin-tab]').forEach((t) => t.classList.toggle('active', t.dataset.adminTab === name));
    Object.entries(PANELS).forEach(([k, sel]) => { $(sel).hidden = k !== name; });
    if (name === 'settings') loadAdminSettingsForm();
    if (name === 'slides') renderSlideList();
    if (name === 'orders') loadAdminOrders();
    if (name === 'products') syncCatalogFromServer();
  }
  $$('[data-admin-tab]').forEach((tab) => tab.addEventListener('click', () => {
    if (tab.dataset.adminTab === 'add') editProduct(null);
    showAdminTab(tab.dataset.adminTab);
  }));

  let editingId = null;
  const PRODUCT_FIELDS = { admName: 'name', admBrand: 'brand', admCat: 'category', admPrice: 'price', admStorage: 'storage', admStock: 'stock', admColor: 'color', admBattery: 'battery', admBadge: 'badge' };
  function editProduct(p) {
    $('#adminAddForm').reset();
    editingId = p ? p.id : null;
    $('#adminAddForm button[type=submit]').textContent = p ? 'Save changes' : '+ Add Product to Store';
    if (!p) return;
    Object.entries(PRODUCT_FIELDS).forEach(([id, key]) => { $(`#${id}`).value = p[key] ?? ''; });
    const [kind, ...rest] = String(p.condition || '').split(' · ');
    const known = [...$('#admCondType').options].find((o) => o.value.toLowerCase() === kind.trim().toLowerCase());
    $('#admCondType').value = known ? known.value : 'Brand New';
    $('#admCondDetail').value = known ? rest.join(' · ') : String(p.condition || '');
    $('#admSection').dataset.want = (p.sections || [])[0] || '';
    syncAdminCategory();
  }
  /* Accessories (cases, chargers...) have no storage size or battery, so hide those fields for them.
     The "Show in Section" list only offers sections that fit the category. */
  const SECTION_LABEL = { 'new-arrivals': 'New Arrivals', 'most-selling': 'Most Selling', 'used-iphones': 'Used iPhones', laptops: 'Refurbished Laptops' };
  const sectionsFor = (cat) => (cat === 'used-iphones' ? ['new-arrivals', 'most-selling', 'used-iphones'] : cat === 'laptops' ? ['new-arrivals', 'laptops'] : ['new-arrivals', 'most-selling']);
  function syncAdminCategory() {
    const cat = $('#admCat').value;
    $('#admStorageWrap').hidden = cat === 'accessories';
    $('#admBatteryWrap').hidden = cat === 'accessories';
    const sel = $('#admSection');
    const prev = 'want' in sel.dataset ? sel.dataset.want : sel.value;
    delete sel.dataset.want;
    const allowed = sectionsFor(cat);
    sel.replaceChildren(...allowed.map((k) => new Option(SECTION_LABEL[k], k)), new Option('Not on homepage', ''));
    sel.value = allowed.includes(prev) || prev === '' ? prev : allowed[0];
  }
  $('#admCat').addEventListener('change', syncAdminCategory);
  $('#adminAddForm').addEventListener('reset', () => setTimeout(syncAdminCategory));

  let editingSlide = -1;
  function saveSlides(next) {
    state.slides = next;
    push('slides', next);
    renderSlideList();
    renderHero();
    return true;
  }
  function resetSlideForm() { editingSlide = -1; $('#slideForm').reset(); $('#slSave').textContent = 'Add card'; }
  function renderSlideList() {
    $('#slSeconds').value = state.settings.heroSeconds;
    $('#slideList').innerHTML = state.slides.map((s, i) => `
      <div class="admin-product-row">
        <strong>${esc(s.title)}</strong>
        <div class="admin-row-actions">
          <button type="button" class="admin-img-btn" data-sl="up" data-i="${i}" aria-label="Move up">↑</button>
          <button type="button" class="admin-img-btn" data-sl="edit" data-i="${i}">Edit</button>
          <button type="button" class="admin-del-btn" data-sl="del" data-i="${i}">Remove</button>
        </div>
      </div>`).join('') || '<p class="empty-note">No cards. Add one below.</p>';
  }
  $('#slideList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sl]');
    if (!b || !state.adminUnlocked) return;
    e.stopPropagation();
    const i = Number(b.dataset.i);
    const next = clone(state.slides);
    if (b.dataset.sl === 'edit') {
      const s = next[i];
      editingSlide = i;
      $('#slTitle').value = s.title; $('#slBadge').value = s.badge || ''; $('#slTagline').value = s.tagline || '';
      $('#slPrice').value = s.priceInr || 0; $('#slSpecs').value = (s.specs || []).join(', ');
      $('#slSave').textContent = 'Save card';
      return;
    }
    if (b.dataset.sl === 'del') next.splice(i, 1);
    else if (i > 0) [next[i - 1], next[i]] = [next[i], next[i - 1]];
    resetSlideForm();
    saveSlides(next);
  });
  $('#slideForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.adminUnlocked) return;
    const old = state.slides[editingSlide] || {};
    let photo = old.photo || '';
    try {
      const file = $('#slImage').files[0];
      if (file) photo = await uploadImage(file);
    } catch (err) { showToast(err.message); return; }
    const slide = {
      ...old, title: $('#slTitle').value.trim(), badge: $('#slBadge').value.trim(), tagline: $('#slTagline').value.trim(),
      priceInr: Math.max(0, Number($('#slPrice').value) || 0), photo,
      specs: $('#slSpecs').value.split(',').map((x) => x.trim()).filter(Boolean),
    };
    const next = clone(state.slides);
    if (editingSlide >= 0) next[editingSlide] = slide; else next.push(slide);
    if (saveSlides(next)) { resetSlideForm(); showToast('Card saved'); }
  });
  $('#slCancel').addEventListener('click', resetSlideForm);
  $('#slSeconds').addEventListener('change', (e) => {
    state.settings.heroSeconds = Math.min(60, Math.max(2, Number(e.target.value) || 5));
    saveSettings();
    startHeroTimer();
  });

  $('#clearDataBtn').addEventListener('click', () => {
    if (!state.adminUnlocked || !window.confirm('Remove ALL products and top cards, and the GSTIN?')) return;
    if (!commitCatalog(() => { state.products = []; })) return;
    saveSlides([]);
    state.settings.gstin = '';
    saveSettings();
    applyStoreSettings();
    refreshCatalog();
    renderAdminProducts();
    showToast('Test data cleared. Now add your own, then publish.');
  });

  function stockSummaryHTML() {
    const groups = CATEGORIES.map((c) => {
      const items = state.products.filter((p) => p.category === c.id);
      return { label: c.label, models: items.length, units: items.reduce((n, p) => n + (stockOf(p) || 0), 0) };
    }).filter((g) => g.models);
    if (!groups.length) return '';
    const total = groups.reduce((n, g) => n + g.units, 0);
    const out = state.products.filter(outOfStock).length;
    return `<div class="stock-summary">
      <strong>Stock in hand: ${total} units</strong>${out ? ` · <span class="stock-out-note">${out} out of stock</span>` : ''}
      <div class="cart-item-sub">${groups.map((g) => `${esc(g.label)}: ${g.units}`).join(' · ')}</div>
    </div>`;
  }

  function renderAdminProducts() {
    $('#adminProductList').innerHTML = stockSummaryHTML() + state.products.map((p) => `
      <div class="admin-product-row">
        <div>
          <strong>${esc(p.name)}</strong>
          <div class="cart-item-sub">${esc(p.brand)} · ${esc(p.category)} · ${formatPrice(p.price)} · ${stockOf(p) === null ? 'Stock: not set' : `Stock: ${stockOf(p)}`} ${p.image ? '· 🖼️' : ''}</div>
        </div>
        <div class="admin-row-actions">
          <label class="admin-img-btn" title="Upload product image">
            Photo
            <input type="file" accept="image/*" data-adm-img="${esc(p.id)}" hidden />
          </label>
          <button type="button" class="admin-img-btn" data-adm-edit="${esc(p.id)}">Edit</button>
          <button type="button" class="admin-del-btn" data-adm-del="${esc(p.id)}">Remove</button>
        </div>
      </div>`).join('') || '<p class="empty-note">No products. Add one in the next tab.</p>';
  }

  /* Persist the catalog; if storage is full, roll the change back and tell the owner. */
  function commitCatalog(mutate) {
    const snapshot = clone(state.products);
    mutate();
    if (saveCatalog()) return true;
    state.products = snapshot;
    showToast('Could not save — browser storage is full. Use a smaller image or paste an image URL instead.');
    return false;
  }

  /* Shrink uploaded photos so a handful of products can't fill localStorage (~5 MB). */
  function fileToCompressedDataURL(file, maxSide = 640, quality = 0.82) {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) { reject(new Error('Please choose an image file.')); return; }
      if (file.size > 12 * 1024 * 1024) { reject(new Error('Image is larger than 12 MB.')); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
      img.src = url;
    });
  }

  $('#adminProductList').addEventListener('change', async (e) => {
    const input = e.target.closest('[data-adm-img]');
    if (!input || !input.files[0] || !state.adminUnlocked) return;
    const prod = findProduct(input.dataset.admImg);
    if (!prod) return;
    try {
      const data = await uploadImage(input.files[0]);
      if (commitCatalog(() => { prod.image = data; })) {
        renderCarousels(); renderAdminProducts();
        showToast(`Updated image for ${prod.name}`);
      }
    } catch (err) { showToast(err.message); }
  });

  $('#adminProductList').addEventListener('click', (e) => {
    const edit = e.target.closest('[data-adm-edit]');
    if (edit && state.adminUnlocked) { editProduct(findProduct(edit.dataset.admEdit)); showAdminTab('add'); return; }
    const del = e.target.closest('[data-adm-del]');
    if (!del || !state.adminUnlocked) return;
    const p = findProduct(del.dataset.admDel);
    if (!p || !window.confirm(`Remove "${p.name}" from the store?`)) return;
    if (commitCatalog(() => { state.products = state.products.filter((x) => x.id !== p.id); })) {
      refreshCatalog();
      renderAdminProducts();
      showToast('Product removed from store');
    }
  });

  $('#adminAddForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.adminUnlocked) return;
    const form = e.target;
    const price = Number($('#admPrice').value);
    if (!Number.isFinite(price) || price <= 0) { showToast('Enter a valid price.'); return; }
    const condType = $('#admCondType').value;
    const condition = [condType, $('#admCondDetail').value.trim()].filter(Boolean).join(' · ');
    if ($('#admCat').value === 'used-iphones' && condType === 'Brand New') { showToast('Used iPhones must be marked Refurbished or Used, not Brand New.'); return; }
    const nameKey = $('#admName').value.trim().toLowerCase();
    if (state.products.some((p) => p.id !== editingId && p.name.trim().toLowerCase() === nameKey)) { showToast('A product with this name already exists. Edit that one instead.'); return; }
    const stock = Number($('#admStock').value);
    if ($('#admStock').value.trim() === '' || !Number.isInteger(stock) || stock < 0) { showToast('Enter how many units you have in stock (0 or more).'); return; }

    let image = '';
    try {
      const file = $('#admImageFile').files[0];
      if (file) image = await uploadImage(file);
      else {
        const url = $('#admImageUrl').value.trim();
        if (url && !safeImageSrc(url)) { showToast('Image URL must start with http:// or https://'); return; }
        image = url;
      }
    } catch (err) { showToast(err.message); return; }

    const newProd = {
      id: `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      name: $('#admName').value.trim(),
      brand: $('#admBrand').value.trim(),
      category: $('#admCat').value,
      price: Math.round(price),
      condition,
      storage: $('#admCat').value === 'accessories' ? '' : ($('#admStorage').value.trim() || '256GB'),
      stock,
      color: $('#admColor').value.trim() || 'Black',
      battery: $('#admCat').value === 'accessories' ? '' : ($('#admBattery').value.trim() || '100%'),
      badge: $('#admBadge').value.trim() || 'New',
      sections: $('#admSection').value ? [$('#admSection').value] : [],
      image,
    };
    await syncCatalogFromServer();
    const old = editingId && findProduct(editingId);
    if (old) {
      newProd.id = old.id;
      newProd.image = image || old.image || '';
      if ((old.sections || [])[0] === (newProd.sections[0] || undefined)) newProd.sections = old.sections;
    }
    if (commitCatalog(() => {
      if (old) state.products = state.products.map((p) => (p.id === old.id ? newProd : p));
      else state.products.unshift(newProd);
    })) {
      editProduct(null);
      refreshCatalog();
      renderAdminProducts();
      showToast(`Saved ${newProd.name}`);
    }
  });

  function loadAdminSettingsForm() {
    $('#setStoreName').value = state.settings.name;
    $('#setPhone').value = state.settings.phone;
    $('#setWhatsapp').value = state.settings.whatsapp;
    $('#setGstin').value = state.settings.gstin;
    $('#setAddress').value = state.settings.address;
    $('#setHours').value = state.settings.hours;
    $('#setMaps').value = state.settings.mapsUrl || '';
    $('#setPinMap').value = state.settings.mapPin || '';
  }

  $('#adminSettingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.adminUnlocked) return;
    const val = (sel, fallback) => $(sel).value.trim() || fallback;
    const wa = $('#setWhatsapp').value.replace(/\D/g, '');
    state.settings.name = val('#setStoreName', state.settings.name);
    state.settings.phone = val('#setPhone', state.settings.phone);
    state.settings.whatsapp = wa || state.settings.whatsapp;
    state.settings.gstin = $('#setGstin').value.trim();
    state.settings.hours = val('#setHours', state.settings.hours);
    state.settings.mapsUrl = val('#setMaps', state.settings.mapsUrl);
    state.settings.address = val('#setAddress', state.settings.address);
    state.settings.mapPin = $('#setPinMap').value.trim();
    saveSettings();
    applyStoreSettings();
    showToast('Store settings saved!');
  });

  $('#resetCatalogBtn').addEventListener('click', () => {
    if (!state.adminUnlocked || !window.confirm('Replace all products and top cards with the sample ones?')) return;
        state.products = clone(FACTORY.products);
    saveCatalog();
    saveSlides(clone(FACTORY.slides));
    refreshCatalog();
    renderAdminProducts();
    showToast('Catalog reset to defaults');
  });

  /* Buy submenu opens on tap; sort and used filters */
  $('#usedTypes')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    state.usedType = b.dataset.type;
    state.usedBrand = '';
    renderCarousels();
  });
  $('#usedBrand')?.addEventListener('change', (e) => { state.usedBrand = e.target.value; renderCarousels(); });
  $$('.has-dropdown > button').forEach((b) => b.addEventListener('click', () => b.parentElement.classList.toggle('open')));
  $('#sortSelect')?.addEventListener('change', (e) => { state.sort = e.target.value; renderCarousels(); });

  /* ---------- Sign in: email + one-time code (server: api/otp.js, api/me.js, api/orders.js) ---------- */
  const auth = { user: null, ready: false, step: 'email', email: '', busy: false, msg: '', dev: '', orders: null };
  const STATUS_LABEL = { placed: 'Placed', confirmed: 'Confirmed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
  async function authApi(path, body) {
    let res;
    try {
      res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    } catch { throw new Error('No internet connection. Please try again.'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const err = new Error(data.error || 'Sign-in is not available right now.'); err.status = res.status; throw err; }
    return data;
  }
  async function loadUser() {
    try { auth.user = (await authApi('/api/me')).user; auth.ready = true; } catch { auth.user = null; auth.ready = false; }
    renderAuth();
    if (auth.user) afterSignIn();
  }
  // Wishlist follows the account: merge this device's list with the saved one, then keep them in step.
  let wishTimer = 0;
  function pushWishlist() {
    if (!auth.user) return;
    clearTimeout(wishTimer);
    wishTimer = setTimeout(() => authApi('/api/me', { wishlist: state.wishlist }).catch(() => {}), 600);
  }
  function afterSignIn() {
    const server = Array.isArray(auth.user.wishlist) ? auth.user.wishlist : [];
    state.wishlist = [...new Set([...server, ...state.wishlist])].filter(findProduct);
    store.set('vk_wish', state.wishlist);
    syncCardStates();
    if (state.wishlist.length !== server.length || state.wishlist.some((id) => !server.includes(id))) pushWishlist();
    loadOrders();
  }
  async function loadOrders() {
    if (!auth.user) return;
    try { auth.orders = (await authApi('/api/orders')).orders; } catch { auth.orders = null; }
    renderAuth();
  }
  function ordersHTML() {
    if (!auth.orders) return '';
    const list = auth.orders.map((o) => `
      <div class="order-card">
        <div class="order-top"><strong>VK-${esc(o.no)}</strong><span class="order-status s-${esc(o.status)}">${esc(STATUS_LABEL[o.status] || o.status)}</span></div>
        <div class="cart-item-sub">${esc(new Date(o.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }))} · ${formatInr(o.total)}</div>
        <ul class="order-items">${o.items.map((i) => `<li>${esc(i.name)} × ${esc(i.qty)}</li>`).join('')}</ul>
      </div>`).join('');
    return `<h4 class="auth-sub">My orders</h4>${list || '<p class="empty-note">No orders yet. Orders you send from the cart will show up here.</p>'}`;
  }
  function renderAuth() {
    let box = $('#authBox');
    if (!box) { box = document.createElement('div'); box.id = 'authBox'; $('#accountBody').before(box); }
    $('#openAccountBtn').classList.toggle('signed-in', Boolean(auth.user));
    const msg = auth.msg ? `<p class="auth-msg" role="alert">${esc(auth.msg)}</p>` : '';
    const off = auth.busy ? ' disabled' : '';
    let html;
    if (!auth.ready) {
      html = '<p class="empty-note">Sign-in is not available right now. Your wishlist below still works on this device.</p>';
    } else if (auth.user) {
      html = `
        <div class="auth-user"><strong>${esc(auth.user.name || 'Welcome back!')}</strong><span>${esc(auth.user.email)}</span></div>
        <form id="authNameForm" class="auth-form row">
          <input type="text" id="authName" maxlength="60" placeholder="Your name" autocomplete="name" value="${esc(auth.user.name)}" aria-label="Your name" />
          <button type="submit" class="btn-outline small"${off}>Save</button>
        </form>${msg}
        <div class="auth-links"><button type="button" class="link-btn" data-auth="logout">Sign out</button><button type="button" class="link-btn" data-auth="delete">Delete my account</button></div>`;
    } else if (auth.step === 'code') {
      html = `
        <form id="authCodeForm" class="auth-form">
          <p>We emailed a 6-digit code to <strong>${esc(auth.email)}</strong>. It works for 10 minutes.</p>
          ${auth.dev ? `<p class="q-hint">Test mode (no email service set up): your code is <strong>${esc(auth.dev)}</strong></p>` : ''}
          <input type="text" id="authCode" class="otp-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="••••••" required aria-label="6-digit code" />
          <button type="submit" class="btn-primary full"${off}>${auth.busy ? 'Checking…' : 'Verify & sign in'}</button>${msg}
          <div><button type="button" class="link-btn" data-auth="resend">Resend code</button><button type="button" class="link-btn" data-auth="back">Use a different email</button></div>
        </form>`;
    } else {
      html = `
        <form id="authEmailForm" class="auth-form">
          <h4>Sign in or create an account</h4>
          <input type="email" id="authEmail" maxlength="254" placeholder="you@example.com" autocomplete="email" required value="${esc(auth.email)}" aria-label="Email address" />
          <button type="submit" class="btn-primary full"${off}>${auth.busy ? 'Sending…' : 'Email me a code'}</button>${msg}
          <p class="q-hint">No password needed. We only use your email to sign you in. <a href="privacy.html">Privacy Policy</a></p>
        </form>`;
    }
    box.innerHTML = `<div class="auth-box">${html}</div>${auth.user ? ordersHTML() : ''}<h4 class="auth-sub">Saved wishlist${auth.user ? ' (synced to your account)' : ''}</h4>`;
    if (!auth.user && auth.ready && !$('#accountModal').hidden) requestAnimationFrame(() => $('#authBox input')?.focus({ preventScroll: true }));
  }
  async function sendCode(email) {
    auth.email = email;
    const d = await authApi('/api/otp', { action: 'send', email });
    auth.step = 'code'; auth.dev = d.devCode || '';
  }
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'authCode') return;
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6);
    if (e.target.value.length === 6 && !auth.busy) e.target.form.requestSubmit();
  });
  document.addEventListener('submit', async (e) => {
    const id = e.target.id;
    if (!['authEmailForm', 'authCodeForm', 'authNameForm'].includes(id)) return;
    e.preventDefault();
    if (auth.busy) return;
    const val = (sel) => $(sel, e.target)?.value.trim() || '';
    const email = val('#authEmail'); const code = val('#authCode'); const name = val('#authName');
    auth.busy = true; auth.msg = ''; if (email) auth.email = email;
    renderAuth();
    try {
      if (id === 'authEmailForm') await sendCode(email);
      else if (id === 'authCodeForm') {
        auth.user = (await authApi('/api/otp', { action: 'verify', email: auth.email, code })).user;
        auth.step = 'email'; showToast('Signed in'); afterSignIn();
      } else { auth.user = (await authApi('/api/me', { name })).user; showToast('Name saved'); }
    } catch (err) { auth.msg = err.message; }
    auth.busy = false;
    renderAuth();
  });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-auth]');
    if (!b) return;
    const act = b.dataset.auth;
    if (act === 'back') { auth.step = 'email'; auth.msg = ''; renderAuth(); return; }
    if (auth.busy) return;
    if (act === 'delete' && !window.confirm('Delete your account and saved wishlist? Past orders are kept in our records, as the law requires.')) return;
    auth.busy = true; auth.msg = '';
    try {
      if (act === 'resend') { await sendCode(auth.email); showToast('New code sent'); }
      else {
        await authApi(act === 'delete' ? '/api/me' : '/api/otp', act === 'delete' ? { delete: true } : { action: 'logout' });
        auth.user = null; auth.orders = null; auth.step = 'email';
        state.wishlist = []; store.set('vk_wish', []); syncCardStates(); // keep the next person on a shared device out of it
        showToast(act === 'delete' ? 'Account deleted' : 'Signed out');
      }
    } catch (err) { auth.msg = err.message; }
    auth.busy = false;
    renderAuth();
  });

  /* ---------- Owner: orders ---------- */
  async function loadAdminOrders() {
    const box = $('#adminOrderList');
    box.innerHTML = '<p class="empty-note">Loading…</p>';
    try {
      const { orders } = await api('/api/admin-orders', { action: 'list' });
      box.innerHTML = orders.map((o) => `
        <div class="admin-product-row order-row">
          <div>
            <strong>VK-${esc(o.no)}</strong> · ${formatInr(o.total)}
            <div class="cart-item-sub">${esc(o.user_email)} · ${esc(new Date(o.created_at).toLocaleString('en-IN'))}</div>
            <div class="cart-item-sub">${o.items.map((i) => `${esc(i.name)} × ${esc(i.qty)}`).join(', ')}</div>
          </div>
          <select data-order-status="${esc(o.no)}" aria-label="Status of order VK-${esc(o.no)}">
            ${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}"${k === o.status ? ' selected' : ''}>${v}</option>`).join('')}
          </select>
        </div>`).join('') || '<p class="empty-note">No orders yet.</p>';
    } catch (err) { box.innerHTML = `<p class="auth-msg">${esc(err.message)}</p>`; }
  }
  $('#adminOrderList').addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-order-status]');
    if (!sel || !state.adminUnlocked) return;
    try { await api('/api/admin-orders', { action: 'status', id: sel.dataset.orderStatus, status: sel.value }); showToast('Order updated'); }
    catch (err) { showToast(err.message); }
  });

  /* ---------- Privacy notice (we only use essential storage, so this is a notice, not a consent form) ---------- */
  function showNotice() {
    if (store.getRaw('vk_notice', '')) return;
    const n = document.createElement('div');
    n.className = 'cookie-notice';
    n.setAttribute('role', 'region');
    n.setAttribute('aria-label', 'Privacy notice');
    n.innerHTML = '<p>We use only essential cookies and browser storage (cart, theme, sign-in). No ads, no tracking. <a href="privacy.html">Privacy Policy</a></p><button type="button" class="btn-primary small">Got it</button>';
    n.querySelector('button').addEventListener('click', () => { store.set('vk_notice', '1'); n.remove(); });
    document.body.append(n);
  }

  /* ---------- Boot ---------- */
  applyStoreSettings();
  renderHero();
  renderGrids();
  renderCarousels();
  renderCart();
  updateCompareBar();
  const wantedCat = new URLSearchParams(location.search).get('cat');
  if (wantedCat && $('#catalogFilterPills')) setCategory(wantedCat);
  observeReveals();
  showNotice();
  startHeroTimer();
  updateProgress();
  loadRates();
  loadUser();

  // The page is built by JS, so the browser's own #hash jump can land before content exists — redo it.
  const hashId = location.hash.slice(1);
  if (hashId && hashId !== 'vk-admin') document.getElementById(hashId)?.scrollIntoView();
})();
