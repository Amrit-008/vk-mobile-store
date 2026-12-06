// Load the latest catalog from the database, then start the site.
(async () => {
  try {
    const res = await fetch('/api/data', { signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const d = await res.json();
      const V = window.VK_DATA;
      if (d.settings) Object.assign(V.DEFAULT_STORE_SETTINGS, d.settings);
      if (d.slides) V.HERO_SLIDES.splice(0, V.HERO_SLIDES.length, ...d.slides);
      if (d.products) V.DEFAULT_PRODUCTS.splice(0, V.DEFAULT_PRODUCTS.length, ...d.products);
    }
  } catch { /* no database (e.g. opened from disk): show the defaults in data.js */ }
  const page = location.pathname.split('/').pop().replace('.html', '');
  const files = ['app.js', ...(['sell', 'repair'].includes(page) ? ['models.js', 'quote.js'] : []), ...(page === 'reviews' ? ['reviews.js'] : [])];
  files.forEach((f) => {
    const s = document.createElement('script');
    s.src = `./${f}`;
    s.async = false; // keep order
    document.body.append(s);
  });
})();
