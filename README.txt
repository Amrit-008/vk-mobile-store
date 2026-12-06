VK Mobile Store website
Deploy this whole folder to Vercel. The home page is index.html.

BEFORE GOING LIVE (edit data.js)
1. DEFAULT_STORE_SETTINGS: put your real whatsapp number (country code, digits only, e.g. 9198xxxxxxxx),
   phone, address and GSTIN. The values there now are samples.
   After the database is set up, you can change these in Admin > Store Settings instead.
2. contact.html: the small map is a sample location; replace the iframe address with your shop's.

GOOGLE REVIEWS
1. Create a Google Business Profile for the shop if you do not have one.
2. In Google Cloud Console: create a project, turn on billing, enable "Maps JavaScript API" and "Places API (New)".
3. Create an API key. Restrict it to your website address and to those two APIs. Set a quota or budget alert.
4. Find your Place ID with Google's "Place ID Finder".
5. Put both into GOOGLE_REVIEWS in data.js.
Google returns only a few reviews (up to 5). Check Google's current pricing before switching on.

PHOTOS ON THE SELL PAGE
A WhatsApp link can only pre-fill text. Customers share the 4 photos in a second step (share menu,
which needs https), or attach them in the chat.

DATABASE AND ADMIN SETUP
1. Create a project at supabase.com. Open SQL Editor, paste setup.sql, run it.
2. In Vercel: import this folder as a project (framework preset: Other, no build command).
3. Vercel > Settings > Environment Variables, add:
   SUPABASE_URL          Supabase project URL
   SUPABASE_SERVICE_KEY  the secret / service_role key (never put it in any website file)
   ADMIN_PASSWORD        your own long password, at least 10 characters
   SESSION_SECRET        random text, at least 32 characters
4. Redeploy. Open yoursite/#vk-admin and log in.
5. Store Settings > Map pin: in Google Maps, long-press your shop and copy the two numbers shown.
Do not upload your passwords to GitHub. Admin does not work when opening the files from your computer.

CUSTOMER SIGN-IN (EMAIL CODE)
1. Run setup.sql again in Supabase (it adds the users and otp_codes tables; safe to re-run).
2. Create an account at resend.com, add and verify your domain, create an API key.
3. In Vercel > Environment Variables add:
   RESEND_API_KEY   the Resend key
   MAIL_FROM        e.g.  VK Mobile Store <login@yourdomain.com>   (must be on your verified domain)
   (SESSION_SECRET from the admin setup is reused; it must be 32+ characters.)
4. Redeploy. Without RESEND_API_KEY, sign-in works only when testing locally (the code is shown on screen);
   on the live site it says email is not set up.

ADMIN LOGIN
Admin opens with ADMIN_PASSWORD only (set in Vercel; use 16+ characters). To change it, edit ADMIN_PASSWORD in Vercel and redeploy.
After 8 wrong tries from one device, login is blocked for 30 seconds.

SENDING EMAIL (customer sign-in codes only) - pick ONE
A. Free, no domain needed: send from your own Gmail
   1. Use a Gmail account for the shop. Turn on 2-Step Verification: myaccount.google.com > Security.
   2. Open myaccount.google.com/apppasswords, create an app password named "VK store", copy the 16 letters.
   3. In Vercel add  GMAIL_USER  (the Gmail address)  and  GMAIL_APP_PASSWORD  (the 16 letters). Redeploy.
   Limit: about 500 emails a day. Emails show your Gmail address as the sender.
B. Later, with your own domain: Resend (RESEND_API_KEY + MAIL_FROM, see CUSTOMER SIGN-IN above).

ORDERS
Signed-in customers get their order saved (and see it under Account > My orders). Owner: Admin > Orders.
Prices are always taken from the database catalogue, so add your products in Admin (not just data.js)
before launch; until then orders are still sent on WhatsApp but not saved.

PRIVACY PAGE
Open privacy.html and fill in every [bracketed] part. Have a lawyer read it before going live.

STOCK
Every product has a "Stock (units in hand)" number (Admin > Add / Edit). Customers see In stock / Only N left / Out of stock.
Orders placed by signed-in customers take their units out of stock automatically; cancelling an order in Admin > Orders puts them back.
Orders sent on WhatsApp without signing in do not change stock; edit the number by hand for those sales.
