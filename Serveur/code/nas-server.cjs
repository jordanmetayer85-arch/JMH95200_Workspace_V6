"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function existingDirectory(value, label) {
  if (!value || !path.isAbsolute(value) || value.includes("\0")) throw new Error(label + " must be an explicit absolute mount path.");
  const absolute = path.resolve(value);
  const stat = fs.lstatSync(absolute);
  if (!stat.isDirectory() || stat.isSymbolicLink() || fs.realpathSync(absolute) !== absolute) throw new Error(label + " must be a real mounted directory.");
  return absolute;
}

function firstSetup(runtime) {
  const data = path.join(runtime, "data"), usersFile = path.join(data, "users.json");
  fs.mkdirSync(data, { recursive: true, mode: 0o700 });
  if (fs.existsSync(usersFile)) return;
  const bcrypt = require("bcryptjs");
  const { markTemporary } = require("./password-onboarding");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const password = environment_password() || Array.from({ length: 16 }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
  const admin = { id: 1, username: "admin", passwordHash: bcrypt.hashSync(password, 12), role: "admin", permissions: {}, active: true, createdAt: new Date().toISOString() };
  markTemporary(admin, "activation");
  admin.temporaryPasswordExpiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  fs.writeFileSync(usersFile, JSON.stringify([admin], null, 2), { flag: "wx", mode: 0o600 });
  if (!environment_password()) console.log("\n Open Space : premier compte « admin », mot de passe provisoire : " + password + "\n Choisis ton mot de passe personnel à la première connexion (valable 7 jours).\n");
}
function environment_password() { return process.env.JMH_INITIAL_ADMIN_PASSWORD || ""; }

// HTTPS sans réglage (Docker) : certificat auto-signé créé une fois dans <données>/tls, valable 10 ans.
// Le navigateur avertit à la première visite ; l'empreinte affichée sert à relier le client Windows.
function autoCertificate(runtime) {
  const dir = path.join(runtime, "tls"), cert = path.join(dir, "cert.pem"), key = path.join(dir, "key.pem");
  if (!fs.existsSync(cert) || !fs.existsSync(key)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    require("node:child_process").execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "3650",
      "-subj", "/CN=open-space", "-addext", "subjectAltName=DNS:open-space,DNS:localhost,IP:127.0.0.1", "-keyout", key, "-out", cert], { stdio: "ignore" });
    fs.chmodSync(key, 0o600);
  }
  const { publicKeyPin } = require("./secure-transport");
  console.log(" Open Space : HTTPS actif (port " + (process.env.JMH_TLS_PORT || 3443) + "). Empreinte pour le client Windows : " + publicKeyPin(fs.readFileSync(cert)));
  return { JMH_TLS_CERT: cert, JMH_TLS_KEY: key };
}

function configureNas(environment = process.env) {
  const runtime = existingDirectory(environment.JMH_RUNTIME_ROOT, "JMH_RUNTIME_ROOT");
  const storage = existingDirectory(environment.JMH_STORAGE_ROOT, "JMH_STORAGE_ROOT");
  const within = (parent, child) => { const relative = path.relative(parent, child); return !relative || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep)); };
  if (within(storage, runtime) || within(runtime, storage)) throw new Error("Runtime and shared storage mounts must be separate.");
  fs.accessSync(runtime, fs.constants.R_OK | fs.constants.W_OK);
  fs.accessSync(storage, fs.constants.R_OK | fs.constants.W_OK);
  // Première installation (Docker) : avec JMH_FIRST_SETUP=1 et un dossier de données vide, Open Space crée
  // son premier compte administrateur. Sans ce réglage, un dossier vide reste refusé (protection des NAS migrés).
  if (environment.JMH_FIRST_SETUP === "1") firstSetup(runtime);
  if (environment.JMH_TLS_AUTO === "1" && !environment.JMH_TLS_CERT && !environment.JMH_TLS_KEY) Object.assign(environment, autoCertificate(runtime));
  const data = existingDirectory(path.join(runtime, "data"), "Migrated data directory");
  const readMigrated = file => {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 128 * 1024 * 1024 || fs.realpathSync(file) !== path.resolve(file)) throw new Error("Invalid migrated runtime file: " + path.basename(file));
    return JSON.parse(fs.readFileSync(file, "utf8"));
  };
  const users = readMigrated(path.join(data, "users.json"));
  if (!Array.isArray(users) || !users.length || !users.every(user => user && typeof user.username === "string" && typeof user.passwordHash === "string") || !users.some(user => user.active && user.role === "admin")) {
    throw new Error("A migrated active administrator is required; no default account is created on NAS.");
  }
  for (const name of fs.readdirSync(data)) {
    if (!name.endsWith(".json")) continue;
    const value = readMigrated(path.join(data, name));
    if (["cinema_catalog.json", "music_catalog.json"].includes(name)) {
      const entries = name.startsWith("cinema") ? value.movies : value.tracks;
      if (value.version !== 1 || !Array.isArray(entries) || entries.some(item => !item || typeof item.sourcePath !== "string" || !path.isAbsolute(item.sourcePath) || !within(storage, path.resolve(item.sourcePath)))) {
        throw new Error("Media catalogue paths must be remapped to the NAS storage mount: " + name);
      }
    }
  }
  const secretFile = path.join(runtime, ".session-secret");
  let secret;
  try {
    const stat = fs.lstatSync(secretFile);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== 64) throw new Error("Invalid persistent session secret.");
    secret = fs.readFileSync(secretFile, "utf8");
    if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error("Invalid persistent session secret.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    secret = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(secretFile, secret, { flag: "wx", mode: 0o600 });
  }
  const port = environment.JMH_PORT === undefined ? 3000 : Number(environment.JMH_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid JMH_PORT.");
  Object.assign(environment, { JMH_RUNTIME_ROOT: runtime, JMH_STORAGE_ROOT: storage, JMH_NAS_STORAGE_ROOT: storage,
    JMH_SERVER_TYPE: "nas", JMH_ELECTRON: "0", JMH_SESSION_SECRET: secret, JMH_PORT: String(port),
    JMH_NAS_CLIENT_SHARE: environment.JMH_NAS_CLIENT_SHARE || "" });
  return { runtime, storage, port };
}

function startNas() {
  configureNas();
  const workspace = require("./server.js");
  workspace.startServer();
  let closing = false;
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => {
    if (closing) return;
    closing = true;
    const timeout = setTimeout(() => process.exit(1), 10000);
    timeout.unref();
    workspace.closeServer(() => { clearTimeout(timeout); process.exit(0); });
  });
  return workspace;
}
if (require.main === module) {
  try { startNas(); }
  catch (error) { console.error("JMH NAS startup refused:", error.message); process.exitCode = 1; }
}
module.exports = { configureNas, startNas };
