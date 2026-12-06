// Repair and sell forms: build a message and open it in the customer's WhatsApp.
(() => {
  'use strict';
  const form = document.getElementById('quoteForm');
  if (!form) return;
  const $ = (id) => document.getElementById(id);
  const kind = form.dataset.kind;
  const OTHER = 'My model is not listed';
  const brand = $('qBrand');
  const model = $('qModel');

  const options = (el, first, items) => {
    el.replaceChildren(new Option(first, ''), ...items.map((x) => new Option(x, x)));
  };
  options(brand, 'Select brand', Object.keys(window.VK_MODELS));
  options(model, 'Select brand first', []);

  const isOther = () => brand.value === 'Other brand' || model.value === OTHER;
  const syncOther = () => { $('qOtherWrap').hidden = !isOther(); };
  brand.addEventListener('change', () => {
    // newest models first
    const items = [...(window.VK_MODELS[brand.value] || [])].reverse();
    options(model, 'Select model', [...items, OTHER]);
    model.disabled = !brand.value;
    if (brand.value === 'Other brand') model.value = OTHER;
    syncOther();
  });
  model.addEventListener('change', syncOther);

  const photos = [...form.querySelectorAll('[data-photo]')];
  photos.forEach((input) => {
    input.addEventListener('change', () => {
      const img = input.parentElement.querySelector('img');
      const file = input.files[0];
      if (img.src) URL.revokeObjectURL(img.src);
      img.hidden = !file;
      if (file) img.src = URL.createObjectURL(file); else img.removeAttribute('src');
    });
  });
  // a changed form needs a fresh quote message
  form.addEventListener('change', () => { $('qAfter').hidden = true; });

  const fail = (msg, el) => {
    $('qError').textContent = msg;
    $('qError').hidden = false;
    el?.focus();
  };

  function settings() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('vk_settings')) || {}; } catch { /* ignore */ }
    return { ...window.VK_DATA.DEFAULT_STORE_SETTINGS, ...saved };
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    $('qError').hidden = true;
    $('qAfter').hidden = true;
    if (!brand.value) return fail('Please select your phone brand.', brand);
    if (!model.value) return fail('Please select your model.', model);
    const other = $('qOther').value.trim();
    if (isOther() && !other) return fail('Please type your brand and model.', $('qOther'));
    const phone = isOther()
      ? (brand.value === 'Other brand' ? other : `${brand.value} — ${other}`)
      : (brand.value === 'Apple iPhone' ? `Apple ${model.value}` : `${brand.value} ${model.value}`);
    const notes = $('qNotes').value.trim();
    const name = $('qName').value.trim();
    const s = settings();
    const lines = [`Hi ${s.name},`];

    if (kind === 'repair') {
      const issues = [...form.querySelectorAll('[name="issue"]:checked')].map((c) => c.value);
      if (!issues.length) return fail('Please tick at least one problem.', form.querySelector('[name="issue"]'));
      if (issues.includes('Other') && !notes) return fail('Please describe the problem.', $('qNotes'));
      lines.push('I need a repair quote.', `Phone: ${phone}`, `Problem: ${issues.join(', ')}`);
      if (notes) lines.push(`Details: ${notes}`);
    } else {
      const selects = ['qStorage', 'qCondition', 'qWorking', 'qExtras'].map($);
      const missing = selects.find((el) => !el.value);
      if (missing) return fail(`Please choose: ${missing.dataset.label}.`, missing);
      const noPhoto = photos.find((p) => !p.files[0]);
      if (noPhoto) return fail(`Please add the "${noPhoto.dataset.photo}" photo.`, noPhoto);
      lines.push('I want to sell my phone.', `Phone: ${phone}`, ...selects.map((el) => `${el.dataset.label}: ${el.value}`));
      if (notes) lines.push(`Notes: ${notes}`);
      lines.push('I will send photos (front, back, side, screen on) in this chat.');
    }
    if (name) lines.push(`Name: ${name}`);
    lines.push('Please share your quote.');

    const url = `https://wa.me/${s.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(lines.join('\n'))}`;
    showAfter(url);
    const win = window.open(url, '_blank');
    if (win) win.opener = null;
    else if (kind === 'repair') location.href = url;
  });

  function showAfter(url) {
    const box = $('qAfter');
    const link = document.createElement('a');
    link.className = 'btn-outline';
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'Open WhatsApp again';
    box.replaceChildren(link);
    box.hidden = false;
    if (kind !== 'sell') return;

    // WhatsApp links can carry text only, so photos go through the phone's share menu.
    const files = photos.map((p) => p.files[0]);
    const note = document.createElement('p');
    const canShare = Boolean(navigator.canShare && navigator.canShare({ files }));
    note.textContent = canShare
      ? 'Step 2: send the message in WhatsApp, come back here, tap “Share my 4 photos”, then choose WhatsApp and our chat.'
      : 'Step 2: in the WhatsApp chat, tap the attach button and send your 4 photos (front, back, side, screen on).';
    box.prepend(note);
    if (!canShare) return;
    const share = document.createElement('button');
    share.type = 'button';
    share.className = 'btn-primary';
    share.textContent = 'Share my 4 photos →';
    share.addEventListener('click', async () => {
      try { await navigator.share({ files }); }
      catch (err) {
        if (err.name !== 'AbortError') note.textContent = 'Sharing did not work. Please attach the 4 photos inside the WhatsApp chat.';
      }
    });
    box.insertBefore(share, link);
  }
})();
