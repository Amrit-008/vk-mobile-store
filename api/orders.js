// Customer orders. GET: my orders. POST { items: [{ id, qty }] }: place an order (prices come from the server catalog).
const { authReady, sameOrigin, db, sessionEmail } = require('./_lib');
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
    const [row] = await db('/rest/v1/store_data?select=value&key=eq.products');
    const catalog = Array.isArray(row?.value) ? row.value : [];
    if (!catalog.length) return res.status(409).json({ error: 'The online catalogue is not set up yet.' });
    const items = []; let total = 0;
    for (const c of (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 30)) {
      const p = catalog.find((x) => x.id === c?.id);
      const qty = Math.floor(Number(c?.qty));
      if (!p || !(qty >= 1 && qty <= 10)) continue;
      items.push({ id: p.id, name: p.name, price: p.price, qty, storage: p.storage, color: p.color });
      total += p.price * qty;
    }
    if (!items.length) return res.status(400).json({ error: 'Those items are no longer available.' });
    const [o] = await db('/rest/v1/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({ user_email: email, items, total }),
    });
    return res.status(200).json({ order: { no: o.no, items, total, status: o.status, created_at: o.created_at } });
  } catch (err) {
    console.error('orders', err.message);
    return res.status(500).json({ error: 'Could not reach the database.' });
  }
};
