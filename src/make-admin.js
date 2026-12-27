// Usage: npm run make-admin -- you@example.com
const { db } = require('./db');
const r = db.prepare('UPDATE users SET is_admin=1 WHERE email=?').run(String(process.argv[2]||'').toLowerCase());
console.log(r.changes ? 'Admin access granted.' : 'No account with that email. Register first.');
