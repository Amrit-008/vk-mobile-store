// Server-only helpers. Secrets come from Vercel Environment Variables and never reach the browser.
const crypto = require('crypto');
const { ADMIN_PASSWORD, SESSION_SECRET } = process.env;
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
const KEY = (process.env.SUPABASE_SERVICE_KEY || '').trim();

const configured = () => Boolean(SUPABASE_URL && KEY);
const adminReady = () => configured() && (ADMIN_PASSWORD || '').length >= 10 && (SESSION_SECRET || '').length >= 32
  && b32(process.env.ADMIN_TOTP_SECRET || '').length >= 10;

async function db(path, { headers = {}, ...opts } = {}) {
  const auth = KEY.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {};
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    ...opts, headers: { apikey: KEY, ...auth, ...headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Database error ${text.includes('42501') ? 'grant' : res.status}`);
  return text ? JSON.parse(text) : null;
}

const sign = (v) => crypto.createHmac('sha256', SESSION_SECRET).update(v).digest('hex');
const same = (a, b) => {
  const h = (v) => crypto.createHash('sha256').update(String(v)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};
// The password is part of the signature, so changing it logs everyone out.
const makeToken = () => {
  const exp = String(Date.now() + 2 * 60 * 60 * 1000);
  return `${exp}.${sign(`${exp}.${ADMIN_PASSWORD}`)}`;
};
const isAdmin = (req) => {
  if (!adminReady()) return false;
  const [exp, sig] = String(req.headers.authorization || '').replace('Bearer ', '').split('.');
  return Boolean(sig) && Number(exp) > Date.now() && same(sig, sign(`${exp}.${ADMIN_PASSWORD}`));
};

// Safe to show: says what is wrong without revealing any key or address.
const explain = (err) => {
  const code = /Database error (\w+)/.exec(err.message)?.[1];
  if (code === 'grant') return 'The key has no access to the tables. Run setup.sql again.';
  if (code === '401' || code === '403') return 'Database refused the key. Check SUPABASE_SERVICE_KEY.';
  if (code === '404') return 'Table not found. Run setup.sql, and check SUPABASE_URL.';
  if (code) return `Database error ${code}.`;
  return 'Could not reach the database. Check SUPABASE_URL and that the project is not paused.';
};

// ---- customer sign-in (email one-time code) ----
const authReady = () => configured() && (SESSION_SECRET || '').length >= 32;
// Code shown on screen only when running locally with no email service. Never on Vercel production/preview.
const devMode = () => !process.env.VERCEL_ENV || process.env.VERCEL_ENV === 'development';
const clientIp = (req) => String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
const sameOrigin = (req) => { try { return !req.headers.origin || new URL(req.headers.origin).host === req.headers.host; } catch { return false; } };
const userToken = (email) => {
  const p = Buffer.from(JSON.stringify({ e: email, x: Date.now() + 30 * 864e5 })).toString('base64url');
  return `${p}.${sign(`user:${p}`)}`;
};
const sessionEmail = (req) => {
  if (!authReady()) return null;
  const raw = String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith('vk_session=')) || '';
  const [p, sig] = raw.slice(11).split('.');
  if (!p || !sig || !same(sig, sign(`user:${p}`))) return null;
  try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.x > Date.now() ? d.e : null; } catch { return null; }
};
const setSession = (req, res, token) => {
  const secure = /^(localhost|127\.)/.test(String(req.headers.host || '')) ? '' : '; Secure';
  res.setHeader('Set-Cookie', `vk_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? 30 * 86400 : 0}${secure}`);
};
// Sends through Resend (resend.com). Returns false when no email service is configured.
async function sendMail(to, subject, text) {
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, text }),
  });
  if (!r.ok) throw new Error('mail');
  return true;
}

// ---- admin 2-step login: standard authenticator-app codes (TOTP, RFC 6238) ----
function b32(str) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of String(str).toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
function hotp(key, counter) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
// Returns the matching 30-second step (accepts one step either side for clock drift) or null.
function totpMatch(code) {
  const key = b32(process.env.ADMIN_TOTP_SECRET || '');
  if (key.length < 10 || !/^\d{6}$/.test(code)) return null;
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now - 1, now, now + 1]) if (same(hotp(key, step), code)) return step;
  return null;
}

module.exports = { totpMatch, authReady, devMode, clientIp, sameOrigin, sign, userToken, sessionEmail, setSession, sendMail, explain, SUPABASE_URL, configured, adminReady, db, same, makeToken, isAdmin, ADMIN_PASSWORD };
