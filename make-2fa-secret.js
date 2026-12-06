// Run once on your computer:  node make-2fa-secret.js
// Prints a secret for the ADMIN_TOTP_SECRET setting, and the key to type into your authenticator app.
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const bytes = require('crypto').randomBytes(20);
let bits = ''; for (const b of bytes) bits += b.toString(2).padStart(8, '0');
let secret = ''; for (let i = 0; i < bits.length; i += 5) secret += A[parseInt(bits.slice(i, i + 5), 2)];
console.log('\nADMIN_TOTP_SECRET =', secret);
console.log('\nIn Google Authenticator / Microsoft Authenticator / Authy / 2FAS choose "Enter a setup key":');
console.log('  Account: VK Mobile Store    Key:', secret, '   Type: time based');
console.log('\nOr open this link on your phone: otpauth://totp/VK%20Mobile%20Store:owner?secret=' + secret + '&issuer=VK%20Mobile%20Store\n');
