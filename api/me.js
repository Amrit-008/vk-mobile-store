// GET: the signed-in customer (or { user: null }).
// POST { name } and/or { wishlist: [ids] }: update. POST { delete: true }: delete the account.
const { authReady, sameOrigin, db, sessionEmail, setSession } = require('./_lib');
const enc = encodeURIComponent;
const JSON_H = { 'Content-Type': 'application/json' };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!authReady()) return res.status(503).json({ error: 'Sign-in is not set up yet.' });
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const email = sessionEmail(req);
  if (!email) return res.status(200).json({ user: null });
  try {
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return res.status(403).json({ error: 'Request blocked.' });
      if (req.body?.delete === true) {
        // Orders stay (tax and accounting records); the account, saved list and any pending code are removed.
        await db(`/rest/v1/users?email=eq.${enc(email)}`, { method: 'DELETE' });
        await db(`/rest/v1/otp_codes?email=eq.${enc(email)}`, { method: 'DELETE' });
        setSession(req, res, '');
        return res.status(200).json({ user: null });
      }
      const patch = {};
      if (typeof req.body?.name === 'string') patch.name = req.body.name.trim().slice(0, 60);
      if (Array.isArray(req.body?.wishlist)) patch.wishlist = [...new Set(req.body.wishlist.filter((x) => typeof x === 'string' && x.length <= 60))].slice(0, 100);
      if (Object.keys(patch).length) await db(`/rest/v1/users?email=eq.${enc(email)}`, { method: 'PATCH', headers: JSON_H, body: JSON.stringify(patch) });
    }
    const [user] = await db(`/rest/v1/users?select=email,name,wishlist&email=eq.${enc(email)}`);
    if (!user) { setSession(req, res, ''); return res.status(200).json({ user: null }); }
    return res.status(200).json({ user });
  } catch {
    return res.status(500).json({ error: 'Could not reach the database.' });
  }
};
