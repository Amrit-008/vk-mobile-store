// Shows live reviews from Google Maps. Nothing is stored or made up; without a key it only links to Google.
(() => {
  'use strict';
  const grid = document.getElementById('googleReviews');
  if (!grid) return;
  const summary = document.getElementById('gSummary');
  const btn = document.getElementById('gMapsBtn');
  const cfg = window.VK_DATA.GOOGLE_REVIEWS;
  const s = window.VK_DATA.DEFAULT_STORE_SETTINGS;

  btn.href = s.mapsUrl;
  const fallback = () => { summary.textContent = 'Read our reviews on Google Maps.'; };
  if (!cfg.apiKey || !cfg.placeId) { fallback(); return; }

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  window.gm_authFailure = fallback;
  window.vkMapsReady = async () => {
    try {
      const { Place } = await google.maps.importLibrary('places');
      const place = new Place({ id: cfg.placeId });
      await place.fetchFields({ fields: ['rating', 'userRatingCount', 'reviews', 'googleMapsURI'] });
      if (place.googleMapsURI) btn.href = place.googleMapsURI;
      const reviews = place.reviews || [];
      if (!reviews.length) { fallback(); return; }
      summary.textContent = `Rated ${place.rating} out of 5 from ${place.userRatingCount} ratings · Reviews from Google Maps`;
      const card_ = (r) => {
        const card = el('div', 'review-card');
        const stars = el('div', 'review-stars', '★'.repeat(Math.round(r.rating || 0)));
        stars.setAttribute('aria-label', `${r.rating} out of 5 stars`);
        const who = r.authorAttribution || {};
        const author = el(who.uri ? 'a' : 'span', 'review-author', who.displayName || 'Google user');
        if (who.uri) { author.href = who.uri; author.target = '_blank'; author.rel = 'noopener'; }
        card.append(stars, el('p', '', r.text || ''), author,
          el('div', 'review-author', r.relativePublishTimeDescription || ''));
        return card;
      };
      const stars = document.getElementById('revStars');
      const sort = document.getElementById('revSort');
      const draw = () => {
        const f = stars.value;
        const list = reviews.filter((x) => (f === 'low' ? x.rating <= 3 : x.rating >= Number(f)));
        if (sort.value === 'new') list.sort((a, b) => new Date(b.publishTime) - new Date(a.publishTime));
        if (sort.value === 'high') list.sort((a, b) => b.rating - a.rating);
        if (sort.value === 'low') list.sort((a, b) => a.rating - b.rating);
        grid.replaceChildren(...(list.length ? list.map(card_) : [el('p', '', 'No reviews match this filter.')]));
      };
      stars.onchange = draw;
      sort.onchange = draw;
      document.getElementById('reviewFilters').hidden = false;
      draw();
    } catch { fallback(); }
  };

  const script = document.createElement('script');
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(cfg.apiKey)}&loading=async&callback=vkMapsReady`;
  script.onerror = fallback;
  document.head.append(script);
})();
