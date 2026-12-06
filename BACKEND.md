# VK Mobile Store - backend guide

The backend is the `api/` folder. Vercel runs each file as a small function when the website calls it,
and Supabase stores the data. There is no server to rent or look after.

## Files
| File | What it does |
|---|---|
| `api/_lib.js` | Shared code: database calls, signed sessions, admin two-step check, email sending |
| `api/data.js` | Public catalogue (products, top cards, store settings). Owner saves changes here |
| `api/login.js` | Owner login: password + authenticator code, rate limited |
| `api/upload.js` | Owner photo upload to Supabase Storage |
| `api/otp.js` | Customer sign-in: send / verify an email code, sign out |
| `api/me.js` | Customer profile: name, synced wishlist, delete account |
| `api/orders.js` | Customer orders: place and list (prices come from the database) |
| `api/admin-orders.js` | Owner: list all orders, change status |
| `setup.sql` | Creates every table. Run in Supabase > SQL Editor (safe to re-run) |
| `make-2fa-secret.js` | Makes the admin two-step key |
| `vercel.json` | Security headers |
| `tests/backend.test.js` | 22 automatic checks. Run `npm test` |

## Settings (Vercel > Environment Variables)
See `.env.example`. All of these are needed: SUPABASE_URL, SUPABASE_SERVICE_KEY, ADMIN_PASSWORD,
ADMIN_TOTP_SECRET, SESSION_SECRET, RESEND_API_KEY, MAIL_FROM.

## Set up, in order
1. Supabase: create a project, open SQL Editor, paste all of `setup.sql`, run.
2. Computer: `node make-2fa-secret.js`, copy the key.
3. Vercel: import the folder (preset "Other", no build command), add the settings above, deploy.
4. Phone: add the key to an authenticator app ("Enter a setup key").
5. Open `yoursite/#vk-admin`, log in, add your products (orders are saved only for products in the database).
6. Resend: add and verify your domain, then create the API key.

## What the API protects against
- Passwords and codes are checked only on the server. Sign-in codes are stored hashed, expire in 10 minutes, work once.
- Wrong guesses are limited per email and per device. Code requests are limited per hour.
- Sessions are in a cookie that scripts cannot read (HttpOnly, Secure, SameSite). Requests from other websites are refused.
- The database key never reaches the browser, and tables allow no public access.
- A customer cannot set their own prices. The server reads them from the catalogue.

## Not included yet
Online payments (Razorpay), automatic order emails to the customer, and stock counts.
