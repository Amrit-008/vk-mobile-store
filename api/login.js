const { adminReady, db, same, makeToken, explain, totpMatch, ADMIN_PASSWORD } = require('./_lib');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!adminReady()) return res.status(503).json({ error: 'Admin is not set up on the server yet.' });
  try {
    const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
    const who = `ip=eq.${encodeURIComponent(ip)}`;
    const code = String(req.body?.code || '').replace(/\D/g, '');
    const step = same(req.body?.password || '', ADMIN_PASSWORD) ? totpMatch(code) : null;
    if (step === null) return res.status(401).json({ error: 'Incorrect password or code.' });
    // a code works once: record it, then make sure it is the only record
    await db('/rest/v1/login_attempts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ip: `totp:${step}` }) });
    if ((await db(`/rest/v1/login_attempts?select=ip&ip=eq.totp:${step}&limit=2`)).length > 1) {
      return res.status(401).json({ error: 'That code was already used. Wait for the next one.' });
    }
    await db(`/rest/v1/login_attempts?${who}`, { method: 'DELETE' });
    return res.status(200).json({ token: makeToken() });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: explain(err) });
  }
};
