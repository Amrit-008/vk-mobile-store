// Customer sign-in with a one-time email code. POST { action: 'send' | 'verify' | 'logout', email, code }
const crypto = require('crypto');
const { authReady, devMode, clientIp, sameOrigin, db, sign, userToken, setSession, sendMail } = require('./_lib');

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const enc = encodeURIComponent;
const hash = (email, code) => sign(`otp:${email}:${code}`); // codes are never stored in plain text
const JSON_H = { 'Content-Type': 'application/json' };
// Attempt log (shares the login_attempts table). Record first, then count, so parallel guesses all count.
const log = (key) => db('/rest/v1/login_attempts', { method: 'POST', headers: JSON_H, body: JSON.stringify({ ip: key }) });
const count = async (key, minutes) => (await db(
  `/rest/v1/login_attempts?select=ip&ip=eq.${enc(key)}&at=gte.${enc(new Date(Date.now() - minutes * 60000).toISOString())}&limit=50`,
)).length;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!authReady()) return res.status(503).json({ error: 'Sign-in is not set up yet.' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Request blocked.' });
  const { action } = req.body || {};
  const email = String(req.body?.email || '').trim().toLowerCase();
  try {
    if (action === 'logout') { setSession(req, res, ''); return res.status(200).json({ ok: true }); }
    if (!EMAIL.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });

    if (action === 'send') {
      const ip = clientIp(req);
      await Promise.all([log(`otpip:${ip}`), log(`otpmail:${email}`)]);
      if (await count(`otpip:${ip}`, 60) > 20 || await count(`otpmail:${email}`, 60) > 5) {
        return res.status(429).json({ error: 'Too many codes requested. Try again in an hour.' });
      }
      if (await count(`otpmail:${email}`, 1) > 1) return res.status(429).json({ error: 'Please wait a minute before asking for a new code.' });
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      await db('/rest/v1/otp_codes?on_conflict=email', {
        method: 'POST', headers: { ...JSON_H, Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({ email, code_hash: hash(email, code), expires_at: new Date(Date.now() + 10 * 60000).toISOString() }),
      });
      const sent = await sendMail(email, `${code} is your VK Mobile Store sign-in code`,
        `Your sign-in code is ${code}\n\nIt works for 10 minutes. If you did not ask for it, you can ignore this email.`);
      if (sent) return res.status(200).json({ ok: true });
      if (devMode()) return res.status(200).json({ ok: true, devCode: code });
      return res.status(503).json({ error: 'Email sending is not set up yet.' });
    }

    if (action === 'verify') {
      const code = String(req.body?.code || '').replace(/\D/g, '');
      if (code.length !== 6) return res.status(400).json({ error: 'Enter the 6-digit code.' });
      await log(`otpv:${email}`);
      if (await count(`otpv:${email}`, 10) > 5) {
        await db(`/rest/v1/otp_codes?email=eq.${enc(email)}`, { method: 'DELETE' });
        return res.status(429).json({ error: 'Too many wrong codes. Ask for a new code.' });
      }
      // Deleting the matching row is the check AND makes the code single-use, in one step.
      const used = await db(
        `/rest/v1/otp_codes?email=eq.${enc(email)}&code_hash=eq.${hash(email, code)}&expires_at=gt.${enc(new Date().toISOString())}`,
        { method: 'DELETE', headers: { Prefer: 'return=representation' } },
      );
      if (!used.length) return res.status(401).json({ error: 'Incorrect or expired code.' });
      await db('/rest/v1/users?on_conflict=email', { method: 'POST', headers: { ...JSON_H, Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify({ email }) });
      await db(`/rest/v1/login_attempts?ip=eq.${enc(`otpv:${email}`)}`, { method: 'DELETE' });
      setSession(req, res, userToken(email));
      const [user] = await db(`/rest/v1/users?select=email,name&email=eq.${enc(email)}`);
      return res.status(200).json({ user });
    }
    return res.status(400).json({ error: 'Invalid request.' });
  } catch (err) {
    console.error('otp', err.message);
    if (err.code === 'EAUTH' || err.message === 'mail') return res.status(500).json({ error: 'Could not send the email. Please try again later.' });
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};
