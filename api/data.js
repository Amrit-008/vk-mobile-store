// GET: public catalog. POST: save one section (admin only).
const { configured, db, isAdmin } = require('./_lib');
const KEYS = ['settings', 'slides', 'products'];
const CATS = ['new-iphones', 'used-iphones', 'android', 'laptops', 'macbooks', 'ipads', 'accessories'];
const str = (v, max) => typeof v === 'string' && v.length <= max;
// Refuse nonsense before it reaches the shop (negative prices, fractional stock, unknown categories, duplicate ids).
function badProducts(list) {
  const ids = new Set();
  for (const p of list) {
    if (!p || typeof p !== 'object' || !str(p.id, 80) || !p.id || ids.has(p.id)) return 'Each product needs its own id.';
    ids.add(p.id);
    if (!str(p.name, 200) || !p.name.trim()) return 'Every product needs a name.';
    if (!CATS.includes(p.category)) return `Unknown category on ${p.name}.`;
    if (!Number.isInteger(p.price) || p.price < 1 || p.price > 10000000) return `Price of ${p.name} must be a whole number above 0.`;
    if (p.stock !== undefined && (!Number.isInteger(p.stock) || p.stock < 0 || p.stock > 100000)) return `Stock of ${p.name} must be a whole number, 0 or more.`;
    for (const k of ['brand', 'condition', 'storage', 'color', 'battery', 'badge']) if (p[k] !== undefined && !str(p[k], 120)) return `${k} of ${p.name} is not valid.`;
    if (p.sections !== undefined && !(Array.isArray(p.sections) && p.sections.every((x) => str(x, 40)))) return `Sections of ${p.name} are not valid.`;
    if (p.image !== undefined && !str(p.image, 3000000)) return `Image of ${p.name} is too large.`;
  }
  return '';
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!configured()) return res.status(503).json({ error: 'Database not set up.' });
  try {
    if (req.method === 'GET') {
      const rows = await db('/rest/v1/store_data?select=key,value');
      return res.status(200).json(Object.fromEntries(rows.map((r) => [r.key, r.value])));
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!isAdmin(req)) return res.status(401).json({ error: 'Please log in again.' });
    const { key, value } = req.body || {};
    const valid = KEYS.includes(key) && (key === 'settings'
      ? value && typeof value === 'object' && !Array.isArray(value)
      : Array.isArray(value));
    if (!valid) return res.status(400).json({ error: 'Invalid data.' });
    if (key === 'products') { const bad = badProducts(value); if (bad) return res.status(400).json({ error: bad }); }
    await db('/rest/v1/store_data?on_conflict=key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
    });
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Could not reach the database.' });
  }
};
