// VK Mobile Store (India) — Product Catalog, Currencies, Categories, Reviews & Data
// Loaded as a classic <script> so the site also works when index.html is opened straight from disk (file://).
// NOTE: phone, WhatsApp, GSTIN, address and reviews below are SAMPLE values — replace them with real ones.

// Exchange rates are NOT stored here — app.js fetches live rates (INR -> X) at runtime.
const CURRENCIES = {
  INR: { symbol: '₹', label: 'INR (₹)' },
  USD: { symbol: '$', label: 'USD ($)' },
  SGD: { symbol: 'S$', label: 'SGD (S$)' },
  AED: { symbol: 'AED ', label: 'AED' },
  EUR: { symbol: '€', label: 'EUR (€)' },
  GBP: { symbol: '£', label: 'GBP (£)' },
};

const DEFAULT_STORE_SETTINGS = {
  name: 'VK MOBILE STORE',
  city: 'Amritsar',
  address: 'SHOP NO 9B, PARKASH MARKET, Opp. Railway Station Road, INA Colony, Amritsar, Punjab 143001',
  mapsUrl: 'https://maps.app.goo.gl/uekZfFJT91yHDvix9',
  heroSeconds: 5,
  hours: 'Daily, 10:00 AM – 10:00 PM',
  phone: '+91 98765 43210',
  whatsapp: '919876543210',
  gstin: '29AABCV1234K1Z5',
  mapPin: '', // exact "latitude, longitude" of the shop
};

const HERO_SLIDES = [
  {
    id: 'iphone-duo',
    badge: 'Flagship Bundle',
    title: 'iPhone Duo',
    tagline: 'Two powerhouse devices, one seamless ecosystem.',
    priceInr: 169990,
    tag: 'New Arrival',
    image: '📱',
    specs: ['A19 Pro Chip', 'Dual eSIM + 5G', '2-Year VK Warranty'],
  },
  {
    id: 'iphone-18-pro',
    badge: 'Pro Performance',
    title: 'iPhone 18 Pro',
    tagline: 'Titanium precision. Next-gen ProRAW camera system.',
    priceInr: 129900,
    tag: 'New',
    image: '📱',
    specs: ['6.3" ProMotion 120Hz', '256GB – 1TB', 'A20 Pro Silicon'],
  },
  {
    id: 'iphone-18-pro-max',
    badge: 'Ultimate Flagship',
    title: 'iPhone 18 Pro Max',
    tagline: 'Our largest, longest-lasting Pro display ever.',
    priceInr: 149900,
    tag: 'Best Seller',
    image: '📱',
    specs: ['6.9" ProMotion 120Hz', '5x Tetraprism Zoom', 'All-Day Battery'],
  },
  {
    id: 'galaxy-z-fold-7',
    badge: 'Foldable Innovation',
    title: 'Samsung Galaxy Z Fold 7',
    tagline: 'Pocket-sized phone. Tablet-sized productivity.',
    priceInr: 139999,
    tag: 'Best Foldable',
    image: '📲',
    specs: ['7.6" Dynamic AMOLED 2X', 'Snapdragon Elite', 'Ultra-Thin Hinge'],
  },
  {
    id: 'galaxy-s26-ultra',
    badge: 'AI Camera King',
    title: 'Samsung Galaxy S26 Ultra',
    tagline: '200MP clarity with built-in S Pen precision.',
    priceInr: 124999,
    tag: 'AI Flagship',
    image: '📱',
    specs: ['200MP Quad Telephoto', 'Galaxy AI Suite', 'Titanium Frame'],
  },
  {
    id: 'iphone-17-pro-max',
    badge: 'Customer Favorite',
    title: 'iPhone 17 Pro Max',
    tagline: 'Pro-grade video, titanium build, unbeatable value.',
    priceInr: 134900,
    tag: 'Popular',
    image: '📱',
    specs: ['6.9" Super Retina XDR', '4K 120fps Dolby Vision', 'USB-C 10Gbps'],
  },
  {
    id: 'macbook-air-m4',
    badge: 'Featherlight Power',
    title: 'MacBook Air M4',
    tagline: 'Silent fanless speed with 18-hour battery life.',
    priceInr: 99900,
    tag: 'M4 Silicon',
    image: '💻',
    specs: ['Apple M4 10-Core', '16GB Unified RAM', 'Liquid Retina Display'],
  },
];

