// GET: public catalog. POST: save one section (admin only).
const { configured, db, isAdmin } = require('./_lib');
const KEYS = ['settings', 'slides', 'products'];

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
