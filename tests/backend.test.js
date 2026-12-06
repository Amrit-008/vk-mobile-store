// Runs the real api/ handlers against an in-memory stand-in for Supabase.
process.env.SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_KEY = 'eyJtest';
process.env.ADMIN_PASSWORD = 'longadminpassword1'; process.env.SESSION_SECRET = 'a'.repeat(40);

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
  if (m === 'PATCH') { const hit = rows.filter(pass); hit.forEach((r) => Object.assign(r, body)); return prefer.includes('representation') ? ok(hit) : ok(undefined, 204); }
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
  T.store_data[0].value.push({ id: 'p2', name: 'Case', category: 'accessories', price: 500, storage: 'x', stock: 2 }, { id: 'p3', name: 'Gone', price: 900, stock: 0 });
  r = await call('orders', 'POST', { items: [{ id: 'p2', qty: 5 }, { id: 'p3', qty: 1 }] }, cookie); A.equal(r.body.order.items.length, 1); A.equal(r.body.order.items[0].qty, 2); A.equal(r.body.order.items[0].storage, ''); A.equal(r.body.order.total, 1000); t('order capped by stock, sold-out skipped, no storage on accessories');
  A.equal(T.store_data[0].value.find((x) => x.id === 'p2').stock, 0); t('order takes the units out of stock');
  r = await call('orders', 'POST', { items: [{ id: 'p2', qty: 1 }] }, cookie); A.equal(r.status, 400); t('second customer cannot buy the last units');
  T.orders.pop(); T.store_data[0].value.find((x) => x.id === 'p2').stock = 0;
  r = await call('orders', 'POST', { items: [{ id: 'p1', qty: 1, price: 1 }] }); A.equal(r.status, 401); t('order needs sign-in');
  r = await call('orders', 'GET', null, cookie); A.equal(r.body.orders.length, 1); t('order history');
  r = await call('orders', 'POST', { items: [{ id: 'p1', qty: 1 }] }, cookie, { origin: 'https://evil.com' }); A.equal(r.status, 403); t('cross-site request blocked');
  r = await call('login', 'POST', { password: 'wrong' }); A.equal(r.status, 401); t('admin: wrong password rejected');
  r = await call('login', 'POST', { password: PW }); A.equal(r.status, 200); const token = r.body.token; A.ok(token); t('admin: password logs in');
  for (let i = 0; i < 8; i++) await call('login', 'POST', { password: 'wrong' });
  r = await call('login', 'POST', { password: 'wrong' }); A.equal(r.status, 429); t('admin: 9 wrong tries in 30 seconds are blocked');
  r = await call('login', 'POST', { password: PW }); A.equal(r.status, 429); t('admin: even the right password waits during the block');
  const auth = { authorization: `Bearer ${token}` };
  r = await call('admin-orders', 'POST', { action: 'list' }); A.equal(r.status, 401); t('admin orders need token');
  r = await call('admin-orders', 'POST', { action: 'list' }, '', auth); A.equal(r.body.orders.length, 1); t('admin lists orders');
  r = await call('admin-orders', 'POST', { action: 'status', id: 1001, status: 'shipped' }, '', auth); A.equal(r.status, 200);
  r = await call('orders', 'GET', null, cookie); A.equal(r.body.orders[0].status, 'shipped'); t('status change reaches customer');
  T.orders.push({ no: 5000, items: [{ id: 'p2', qty: 2 }], status: 'placed', total: 1000, user_email: 'x', created_at: new Date().toISOString() });
  r = await call('admin-orders', 'POST', { action: 'status', id: 5000, status: 'cancelled' }, '', auth); A.equal(r.status, 200); A.equal(T.store_data[0].value.find((x) => x.id === 'p2').stock, 2); t('cancelling an order puts stock back');
  r = await call('admin-orders', 'POST', { action: 'status', id: 5000, status: 'cancelled' }, '', auth); A.equal(T.store_data[0].value.find((x) => x.id === 'p2').stock, 2); t('cancelling twice does not add stock twice');
  T.orders.pop();
  const good = { id: 'a', name: 'X', category: 'android', price: 100, stock: 3 };
  for (const [label, bad] of [['negative price', { price: -5 }], ['fractional stock', { stock: 1.5 }], ['negative stock', { stock: -1 }], ['unknown category', { category: 'cars' }], ['no name', { name: '' }]]) {
    r = await call('data', 'POST', { key: 'products', value: [{ ...good, ...bad }] }, '', auth); A.equal(r.status, 400); t(`server refuses ${label}`);
  }
  r = await call('data', 'POST', { key: 'products', value: [good, { ...good }] }, '', auth); A.equal(r.status, 400); t('server refuses duplicate ids');
  r = await call('data', 'POST', { key: 'products', value: [good] }, '', auth); A.equal(r.status, 200); t('server accepts a good product');
  r = await call('me', 'POST', { delete: true }, cookie); A.equal(r.body.user, null); A.equal(T.users.length, 0); A.equal(T.orders.length, 1); t('delete account keeps order records');
  console.log(`\nall ${n} checks passed`);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