const SERVICES = [
  { icon: '✨', title: 'New Phones', desc: 'Brand new sealed Apple & Android flagships with official India warranty.', target: 'buy.html' },
  { icon: '♻️', title: 'Refurbished Phones', desc: '70-point tested pre-owned iPhones with 90%+ battery health.', target: 'buy.html?cat=used' },
  { icon: '💸', title: 'Buy Back', desc: 'Sell your current device to us — get a quote on WhatsApp or in store and be paid via UPI.', target: 'sell.html' },
  { icon: '🛠️', title: 'Repair Services', desc: 'Same-day screen, battery & board repairs by certified technicians.', target: 'repair.html' },
  { icon: '🎧', title: 'Accessories', desc: 'MagSafe cases, GaN chargers, tempered glass & audio gear.', target: 'buy.html?cat=accessories#new-arrivals' },
  { icon: '🏢', title: 'Corporate Services', desc: 'GST billing, bulk device provisioning & enterprise trade-ins.', target: 'contact.html' },
  { icon: '💳', title: 'No-Cost EMI', desc: 'Split into 0% EMI via UPI, Credit Cards, Bajaj Finserv & ZestMoney.', target: '#most-selling' },
];

const DEFAULT_PRODUCTS = [
  { id: 'p1', name: 'iPhone 18 Pro', category: 'new-iphones', brand: 'Apple', price: 129900, condition: 'Brand New', battery: '100%', storage: '256GB', color: 'Desert Titanium', badge: 'New', stock: 4, sections: ['new-arrivals'] },
  { id: 'p2', name: 'iPhone 18 Pro Max', category: 'new-iphones', brand: 'Apple', price: 149900, condition: 'Brand New', battery: '100%', storage: '256GB', color: 'Natural Titanium', badge: 'Hot', stock: 3, sections: ['new-arrivals'] },
  { id: 'p3', name: 'iPhone Duo', category: 'new-iphones', brand: 'Apple', price: 169990, condition: 'Brand New', battery: '100%', storage: '256GB', color: 'Black Titanium', badge: 'Bundle', stock: 2, sections: ['new-arrivals'] },
  { id: 'p4', name: 'Apple iPhone 17e', category: 'new-iphones', brand: 'Apple', price: 69900, condition: 'Brand New', battery: '100%', storage: '128GB', color: 'Midnight', badge: 'Value', stock: 6, sections: ['new-arrivals'] },
  { id: 'p5', name: 'iPhone 17 Pro Max', category: 'new-iphones', brand: 'Apple', price: 134900, condition: 'Brand New', battery: '100%', storage: '256GB', color: 'Natural Titanium', badge: 'Best Seller', stock: 5, sections: ['new-arrivals', 'most-selling'] },
  { id: 'p6', name: 'iPhone 17 Pro', category: 'new-iphones', brand: 'Apple', price: 114900, condition: 'Brand New', battery: '100%', storage: '256GB', color: 'White Titanium', badge: 'Popular', stock: 5, sections: ['new-arrivals', 'most-selling'] },
  { id: 'p7', name: 'Samsung Galaxy Z Fold 7', category: 'android', brand: 'Samsung', price: 139999, condition: 'Brand New', battery: '100%', storage: '512GB', color: 'Crafted Black', badge: 'Foldable', stock: 2, sections: ['new-arrivals', 'most-selling'] },
  { id: 'p8', name: 'Samsung Galaxy S26 Ultra', category: 'android', brand: 'Samsung', price: 124999, condition: 'Brand New', battery: '100%', storage: '256GB', color: 'Titanium Gray', badge: 'AI Flagship', stock: 4, sections: ['new-arrivals', 'most-selling'] },
  { id: 'p9', name: 'Infinix GT 30 Pro', category: 'android', brand: 'Infinix', price: 29999, condition: 'Brand New', battery: '100%', storage: '256GB', color: 'Cyber Mecha', badge: 'Gaming', stock: 8, sections: ['new-arrivals', 'most-selling'] },
  { id: 'p10', name: 'MacBook Air M4', category: 'macbooks', brand: 'Apple', price: 99900, condition: 'Brand New', battery: '100%', storage: '256GB SSD', color: 'Starlight', badge: 'M4 Chip', stock: 3, sections: ['new-arrivals', 'most-selling'] },
  { id: 'p11', name: 'Used iPhone 15 Pro Max', category: 'used-iphones', brand: 'Apple', price: 79990, condition: 'Refurbished · 99%', battery: '95%+', storage: '256GB', color: 'Blue Titanium', badge: 'Grade A+', stock: 2, sections: ['new-arrivals', 'most-selling', 'used-iphones'] },
  { id: 'p12', name: 'Used iPhone 14 Pro Max', category: 'used-iphones', brand: 'Apple', price: 62990, condition: 'Refurbished · 98%', battery: '92%+', storage: '256GB', color: 'Deep Purple', badge: 'Grade A+', stock: 1, sections: ['used-iphones'] },
  { id: 'p13', name: 'Used iPhone 15', category: 'used-iphones', brand: 'Apple', price: 51990, condition: 'Refurbished · 99%', battery: '96%+', storage: '128GB', color: 'Pink', badge: 'Grade A+', stock: 3, sections: ['used-iphones'] },
  { id: 'p14', name: 'Used iPhone 14 Pro', category: 'used-iphones', brand: 'Apple', price: 54990, condition: 'Refurbished · 97%', battery: '91%+', storage: '128GB', color: 'Space Black', badge: 'Grade A', stock: 2, sections: ['used-iphones'] },
  { id: 'p15', name: 'Used iPhone 13', category: 'used-iphones', brand: 'Apple', price: 34990, condition: 'Refurbished · 95%', battery: '90%+', storage: '128GB', color: 'Midnight', badge: 'Budget Pick', stock: 5, sections: ['used-iphones'] },
  { id: 'p16', name: 'Refurbished Lenovo ThinkPad T490', category: 'laptops', brand: 'Lenovo', price: 32990, condition: 'Refurbished · Grade A', battery: '90%+', storage: '512GB SSD', color: 'Matte Black', badge: 'Business', stock: 2, sections: ['new-arrivals', 'laptops'] },
  { id: 'p17', name: 'Refurbished HP ProBook 440 G6', category: 'laptops', brand: 'HP', price: 28990, condition: 'Refurbished · Grade A', battery: '88%+', storage: '256GB SSD', color: 'Silver', badge: 'Value', stock: 3, sections: ['new-arrivals', 'laptops'] },
  { id: 'p18', name: 'Refurbished Lenovo X1 Carbon', category: 'laptops', brand: 'Lenovo', price: 34990, condition: 'Refurbished · Grade A', battery: '90%+', storage: '512GB SSD', color: 'Carbon Black', badge: 'Ultralight', stock: 2, sections: ['new-arrivals', 'laptops'] },
  { id: 'p19', name: 'Refurbished Lenovo ThinkPad L14', category: 'laptops', brand: 'Lenovo', price: 26990, condition: 'Refurbished · Grade A', battery: '89%+', storage: '256GB SSD', color: 'Black', badge: 'Student Pick', stock: 4, sections: ['new-arrivals', 'laptops'] },
  { id: 'p20', name: 'Refurbished Dell Latitude 7480', category: 'laptops', brand: 'Dell', price: 19990, condition: 'Refurbished · Grade A', battery: '88%+', storage: '256GB SSD', color: 'Black', badge: 'Under ₹20K', stock: 6, sections: ['new-arrivals', 'laptops'] },
  { id: 'p21', name: 'iPad Air M3 11"', category: 'ipads', brand: 'Apple', price: 59900, condition: 'Brand New', battery: '100%', storage: '128GB', color: 'Space Gray', badge: 'New', stock: 5, sections: [] },
  { id: 'p22', name: 'MagSafe 65W GaN Fast Kit', category: 'accessories', brand: 'VK Gear', price: 2499, condition: 'Brand New', battery: '—', storage: 'USB-C + MagSafe', color: 'Matte White', badge: '70% Off', stock: 25, sections: [] },
];

