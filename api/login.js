// Owner login with ADMIN_PASSWORD. POST { password } returns { token }.
const { adminReady, db, same, makeToken, explain, clientIp, ADMIN_PASSWORD } = require('./_lib');

const enc = encodeURIComponent;
const WINDOW_SECONDS = 30; // wrong tries are counted over this long...
const MAX_TRIES = 8;       // ...and more than this many are blocked until the window passes

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!adminReady()) return res.status(503).json({ error: 'Admin is not set up on the server yet.' });
  try {
    const ip = `adminip:${clientIp(req)}`;
    // record first, then count, so many parallel guesses are all counted
    await db('/rest/v1/login_attempts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ip }) });
    const since = new Date(Date.now() - WINDOW_SECONDS * 1000).toISOString();
    const recent = await db(`/rest/v1/login_attempts?select=ip&ip=eq.${enc(ip)}&at=gte.${enc(since)}&limit=${MAX_TRIES + 1}`);
    if (recent.length > MAX_TRIES) return res.status(429).json({ error: `Too many attempts. Wait ${WINDOW_SECONDS} seconds.` });
    if (!same(req.body?.password || '', ADMIN_PASSWORD)) return res.status(401).json({ error: 'Incorrect password.' });
    await db(`/rest/v1/login_attempts?ip=eq.${enc(ip)}`, { method: 'DELETE' });
    return res.status(200).json({ token: makeToken() });
  } catch (err) {
    console.error('login', err.message);
    return res.status(500).json({ error: explain(err) });
  }
};
