require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const NODE_ENV = process.env.NODE_ENV || 'development';
const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, 'awesome-farms.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS enquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  if (NODE_ENV === 'production') throw new Error('Set SESSION_SECRET to a random value of at least 32 characters.');
  console.warn('WARNING: Set a long SESSION_SECRET in .env before deployment.');
}

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: dataDir }),
  name: 'awesome_farms_sid',
  secret: process.env.SESSION_SECRET || 'development-only-change-this-secret-123456789',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 8
  }
}));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in 15 minutes.' } });
const contactLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many messages submitted. Please try again later.' } });

app.use(express.static(path.join(__dirname), { index: 'gi.html' }));

const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const clean = value => typeof value === 'string' ? value.trim() : '';

app.post('/api/register', authLimiter, async (req, res) => {
  const name = clean(req.body.name);
  const email = clean(req.body.email).toLowerCase();
  const password = req.body.password;
  if (name.length < 2 || name.length > 100 || !validEmail(email) || typeof password !== 'string' || password.length < 8 || password.length > 72) {
    return res.status(400).json({ error: 'Enter a valid name and email. Password must be 8–72 characters.' });
  }
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const result = db.prepare('INSERT INTO customers (name, email, password_hash) VALUES (?, ?, ?)').run(name, email, passwordHash);
    req.session.customer = { id: Number(result.lastInsertRowid), name, email };
    return res.status(201).json({ message: 'Account created successfully.', customer: req.session.customer });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'An account with this email already exists.' });
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'Unable to create account right now.' });
  }
});

app.post('/api/login', authLimiter, async (req, res) => {
  const email = clean(req.body.email).toLowerCase();
  const password = req.body.password;
  if (!validEmail(email) || typeof password !== 'string' || password.length > 72) {
    return res.status(400).json({ error: 'Enter a valid email and password.' });
  }
  const customer = db.prepare('SELECT id, name, email, password_hash FROM customers WHERE email = ?').get(email);
  if (!customer || !(await bcrypt.compare(password, customer.password_hash))) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Unable to start your session.' });
    req.session.customer = { id: customer.id, name: customer.name, email: customer.email };
    return res.json({ message: `Welcome back, ${customer.name}.`, customer: req.session.customer });
  });
});

app.get('/api/me', (req, res) => {
  if (!req.session.customer) return res.status(401).json({ authenticated: false });
  res.json({ authenticated: true, customer: req.session.customer });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) return res.status(500).json({ error: 'Unable to log out.' });
    res.clearCookie('awesome_farms_sid', { httpOnly: true, sameSite: 'lax', secure: NODE_ENV === 'production' });
    res.json({ message: 'You have been logged out.' });
  });
});

app.post('/api/contact', contactLimiter, (req, res) => {
  const name = clean(req.body.name);
  const email = clean(req.body.email).toLowerCase();
  const subject = clean(req.body.subject);
  const message = clean(req.body.message);
  if (name.length < 2 || name.length > 100 || !validEmail(email) || subject.length < 2 || subject.length > 150 || message.length < 10 || message.length > 5000) {
    return res.status(400).json({ error: 'Please provide valid details. Your message should be at least 10 characters.' });
  }
  try {
    const result = db.prepare('INSERT INTO enquiries (name, email, subject, message) VALUES (?, ?, ?, ?)').run(name, email, subject, message);
    res.status(201).json({ message: 'Thank you. Your message has been received.', enquiryId: Number(result.lastInsertRowid) });
  } catch (error) {
    console.error('Contact form error:', error);
    res.status(500).json({ error: 'Your message could not be saved. Please try again.' });
  }
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'AWESOME FARMS API' }));

app.listen(PORT, () => console.log(`AWESOME FARMS running at http://localhost:${PORT}`));