const CATEGORIES = [
  { id: 'used-iphones', label: 'USED IPHONES', icon: '📱' },
  { id: 'new-iphones', label: 'NEW IPHONES', icon: '✨' },
  { id: 'android', label: 'ANDROID', icon: '🤖' },
  { id: 'ipads', label: 'IPADS', icon: '📲' },
  { id: 'laptops', label: 'LAPTOPS', icon: '💻' },
  { id: 'macbooks', label: 'MACBOOKS', icon: '🖥️' },
  { id: 'accessories', label: 'ACCESSORIES', icon: '🎧', note: 'Up to 70% Off' },
];

const VALUE_PROPS = [
  { icon: '🔍', title: 'Carefully Selected Devices', desc: 'Every refurbished unit passes a strict 70-point hardware & diagnostic inspection.' },
  { icon: '💎', title: 'Clear & Simple Pricing', desc: 'Transparent GST-inclusive prices with zero hidden fees and 0% EMI breakdown.' },
  { icon: '🛡️', title: 'Confidence After Purchase', desc: 'Up to 12 months VK Mobile Store warranty and hassle-free 7-day replacement.' },
  { icon: '⚡', title: 'Phone Repair Support', desc: 'Express in-house repairs for screens, batteries, Face ID, and water damage.' },
  { icon: '🔄', title: 'Trade-In Made Simple', desc: 'Bring your phone in, get a fair quote from our team, and upgrade on the spot.' },
  { icon: '🛍️', title: 'Pan-India & Local Delivery', desc: 'Same-day store pickup, insured delivery, UPI, Razorpay & No-Cost EMI.' },
];

