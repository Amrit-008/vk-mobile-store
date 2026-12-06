// Customer orders. GET: my orders. POST { items: [{ id, qty }] }: place an order (prices come from the server catalog).
const { authReady, sameOrigin, db, sessionEmail, hasStock, updateCatalog, adjustStock } = require('./_lib');
const enc = encodeURIComponent;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!authReady()) return res.status(503).json({ error: 'Orders are not set up yet.' });
  const email = sessionEmail(req);
  if (!email) return res.status(401).json({ error: 'Please sign in.' });
  try {
    if (req.method === 'GET') {
      const orders = await db(`/rest/v1/orders?select=no,items,total,status,created_at&user_email=eq.${enc(email)}&order=created_at.desc&limit=30`);
      return res.status(200).json({ orders });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request blocked.' });
    const since = new Date(Date.now() - 3600000).toISOString();
    if ((await db(`/rest/v1/orders?select=no&user_email=eq.${enc(email)}&created_at=gte.${enc(since)}&limit=10`)).length >= 10) {
      return res.status(429).json({ error: 'Too many orders in the last hour.' });
    }
    const wanted = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 30)
      .map((c) => ({ id: c?.id, qty: Math.floor(Number(c?.qty)) }));
    let got;
    try {
      // Take the units out of stock in the same step that prices the order, so two customers cannot both get the last one.
      got = await updateCatalog((catalog) => {
        if (!catalog.length) return { changed: false, result: { empty: true } };
        const next = catalog.map((p) => ({ ...p })); const items = []; let changed = false;
        for (const c of wanted) {
          const p = next.find((x) => x.id === c.id);
          let qty = c.qty;
          if (!p || !(qty >= 1 && qty <= 10)) continue;
          if (hasStock(p)) {
            const left = Math.floor(Number(p.stock));
            if (left < 1) continue;
            qty = Math.min(qty, left); p.stock = left - qty; changed = true;
          }
          items.push({ id: p.id, name: p.name, price: p.price, qty, storage: p.category === 'accessories' ? '' : p.storage, color: p.color });
        }
        return { changed, value: next, result: { items } };
      });
    } catch (err) {
      if (err.conflict) return res.status(409).json({ error: 'The shop was updating. Please try again.' });
      throw err;
    }
    if (got.empty) return res.status(409).json({ error: 'The online catalogue is not set up yet.' });
    const items = got.items; const total = items.reduce((n, i) => n + i.price * i.qty, 0);
    if (!items.length) return res.status(400).json({ error: 'Those items are no longer available.' });
    let o;
    try {
      [o] = await db('/rest/v1/orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({ user_email: email, items, total }),
      });
    } catch (err) { await adjustStock(items, 1).catch(() => {}); throw err; } // order not saved: give the units back
    return res.status(200).json({ order: { no: o.no, items, total, status: o.status, created_at: o.created_at } });
  } catch (err) {
    console.error('orders', err.message);
    return res.status(500).json({ error: 'Could not reach the database.' });
  }
};
