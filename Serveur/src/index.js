const path = require("path");
const fs = require("fs");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
require("dotenv").config();

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const JWT_SECRET = process.env.JWT_SECRET || "";
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";

// Le secret JWT est indispensable : sans lui, n'importe qui peut forger des sessions.
if (!JWT_SECRET) {
  console.error("JWT_SECRET manquant. Définissez-le dans l'environnement (ou .env) puis relancez.");
  process.exit(1);
}

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, "workspace.db"));
db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at TEXT
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  action TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

if (!db.prepare("SELECT id FROM users WHERE username=?").get(ADMIN_USERNAME)) {
  // Le mot de passe admin n'est demandé qu'à la création du compte, jamais de valeur par défaut.
  if (!ADMIN_PASSWORD) {
    console.error("ADMIN_PASSWORD manquant : le compte admin n'existe pas encore et ne peut pas être créé. Définissez-le puis relancez.");
    process.exit(1);
  }
  db.prepare("INSERT INTO users(username,password_hash,role) VALUES(?,?,'admin')")
    .run(ADMIN_USERNAME, bcrypt.hashSync(ADMIN_PASSWORD, 12));
}

// CORS : liste blanche explicite. Sans ALLOWED_ORIGINS, aucun en-tête CORS n'est émis
// (le client est same-origin, il n'en a pas besoin).
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const app = express();
app.use(helmet());
if (ALLOWED_ORIGINS.length > 0) {
  app.use(cors({
    origin(origin, callback) {
      if (!origin || ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  }));
}
app.use(express.json());
app.use(morgan("combined"));

function audit(userId, action, details="") {
  db.prepare("INSERT INTO audit_logs(user_id,action,details) VALUES(?,?,?)")
    .run(userId || null, action, details);
}

// Anti brute-force mémoire : 10 échecs en 15 min par IP, puis blocage 15 min.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
const loginFailures = new Map();

function loginBlocked(ip) {
  const entry = loginFailures.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.delete(ip);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}
function loginFailed(ip) {
  const entry = loginFailures.get(ip);
  if (!entry || Date.now() - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.set(ip, { count: 1, firstAt: Date.now() });
  } else {
    entry.count += 1;
  }
}
function loginSucceeded(ip) {
  loginFailures.delete(ip);
}

function auth(req,res,next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({error:"Authentification requise."});
  let payload;
  try { payload = jwt.verify(token, JWT_SECRET); }
  catch { return res.status(401).json({error:"Session invalide ou expirée."}); }
  // Rechargement en base : un compte désactivé ou rétrogradé perd ses droits immédiatement.
  const user = db.prepare("SELECT id,username,role,active FROM users WHERE id=?").get(payload.id);
  if (!user || !user.active) return res.status(401).json({error:"Session invalide ou expirée."});
  req.user = user;
  next();
}
function admin(req,res,next) {
  if (req.user?.role !== "admin") return res.status(403).json({error:"Droits administrateur requis."});
  next();
}

app.get("/", (_req,res) => res.json({
  name:"Open Space Server",
  version:"6.0.0-alpha.1",
  status:"online"
}));

app.get("/api/health", (_req,res) => res.json({
  ok:true,
  version:"6.0.0-alpha.1",
  uptimeSeconds:Math.floor(process.uptime())
}));

app.post("/api/auth/login", (req,res) => {
  const ip = req.ip || req.socket?.remoteAddress || "?";
  if (loginBlocked(ip)) {
    return res.status(429).json({error:"Trop de tentatives. Réessayez dans 15 minutes."});
  }
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const user = db.prepare("SELECT * FROM users WHERE username=?").get(username);
  if (!user || !user.active || !bcrypt.compareSync(password, user.password_hash)) {
    loginFailed(ip);
    audit(user?.id, "login_failed", username);
    return res.status(401).json({error:"Identifiant ou mot de passe incorrect."});
  }
  loginSucceeded(ip);
  db.prepare("UPDATE users SET last_login_at=CURRENT_TIMESTAMP WHERE id=?").run(user.id);
  audit(user.id, "login_success");
  const token = jwt.sign({id:user.id, username:user.username, role:user.role}, JWT_SECRET, {expiresIn:"12h"});
  res.json({token, user:{id:user.id, username:user.username, role:user.role}});
});

app.get("/api/me", auth, (req,res) => {
  const user = db.prepare("SELECT id,username,role,active,created_at,last_login_at FROM users WHERE id=?")
    .get(req.user.id);
  res.json(user);
});

app.get("/api/admin/users", auth, admin, (_req,res) => {
  res.json(db.prepare("SELECT id,username,role,active,created_at,last_login_at FROM users ORDER BY username").all());
});

app.post("/api/admin/users", auth, admin, (req,res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const role = req.body?.role === "admin" ? "admin" : "user";
  if (!/^[a-zA-Z0-9._-]{3,50}$/.test(username)) return res.status(400).json({error:"Nom d'utilisateur invalide."});
  if (password.length < 8) return res.status(400).json({error:"Mot de passe trop court."});
  try {
    const result = db.prepare("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)")
      .run(username, bcrypt.hashSync(password,12), role);
    audit(req.user.id, "user_created", username);
    res.status(201).json({id:result.lastInsertRowid, username, role});
  } catch {
    res.status(409).json({error:"Ce nom d'utilisateur existe déjà."});
  }
});

app.get("/api/admin/audit", auth, admin, (_req,res) => {
  res.json(db.prepare(`
    SELECT audit_logs.id, users.username, audit_logs.action,
           audit_logs.details, audit_logs.created_at
    FROM audit_logs
    LEFT JOIN users ON users.id=audit_logs.user_id
    ORDER BY audit_logs.id DESC LIMIT 500
  `).all());
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Open Space Server V6 écoute sur le port ${PORT}`);
});
