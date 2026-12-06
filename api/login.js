// Owner login: password, then a 6-digit code emailed to ADMIN_EMAIL.
// POST { action: 'send', password } emails the code.  POST { password, code } returns { token }.
const crypto = require('crypto');
const { adminReady, db, same, makeToken, explain, sign, sendMail, devMode, clientIp, ADMIN_EMAIL, ADMIN_PASSWORD } = require('./_lib');

const enc = encodeURIComponent;
const JSON_H = { 'Content-Type': 'application/json' };
const log = (key) => db('/rest/v1/login_attempts', { method: 'POST', headers: JSON_H, body: JSON.stringify({ ip: key }) });
const count = async (key, minutes) => (await db(
  `/rest/v1/login_attempts?select=ip&ip=eq.${enc(key)}&at=gte.${enc(new Date(Date.now() - minutes * 60000).toISOString())}&limit=50`,
)).length;
const forget = (key) => db(`/rest/v1/login_attempts?ip=eq.${enc(key)}`, { method: 'DELETE' });

// A remembered device is a signed 30-day token. It never replaces the password, only the emailed code.
const deviceOk = (tok) => {
  const [x, sig] = String(tok || '').split('.');
  return Boolean(sig) && Number(x) > Date.now() && same(sig, sign(`admindev:${x}`));
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!adminReady()) return res.status(503).json({ error: 'Admin is not set up on the server yet.' });
  try {
    const ipKey = `adminip:${clientIp(req)}`;
    await log(ipKey); // record first, so many parallel guesses are all counted
    if (await count(ipKey, 15) > 8) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
    if (!same(req.body?.password || '', ADMIN_PASSWORD)) return res.status(401).json({ error: 'Incorrect password.' });

    const key = `admin:${ADMIN_EMAIL}`;
    const hash = (c) => sign(`otp:${key}:${c}`); // the code is never stored in plain text
    if (req.body?.action === 'send') {
      if (deviceOk(req.body?.device)) { await forget(ipKey); return res.status(200).json({ token: makeToken() }); }
      await log(`adminmail:${ADMIN_EMAIL}`);
      if (await count(`adminmail:${ADMIN_EMAIL}`, 1) > 1) return res.status(429).json({ error: 'Please wait a minute before asking for a new code.' });
      if (await count(`adminmail:${ADMIN_EMAIL}`, 60) > 10) return res.status(429).json({ error: 'Too many codes requested. Try again in an hour.' });
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      await db('/rest/v1/otp_codes?on_conflict=email', {
        method: 'POST', headers: { ...JSON_H, Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({ email: key, code_hash: hash(code), expires_at: new Date(Date.now() + 10 * 60000).toISOString() }),
      });
      const sent = await sendMail(ADMIN_EMAIL, `${code} is your VK admin login code`,
        `Your admin login code is ${code}\n\nIt works for 10 minutes. If you did not try to log in, change ADMIN_PASSWORD in Vercel.`);
      if (sent) return res.status(200).json({ ok: true });
      if (devMode()) return res.status(200).json({ ok: true, devCode: code });
      return res.status(503).json({ error: 'Email sending is not set up yet.' });
    }

    const code = String(req.body?.code || '').replace(/\D/g, '');
    if (code.length !== 6) return res.status(400).json({ error: 'Enter the 6-digit code.' });
    await log(`adminv:${ADMIN_EMAIL}`);
    if (await count(`adminv:${ADMIN_EMAIL}`, 10) > 5) {
      await db(`/rest/v1/otp_codes?email=eq.${enc(key)}`, { method: 'DELETE' });
      return res.status(429).json({ error: 'Too many wrong codes. Log in again to get a new code.' });
    }
    // Deleting the matching row is the check AND makes the code single-use.
    const used = await db(
      `/rest/v1/otp_codes?email=eq.${enc(key)}&code_hash=eq.${hash(code)}&expires_at=gt.${enc(new Date().toISOString())}`,
      { method: 'DELETE', headers: { Prefer: 'return=representation' } },
    );
    if (!used.length) return res.status(401).json({ error: 'Incorrect or expired code.' });
    await Promise.all([forget(ipKey), forget(`adminv:${ADMIN_EMAIL}`)]);
    const out = { token: makeToken() };
    if (req.body?.remember) { const x = Date.now() + 30 * 864e5; out.device = `${x}.${sign(`admindev:${x}`)}`; }
    return res.status(200).json(out);
  } catch (err) {
    console.error('login', err.code || err.message);
    if (err.code === 'EAUTH' || err.message === 'mail') return res.status(500).json({ error: 'Could not send the email. Check the email settings in Vercel.' });
    return res.status(500).json({ error: explain(err) });
  }
};
