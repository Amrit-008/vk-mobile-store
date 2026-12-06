// Server-only helpers. Secrets come from Vercel Environment Variables and never reach the browser.
const crypto = require('crypto');
const { ADMIN_PASSWORD, SESSION_SECRET } = process.env;
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
const KEY = (process.env.SUPABASE_SERVICE_KEY || '').trim();

const configured = () => Boolean(SUPABASE_URL && KEY);
const adminReady = () => configured() && (ADMIN_PASSWORD || '').length >= 10 && (SESSION_SECRET || '').length >= 32
;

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
  const { GMAIL_USER, GMAIL_APP_PASSWORD } = process.env; // free option: send from your own Gmail, no domain needed
  if (GMAIL_USER && GMAIL_APP_PASSWORD) {
    const tx = require('nodemailer').createTransport({ service: 'gmail', auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD.replace(/\s+/g, '') } });
    await tx.sendMail({ from: `"VK Mobile Store" <${GMAIL_USER}>`, to, subject, text });
    return true;
  }
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, text }),
  });
  if (!r.ok) throw new Error('mail');
  return true;
}

// ---- stock ----
// stock is optional on a product: a number means "units in hand", anything else means "not tracked".
const hasStock = (p) => Boolean(p) && p.stock !== undefined && p.stock !== null && p.stock !== '' && Number.isFinite(Number(p.stock));
// Read-change-write on the catalogue. fn(catalog) returns { changed, value, result }. If the owner (or another
// order) saved in between, the write is refused by the database and we retry on fresh data.
async function updateCatalog(fn) {
  for (let i = 0; i < 5; i++) {
    const [row] = await db('/rest/v1/store_data?select=value,updated_at&key=eq.products');
    const out = fn(Array.isArray(row?.value) ? row.value : []);
    if (!out.changed) return out.result;
    const saved = await db(`/rest/v1/store_data?key=eq.products&updated_at=eq.${encodeURIComponent(row.updated_at)}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({ value: out.value, updated_at: new Date().toISOString() }),
    });
    if (Array.isArray(saved) && saved.length) return out.result;
  }
  throw Object.assign(new Error('conflict'), { conflict: true });
}
// sign +1 puts units back (order cancelled / failed), -1 takes them out again.
const adjustStock = (items, sign) => updateCatalog((catalog) => {
  const next = catalog.map((p) => ({ ...p })); let changed = false;
  for (const it of items) {
    const p = next.find((x) => x.id === it.id);
    if (hasStock(p)) { p.stock = Math.max(0, Math.floor(Number(p.stock)) + sign * it.qty); changed = true; }
  }
  return { changed, value: next, result: null };
});

module.exports = { hasStock, updateCatalog, adjustStock, authReady, devMode, clientIp, sameOrigin, sign, userToken, sessionEmail, setSession, sendMail, explain, SUPABASE_URL, configured, adminReady, db, same, makeToken, isAdmin, ADMIN_PASSWORD };
