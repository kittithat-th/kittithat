// Personal Web — Express server with sign-up, login and a dashboard.
// Storage: PostgreSQL (e.g. a free Neon database) via DATABASE_URL. Passwords hashed with bcrypt.
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

const PORT = process.env.PORT || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
// Set ALLOW_SIGNUP=false after creating your own account to stop strangers signing up.
const ALLOW_SIGNUP = process.env.ALLOW_SIGNUP !== 'false';
if (!process.env.DATABASE_URL) { console.error('Missing DATABASE_URL'); process.exit(1); }
if (!process.env.SESSION_SECRET) { console.error('Missing SESSION_SECRET'); process.exit(1); }

const needsSsl = !/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: needsSsl ? { rejectUnauthorized: false } : false });
const q = async (sql, params) => (await pool.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_login_at TIMESTAMPTZ
    );
    CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users (lower(username));
    CREATE TABLE IF NOT EXISTS notes (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      done BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

// Wrap async handlers so errors become 500s instead of crashes.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const app = express();
if (IS_PROD) app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { 'script-src': ["'self'"] } } }));
app.use(express.json({ limit: '20kb' }));
app.use(session({
  store: new PgStore({ pool, createTableIfMissing: true }),
  name: 'pw.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: IS_PROD, maxAge: 7 * 24 * 3600 * 1000 },
}));

// Simple in-memory rate limit for auth endpoints (per IP).
const attempts = new Map();
function rateLimit(req, res, next) {
  const key = req.ip;
  const now = Date.now();
  const rec = attempts.get(key) || { count: 0, reset: now + 15 * 60000 };
  if (now > rec.reset) { rec.count = 0; rec.reset = now + 15 * 60000; }
  rec.count++;
  attempts.set(key, rec);
  if (rec.count > 20) return res.status(429).json({ error: 'พยายามหลายครั้งเกินไป กรุณารอ 15 นาที' });
  next();
}

// CSRF guard alongside SameSite cookies: reject cross-site writes by Origin header.
function sameOrigin(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.get('origin');
  if (origin) {
    try { if (new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Forbidden' }); }
    catch { return res.status(403).json({ error: 'Forbidden' }); }
  }
  next();
}
app.use('/api', sameOrigin);

const requireAuth = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'กรุณาเข้าสู่ระบบ' }));

function validate(username, password) {
  if (typeof username !== 'string' || typeof password !== 'string') return 'ข้อมูลไม่ถูกต้อง';
  if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) return 'Username ต้องยาว 3–30 ตัว ใช้ได้เฉพาะ a-z, 0-9, _ . -';
  if (password.length < 8 || password.length > 72) return 'Password ต้องยาว 8–72 ตัวอักษร';
  return null;
}

function startSession(req, res, user) {
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'เกิดข้อผิดพลาด' });
    req.session.userId = user.id;
    req.session.username = user.username;
    res.json({ ok: true, username: user.username });
  });
}

app.get('/api/config', (req, res) => res.json({ allowSignup: ALLOW_SIGNUP }));

app.post('/api/signup', rateLimit, wrap(async (req, res) => {
  if (!ALLOW_SIGNUP) return res.status(403).json({ error: 'ปิดรับสมัครบัญชีใหม่แล้ว' });
  const { username, password } = req.body || {};
  const err = validate(username, password);
  if (err) return res.status(400).json({ error: err });
  if (await one('SELECT 1 FROM users WHERE lower(username) = lower($1)', [username])) {
    return res.status(409).json({ error: 'Username นี้ถูกใช้แล้ว' });
  }
  const hash = await bcrypt.hash(password, 12);
  const user = await one('INSERT INTO users (username, password_hash, last_login_at) VALUES ($1, $2, now()) RETURNING id, username', [username, hash]);
  startSession(req, res, user);
}));

const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 12);
app.post('/api/login', rateLimit, wrap(async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง' });
  const user = await one('SELECT id, username, password_hash FROM users WHERE lower(username) = lower($1)', [username]);
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) return res.status(401).json({ error: 'Username หรือ Password ไม่ถูกต้อง' });
  await q('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  startSession(req, res, user);
}));

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => { res.clearCookie('pw.sid'); res.json({ ok: true }); });
});

app.get('/api/me', requireAuth, wrap(async (req, res) => {
  const u = await one('SELECT username, created_at, last_login_at FROM users WHERE id = $1', [req.session.userId]);
  if (!u) return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบ' });
  const stats = await one('SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE done)::int AS done FROM notes WHERE user_id = $1', [req.session.userId]);
  res.json({ ...u, stats });
}));

app.post('/api/password', requireAuth, rateLimit, wrap(async (req, res) => {
  const { current, next: newPw } = req.body || {};
  const u = await one('SELECT username, password_hash FROM users WHERE id = $1', [req.session.userId]);
  if (!u || typeof current !== 'string' || !(await bcrypt.compare(current, u.password_hash))) {
    return res.status(400).json({ error: 'Password ปัจจุบันไม่ถูกต้อง' });
  }
  const err = validate(u.username, newPw);
  if (err) return res.status(400).json({ error: err });
  await q('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(newPw, 12), req.session.userId]);
  res.json({ ok: true });
}));

// To-do list for the dashboard.
app.get('/api/notes', requireAuth, wrap(async (req, res) => {
  res.json(await q('SELECT id, text, done, created_at FROM notes WHERE user_id = $1 ORDER BY done, id DESC', [req.session.userId]));
}));
app.post('/api/notes', requireAuth, wrap(async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 500) return res.status(400).json({ error: 'ข้อความต้องยาว 1–500 ตัวอักษร' });
  const row = await one('INSERT INTO notes (user_id, text) VALUES ($1, $2) RETURNING id', [req.session.userId, text]);
  res.json({ id: row.id });
}));
const noteId = (req) => (Number.isInteger(Number(req.params.id)) ? Number(req.params.id) : -1);
app.patch('/api/notes/:id', requireAuth, wrap(async (req, res) => {
  await q('UPDATE notes SET done = $1 WHERE id = $2 AND user_id = $3', [!!req.body?.done, noteId(req), req.session.userId]);
  res.json({ ok: true });
}));
app.delete('/api/notes/:id', requireAuth, wrap(async (req, res) => {
  await q('DELETE FROM notes WHERE id = $1 AND user_id = $2', [noteId(req), req.session.userId]);
  res.json({ ok: true });
}));

// Pages: "/" is login, "/home" is the dashboard (redirects if not logged in).
const pub = path.join(__dirname, 'public');
app.get('/', (req, res) => (req.session.userId ? res.redirect('/home') : res.sendFile(path.join(pub, 'login.html'))));
app.get('/home', (req, res) => (req.session.userId ? res.sendFile(path.join(pub, 'home.html')) : res.redirect('/')));
app.use(express.static(pub, { index: false }));
app.get('/healthz', (req, res) => res.send('ok'));

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'เกิดข้อผิดพลาดในระบบ' }); });

migrate()
  .then(() => app.listen(PORT, () => console.log(`Personal Web running on http://localhost:${PORT}`)))
  .catch((e) => { console.error('Database setup failed:', e); process.exit(1); });
