// Runs the real api/ handlers against an in-memory stand-in for Supabase.
process.env.SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_KEY = 'eyJtest';
process.env.ADMIN_PASSWORD = 'longadminpassword1'; process.env.SESSION_SECRET = 'a'.repeat(40);
process.env.ADMIN_EMAIL = 'owner@example.com';
const crypto = require('crypto');
const T = { login_attempts: [], otp_codes: [], users: [], orders: [], store_data: [] };
const PK = { otp_codes: 'email', users: 'email', store_data: 'key' }; let seq = 1000;
global.fetch = async (url, o = {}) => {
  const u = new URL(url); const t = u.pathname.split('/').pop(); const rows = T[t];
  const pass = (r) => [...u.searchParams].every(([k, v]) => {
    if (['select', 'order', 'limit', 'on_conflict'].includes(k)) return true;
    const [op, ...rest] = v.split('.'); const val = rest.join('.'); const x = String(r[k]);
    return op === 'eq' ? x === val : op === 'gte' ? x >= val : op === 'gt' ? x > val : true;
  });
  const body = o.body ? JSON.parse(o.body) : null; const prefer = (o.headers || {}).Prefer || '';
  const ok = (d, s = 200) => ({ ok: true, status: s, text: async () => (d === undefined ? '' : JSON.stringify(d)) });
  const m = o.method || 'GET';
  if (m === 'GET') return ok(rows.filter(pass));
  if (m === 'POST') {
    const pk = PK[t]; const ex = pk && rows.find((r) => r[pk] === body[pk]);
    if (ex) { if (prefer.includes('merge')) Object.assign(ex, body); return ok(undefined, 201); }
    const r = { ...body, at: new Date().toISOString(), created_at: new Date().toISOString() };
    if (t === 'orders') Object.assign(r, { no: ++seq, status: 'placed' });
    if (t === 'users') Object.assign(r, { name: '', wishlist: [] });
    rows.push(r); return prefer.includes('representation') ? ok([r], 201) : ok(undefined, 201);
  }
  if (m === 'PATCH') { rows.filter(pass).forEach((r) => Object.assign(r, body)); return ok(undefined, 204); }
  if (m === 'DELETE') { const hit = rows.filter(pass); T[t] = rows.filter((r) => !hit.includes(r)); return ok(prefer.includes('representation') ? hit : undefined); }
};
const call = async (h, method, body, cookie, extra = {}) => {
  const out = { headers: {} };
  const res = { setHeader: (k, v) => { out.headers[k] = v; }, status(c) { out.status = c; return this; }, json(d) { out.body = d; return this; } };
  await require(`../api/${h}.js`)({ method, body, headers: { host: 'localhost', cookie: cookie || '', ...extra } }, res);
  return out;
};
const A = require('assert'); let n = 0; const t = (name) => console.log(`ok ${++n} ${name}`);
const PW = 'longadminpassword1';
(async () => {
  T.store_data.push({ key: 'products', value: [{ id: 'p1', name: 'iPhone', price: 50000, storage: '256GB', color: 'Black' }] });
  const email = 'Amrit@Example.com';
  let r = await call('otp', 'POST', { action: 'send', email: 'bad' }); A.equal(r.status, 400); t('rejects bad email');
  r = await call('otp', 'POST', { action: 'send', email }); A.equal(r.status, 200); const code = r.body.devCode; A.match(code, /^\d{6}$/); t('sends code (dev mode shows it)');
  A.ok(!JSON.stringify(T.otp_codes).includes(code)); t('code stored hashed, not plain');
  r = await call('otp', 'POST', { action: 'send', email }); A.equal(r.status, 429); t('resend within a minute blocked');
  r = await call('otp', 'POST', { action: 'verify', email, code: code === '000000' ? '111111' : '000000' }); A.equal(r.status, 401); t('wrong code rejected');
  r = await call('otp', 'POST', { action: 'verify', email, code }); A.equal(r.status, 200); A.equal(r.body.user.email, 'amrit@example.com');
  const cookie = r.headers['Set-Cookie'].split(';')[0]; A.match(r.headers['Set-Cookie'], /HttpOnly/); t('correct code signs in (HttpOnly cookie)');
  r = await call('otp', 'POST', { action: 'verify', email, code }); A.equal(r.status, 401); t('code cannot be reused');
  r = await call('me', 'GET', null, cookie); A.equal(r.body.user.email, 'amrit@example.com'); t('/me returns user');
  r = await call('me', 'GET', null, cookie.slice(0, -3) + 'abc'); A.equal(r.body.user, null); t('tampered cookie rejected');
  r = await call('me', 'POST', { name: 'Amrit', wishlist: ['p1', 'p1', 5] }, cookie); A.deepEqual(r.body.user.wishlist, ['p1']); A.equal(r.body.user.name, 'Amrit'); t('name + wishlist saved');
  r = await call('orders', 'POST', { items: [{ id: 'p1', qty: 2 }, { id: 'nope', qty: 1 }, { id: 'p1', qty: 99 }] }, cookie); A.equal(r.body.order.total, 100000); A.equal(r.body.order.no, 1001); t('order priced by server, bad items ignored');
  r = await call('orders', 'POST', { items: [{ id: 'p1', qty: 1, price: 1 }] }); A.equal(r.status, 401); t('order needs sign-in');
  r = await call('orders', 'GET', null, cookie); A.equal(r.body.orders.length, 1); t('order history');
  r = await call('orders', 'POST', { items: [{ id: 'p1', qty: 1 }] }, cookie, { origin: 'https://evil.com' }); A.equal(r.status, 403); t('cross-site request blocked');
  r = await call('login', 'POST', { action: 'send', password: 'wrong' }); A.equal(r.status, 401); t('admin: wrong password gets no code');
  r = await call('login', 'POST', { action: 'send', password: PW }); A.equal(r.status, 200); const acode = r.body.devCode; A.match(acode, /^\d{6}$/); t('admin: code sent to owner email');
  r = await call('login', 'POST', { password: PW, code: acode === '000000' ? '111111' : '000000' }); A.equal(r.status, 401); t('admin: wrong code rejected');
  r = await call('login', 'POST', { password: 'wrong', code: acode }); A.equal(r.status, 401); t('admin: right code, wrong password');
  r = await call('login', 'POST', { password: PW, code: acode, remember: true }); A.equal(r.status, 200); const token = r.body.token; const device = r.body.device; A.ok(device); t('admin: password + emailed code works');
  r = await call('login', 'POST', { password: PW, code: acode }); A.equal(r.status, 401); t('admin: code cannot be reused');
  r = await call('login', 'POST', { action: 'send', password: PW, device }); A.ok(r.body.token); t('admin: remembered device skips the code');
  r = await call('login', 'POST', { action: 'send', password: 'wrong', device }); A.equal(r.status, 401); t('admin: remembered device still needs the password');
  r = await call('login', 'POST', { action: 'send', password: PW, device: device.slice(0, -2) + 'xx' }); A.ok(!r.body.token); t('admin: forged device token does not work');
  const auth = { authorization: `Bearer ${token}` };
  r = await call('admin-orders', 'POST', { action: 'list' }); A.equal(r.status, 401); t('admin orders need token');
  r = await call('admin-orders', 'POST', { action: 'list' }, '', auth); A.equal(r.body.orders.length, 1); t('admin lists orders');
  r = await call('admin-orders', 'POST', { action: 'status', id: 1001, status: 'shipped' }, '', auth); A.equal(r.status, 200);
  r = await call('orders', 'GET', null, cookie); A.equal(r.body.orders[0].status, 'shipped'); t('status change reaches customer');
  r = await call('me', 'POST', { delete: true }, cookie); A.equal(r.body.user, null); A.equal(T.users.length, 0); A.equal(T.orders.length, 1); t('delete account keeps order records');
  console.log(`\nall ${n} checks passed`);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
