const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const UPLOADS = path.join(DATA, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });
const db = new DatabaseSync(path.join(DATA, 'onebazaar.db'));
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, phone TEXT DEFAULT '',
  pass TEXT NOT NULL, city TEXT DEFAULT '', about TEXT DEFAULT '', business TEXT DEFAULT '', is_admin INTEGER DEFAULT 0, verified INTEGER DEFAULT 0,
  created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS listings(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL, type TEXT NOT NULL, city TEXT NOT NULL, locality TEXT DEFAULT '',
  price INTEGER, was_price INTEGER, unit TEXT DEFAULT '', phone TEXT DEFAULT '', images TEXT DEFAULT '[]',
  status TEXT DEFAULT 'active', featured INTEGER DEFAULT 0, views INTEGER DEFAULT 0, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS li_browse ON listings(status, category, city, created);
CREATE TABLE IF NOT EXISTS saved(user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, listing_id INTEGER REFERENCES listings(id) ON DELETE CASCADE, PRIMARY KEY(user_id,listing_id));
CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY, listing_id INTEGER REFERENCES listings(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), body TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(listing_id,user_id));
CREATE TABLE IF NOT EXISTS inquiries(id INTEGER PRIMARY KEY, listing_id INTEGER REFERENCES listings(id) ON DELETE CASCADE, from_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL, phone TEXT DEFAULT '', wanted_date TEXT DEFAULT '', created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS contacts(id INTEGER PRIMARY KEY, name TEXT, email TEXT, message TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
`);

// Migrations are additive only: no table or column is dropped or renamed.
const LISTING_DAYS = 60;
const MIGRATIONS = [`
ALTER TABLE users ADD COLUMN email_verified INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN suspended INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN last_seen TEXT DEFAULT '';
ALTER TABLE listings ADD COLUMN specs TEXT DEFAULT '{}';
ALTER TABLE listings ADD COLUMN expires INTEGER DEFAULT 0;
ALTER TABLE listings ADD COLUMN whatsapp INTEGER DEFAULT 0;
ALTER TABLE reviews ADD COLUMN hidden INTEGER DEFAULT 0;
UPDATE listings SET expires=(CAST(strftime('%s','now') AS INTEGER)+${LISTING_DAYS}*86400)*1000;
CREATE TABLE tokens(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE reports(id INTEGER PRIMARY KEY, listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL, details TEXT DEFAULT '', status TEXT DEFAULT 'open', created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(listing_id,user_id));
CREATE TABLE verify_requests(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, details TEXT NOT NULL,
  status TEXT DEFAULT 'pending', note TEXT DEFAULT '', created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE saved_searches(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, query TEXT NOT NULL,
  created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id,query));
CREATE TABLE notices(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, href TEXT NOT NULL,
  seen INTEGER DEFAULT 0, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX li_owner ON listings(user_id);
CREATE INDEX li_price ON listings(status, city, price);
CREATE INDEX rv_listing ON reviews(listing_id);
CREATE INDEX nt_user ON notices(user_id, seen);
`];
let version = db.prepare('PRAGMA user_version').get().user_version;
if (version < MIGRATIONS.length) {
  // Snapshot an existing database before changing it
  if (db.prepare('SELECT COUNT(*) n FROM users').get().n) {
    const file = path.join(DATA, `backup-before-v${MIGRATIONS.length}-${Date.now()}.db`);
    db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
    console.log('Database backed up to', file);
  }
  for (; version < MIGRATIONS.length; version++) {
    db.exec('BEGIN');
    try { db.exec(MIGRATIONS[version]); db.exec(`PRAGMA user_version=${version + 1}`); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
}

const all = (s, ...a) => db.prepare(s).all(...a);
const one = (s, ...a) => db.prepare(s).get(...a);
const run = (s, ...a) => db.prepare(s).run(...a);
const setting = (key, fallback='') => one('SELECT value FROM settings WHERE key=?', key)?.value ?? fallback;
const setSetting = (key, value) => run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, value);
const notify = (userId, text, href) => run('INSERT INTO notices(user_id,text,href) VALUES(?,?,?)', userId, text, href);
module.exports = { db, UPLOADS, LISTING_DAYS, all, one, run, setting, setSetting, notify };