const FAQS = [
  {
    q: 'Are your refurbished iPhones original and unlocked for Indian SIMs?',
    a: 'Yes! Every pre-owned and refurbished device at VK Mobile Store is 100% original, carrier-unlocked for Jio/Airtel/Vi 5G, iCloud-clean, and verified through a 70-point diagnostic test.',
  },
  {
    q: 'What payment methods and EMI plans do you accept?',
    a: 'We accept UPI (GPay, PhonePe, Paytm), NetBanking, Credit/Debit Cards, Cash in-store, and 0% No-Cost EMI across major Indian banks.',
  },
  {
    q: 'How does the Trade-In / Buy Back program work?',
    a: 'Message us on WhatsApp or visit the store — our team inspects your device and gives you a quote. Get paid via UPI immediately or offset the price of your new phone.',
  },
  {
    q: 'Do you provide GST invoices for corporate or business orders?',
    a: 'Yes, we provide full GST tax invoices on all new & refurbished devices for businesses and professionals.',
  },
  {
    q: 'How fast are repair services?',
    a: 'Most screen replacements and battery swaps are completed within 30 to 60 minutes while you wait in-store.',
  },
];

// Live Google reviews (reviews.html). Fill in both to switch them on — see README.txt.
const GOOGLE_REVIEWS = {
  apiKey: '',   // Google Maps API key, restricted to your website address
  placeId: '',  // your shop's Place ID (starts with "ChIJ")
};

window.VK_DATA = {
  CURRENCIES, DEFAULT_STORE_SETTINGS, HERO_SLIDES, SERVICES, DEFAULT_PRODUCTS,
  CATEGORIES, VALUE_PROPS, FAQS, GOOGLE_REVIEWS,
};

window.VK_FACTORY = JSON.parse(JSON.stringify({ products: DEFAULT_PRODUCTS, slides: HERO_SLIDES }));
