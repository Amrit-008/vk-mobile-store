// Owner only. POST { action: 'list' } or { action: 'status', id, status }.
const { isAdmin, db } = require('./_lib');
const STATUSES = ['placed', 'confirmed', 'shipped', 'delivered', 'cancelled'];

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isAdmin(req)) return res.status(401).json({ error: 'Please log in again.' });
  try {
    const { action, id, status } = req.body || {};
    if (action === 'status') {
      if (!STATUSES.includes(status) || !/^\d{1,12}$/.test(String(id))) return res.status(400).json({ error: 'Invalid data.' });
      await db(`/rest/v1/orders?no=eq.${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
      return res.status(200).json({ ok: true });
    }
    const orders = await db('/rest/v1/orders?select=no,user_email,items,total,status,created_at&order=created_at.desc&limit=100');
    return res.status(200).json({ orders });
  } catch {
    return res.status(500).json({ error: 'Could not reach the database.' });
  }
};
