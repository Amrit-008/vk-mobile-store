// Admin-only product / card photo upload to Supabase Storage.
const crypto = require('crypto');
const { db, isAdmin, SUPABASE_URL } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isAdmin(req)) return res.status(401).json({ error: 'Please log in again.' });
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(req.body?.image || '');
  if (!m || m[1].length > 1_500_000) return res.status(400).json({ error: 'Image is invalid or too large.' });
  try {
    const name = `${crypto.randomUUID()}.jpg`;
    await db(`/storage/v1/object/photos/${name}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: Buffer.from(m[1], 'base64') });
    return res.status(200).json({ url: `${SUPABASE_URL}/storage/v1/object/public/photos/${name}` });
  } catch {
    return res.status(500).json({ error: 'Upload failed.' });
  }
};
