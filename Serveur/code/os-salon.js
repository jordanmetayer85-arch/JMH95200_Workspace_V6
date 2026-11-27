// JMH OS Salon : le « bureau » autour de JMH (barre des tâches, menu, écran d'accueil, Wi-Fi, son, extinction).
// Chargé seulement sous Linux avec l'option --jmh-os-salon (voir Systeme/JMH-OS-Salon/systeme/jmh-session).
// La fenêtre de JMH garde sa page ; on y ajoute une seconde vue (le bureau), posée en bas ou par-dessus.
'use strict';
const path = require('path');
const { execFile, spawn } = require('child_process');
const { ipcMain, View, WebContentsView, session } = require('electron');

const BAR = 60;                    // hauteur de la barre des tâches (px)
const BUREAU = path.join(__dirname, 'os-salon', 'bureau.html');

function run(cmd, args, { timeout = 20000, input } = {}) {
  return new Promise(resolve => {
    const child = execFile(cmd, args, { timeout, maxBuffer: 1 << 20, env: { ...process.env, LC_ALL: 'C.UTF-8' } }, (error, stdout, stderr) =>
      resolve({ ok: !error, code: error?.code, out: String(stdout || ''), err: String(stderr || error?.message || '') }));
    if (input !== undefined) child.stdin.end(input);
  });
}
// nmcli -t sépare les champs par « : » et échappe les « : » des valeurs par « \: ».
const attendre = ms => new Promise(r => setTimeout(r, ms));
const fields = line => line.split(/(?<!\\):/).map(v => v.replace(/\\:/g, ':').replace(/\\\\/g, '\\'));

function createOsSalon({ app, health }) {
  let win = null, page = null, bureau = null, mode = 'accueil', current = 'jmh', hooks = {}, logged = false, widevine = false;
  const ouverts = new Set();          // applications ouvertes (boutons de la barre des tâches)
  const vues = new Map();             // applications web ouvertes : id → { vue, plein }
  const ACCUEIL_WEB = 'https://www.google.com/';
  // Catalogue des applications (Netflix, Spotify…) : des sites ouverts chacun dans sa vue et sa session.
  const CATALOGUE = require('./os-salon/applis.json');
  const appli = id => id === 'web' ? { id: 'web', nom: 'Internet', url: ACCUEIL_WEB } : CATALOGUE.find(a => a.id === id);
  const vueCourante = () => vues.get(current) || null;
  const sessionsPretes = new WeakSet();

  // La vue de la page JMH n'expose pas toujours « webContents » : on passe par la fenêtre.
  const contenu = v => !v ? null : v === page ? (win && !win.isDestroyed() ? win.webContents : null) : v.webContents;

  // Modes : « accueil » (bureau plein écran), « jmh » ou une application (au-dessus de la barre), « menu » (panneau ouvert).
  function layout() {
    if (!win || win.isDestroyed() || !page || !bureau) return;
    const [w, h] = win.getContentSize();
    const tout = { x: 0, y: 0, width: w, height: h }, haut = { x: 0, y: 0, width: w, height: Math.max(0, h - BAR) };
    const visible = mode !== 'accueil';
    page.setVisible(visible && current === 'jmh'); page.setBounds(haut);
    for (const [id, v] of vues) { v.vue.setVisible(visible && current === id); v.vue.setBounds(v.plein ? tout : haut); }
    const plein = vueCourante()?.plein && mode !== 'menu' && mode !== 'accueil';
    bureau.setVisible(!plein);
    bureau.setBounds(mode === 'accueil' || mode === 'menu' ? tout : { x: 0, y: h - BAR, width: w, height: BAR });
    if (mode === 'accueil' || mode === 'menu') bureau.webContents.focus(); else contenu(vueCourante()?.vue || page)?.focus();
    // Sous Cage (rendu logiciel), une vue redimensionnée n'est pas toujours redessinée : on force.
    for (const t of [30, 200, 600]) setTimeout(() => { for (const v of [bureau, page, ...[...vues.values()].map(x => x.vue)]) { const c = contenu(v); if (c && !c.isDestroyed()) c.invalidate(); } }, t);
    if (!logged) { logged = true; console.log('[JMH OS] bureau', JSON.stringify({ mode, current, fenetre: [w, h], page: page.getBounds(), bureau: bureau.getBounds() })); }
  }
  async function setMode(next) {
    if (next === 'barre') next = ouverts.has(current) ? current : 'accueil';
    if (!['accueil', 'menu', 'jmh'].includes(next) && !appli(next)) next = 'jmh';
    const estAppli = !['accueil', 'menu', 'jmh'].includes(next);
    if (estAppli) ouvrirAppli(next);
    // Sous Cage, la transparence entre deux vues s'affiche en noir : pour le menu, le bureau couvre tout
    // et montre en fond une image figée de l'application ouverte.
    if (next === 'menu' && mode !== 'menu' && mode !== 'accueil') {
      const vue = vueCourante()?.vue || page;
      try { const image = await contenu(vue).capturePage(); bureau?.webContents.send('os:fond', image.isEmpty() ? '' : image.toDataURL()); } catch { bureau?.webContents.send('os:fond', ''); }
    }
    if (next !== 'accueil' && next !== 'menu') { current = next; ouverts.add(next); }
    mode = next;
    logged = false; layout(); setTimeout(layout, 100);
    bureau?.webContents.send('os:mode', { mode, app: current, ouverts: [...ouverts] });
    etatWeb();
  }
  const toggleMenu = () => setMode(mode === 'menu' ? 'barre' : 'menu');
  // Fermer une application : sa vue est détruite (pages, sons, mémoire) ; JMH est rechargé (la lecture s'arrête).
  async function fermerAppli(nom) {
    const v = vues.get(nom);
    if (v) {
      vues.delete(nom);
      try { win?.contentView.removeChildView(v.vue); } catch {}
      try { v.vue.webContents.close(); } catch {}
    } else if (nom === 'jmh' && win && !win.isDestroyed()) win.webContents.reload();
    ouverts.delete(nom);
    if (current === nom) current = [...ouverts].pop() || 'jmh';
    await setMode(mode === 'accueil' || !ouverts.has(current) ? 'accueil' : current);
  }
  const touches = (event, input) => { if (input.type === 'keyDown' && input.key === 'Meta') { event.preventDefault(); toggleMenu(); } };

  // ── Internet et applications : moteur Chromium d'Electron, une session par application (comptes séparés de JMH) ──
  function etatWeb() {
    const v = vueCourante(); if (!v || !bureau) return;
    const c = v.vue.webContents, h = c.navigationHistory;
    bureau.webContents.send('os:web', { id: current, url: c.getURL(), titre: c.getTitle(), retour: h.canGoBack(), avant: h.canGoForward(), charge: c.isLoading() });
  }
  function preparerSession(ses) {
    if (sessionsPretes.has(ses)) return; sessionsPretes.add(ses);
    // Sans « Electron » dans l'identifiant, les sites traitent la page comme Chrome.
    ses.setUserAgent(ses.getUserAgent().replace(/\s?Electron\/\S+/, '').replace(/\s?jmh95200[^\s]*\/\S+/i, ''));
    // « mediaKeySystem » : lecture protégée (Widevine) pour Netflix, Spotify, Disney+…
    ses.setPermissionRequestHandler((_c, permission, callback) => callback(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'mediaKeySystem'].includes(permission)));
    guardDownloads(ses);
  }
  function ouvrirAppli(id, url) {
    if (!win) return;
    const a = appli(id); if (!a) return;
    const existante = vues.get(id);
    if (existante) { if (url) existante.vue.webContents.loadURL(url).catch(() => {}); return; }
    const ses = session.fromPartition(id === 'web' ? 'persist:navigateur' : 'persist:appli-' + id);
    preparerSession(ses);
    const vue = new WebContentsView({ webPreferences: { session: ses, contextIsolation: true, nodeIntegration: false, sandbox: true } });
    const v = { vue, plein: false }; vues.set(id, v);
    vue.setBackgroundColor(id === 'web' ? '#ffffff' : '#000000');
    const root = win.contentView; root.addChildView(vue, root.children.indexOf(bureau));
    const c = vue.webContents;
    c.setWindowOpenHandler(({ url: cible }) => { if (/^https?:/.test(cible)) c.loadURL(cible); return { action: 'deny' }; });
    for (const e of ['did-navigate', 'did-navigate-in-page', 'page-title-updated', 'did-start-loading', 'did-stop-loading']) c.on(e, () => { if (current === id) etatWeb(); });
    c.on('enter-html-full-screen', () => { v.plein = true; layout(); });
    c.on('leave-html-full-screen', () => { v.plein = false; layout(); });
    c.on('before-input-event', touches);
    c.loadURL(url || a.url).catch(() => {});
  }
  function adresse(texte) {
    const t = String(texte || '').trim(); if (!t) return ACCUEIL_WEB;
    if (/^https?:\/\//i.test(t)) return t;
    if (/^[^\s]+\.[a-z]{2,}(\/.*)?$/i.test(t)) return 'https://' + t;
    return 'https://www.google.com/search?q=' + encodeURIComponent(t);
  }
  // Applications ajoutées à l'écran d'accueil (fichier propre à cette machine).
  const fichierApplis = () => path.join(app.getPath('userData'), 'jmh-os-applis.json');
  function installees() {
    try { const l = JSON.parse(require('fs').readFileSync(fichierApplis(), 'utf8')); return Array.isArray(l) ? l.filter(id => appli(id)) : []; } catch { return []; }
  }

  // Branche le bureau sur la fenêtre principale de JMH (appelé à chaque création de fenêtre).
  function attach(window, options = {}) {
    hooks = options; win = window; vues.clear(); current = 'jmh'; ouverts.clear();
    // Moteur castLabs : le module Widevine (lecture protégée) est préparé une fois au démarrage.
    if (!widevine) {
      widevine = true;
      const { components } = require('electron');
      if (components?.whenReady) components.whenReady()
        .then(() => console.log('[JMH OS] Widevine prêt', JSON.stringify(components.status?.() || {})))
        .catch(error => console.log('[JMH OS] Widevine indisponible :', error?.message || error));
      else console.log('[JMH OS] moteur sans Widevine : Netflix et Spotify ne liront pas les contenus protégés');
    }
    page = win.contentView;                         // vue de la page JMH
    const root = new View();
    try { win.setContentView(root); root.addChildView(page); }
    catch (error) { health?.record('os-salon', { error: 'contentView ' + error.message }); }
    bureau = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'os-salon-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
    bureau.setBackgroundColor('#0a0e13');
    (win.contentView === root ? root : page).addChildView(bureau);
    bureau.webContents.on('will-navigate', event => event.preventDefault());
    bureau.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    bureau.webContents.on('before-input-event', touches);
    bureau.webContents.loadFile(BUREAU);
    // La fenêtre remet sa page en plein écran après un redimensionnement : on repasse juste derrière.
    const relayout = () => { layout(); setImmediate(layout); setTimeout(layout, 150); setTimeout(layout, 600); };
    for (const e of ['resize', 'resized', 'maximize', 'enter-full-screen', 'leave-full-screen', 'show']) win.on(e, relayout);
    win.webContents.on('did-finish-load', relayout);
    // Filet de sécurité : la fenêtre peut remettre sa page en plein écran sans événement (vu sur un Dell Latitude :
    // le lecteur de JMH passait sous la barre). Dès qu'une vue n'est plus à sa place, on refait la mise en page.
    const enPlace = () => {
      if (!win || win.isDestroyed() || !page) return;
      const [w, h] = win.getContentSize(), b = page.getBounds();
      const v = vueCourante(), wb = v && !v.plein ? v.vue.getBounds() : null;
      if (b.width !== w || b.height !== Math.max(0, h - BAR) || b.y !== 0 || (wb && wb.height !== Math.max(0, h - BAR))) layout();
    };
    page.on?.('bounds-changed', () => setImmediate(enPlace));
    // La fenêtre peut aussi garder la page « dessinée » sur tout l'écran alors que seule la partie au-dessus
    // de la barre est visible (Dell Pro 16, 1920×1200 : la page croyait avoir 1200 px, on en voyait 1140).
    // On compare la taille vue par la page à sa place réelle et, si elles diffèrent, on lui impose sa taille.
    let impose = '';
    const tailleReelle = async () => {
      if (!win || win.isDestroyed() || !page) return;
      const c = win.webContents, [w, h] = win.getContentSize(), z = c.getZoomFactor() || 1;
      const voulu = { width: w, height: Math.max(0, h - BAR) };
      let vue; try { vue = await c.executeJavaScript('[innerWidth, innerHeight]', true); } catch { return; }
      if (!Array.isArray(vue)) return;
      const cle = voulu.width + 'x' + voulu.height;
      if (Math.abs(vue[0] * z - voulu.width) <= 2 && Math.abs(vue[1] * z - voulu.height) <= 2) return;
      if (impose === cle) return;
      impose = cle;
      console.log('[JMH OS] page trop grande', JSON.stringify({ vue, zoom: z, voulu }), '→ taille imposée');
      c.enableDeviceEmulation({ screenPosition: 'desktop', screenSize: { width: w, height: h }, viewPosition: { x: 0, y: 0 },
        deviceScaleFactor: 0, viewSize: voulu, scale: 1 });
    };
    const garde = setInterval(() => { enPlace(); tailleReelle(); }, 1500);
    win.once('closed', () => { clearInterval(garde); btStop(); win = null; page = null; vues.clear(); bureau = null; });
    // L'écran d'accueil d'abord ; la page JMH se charge derrière.
    mode = 'accueil'; layout();
    win.webContents.on('did-finish-load', protectPage);
    win.webContents.on('before-input-event', touches);
    return { show: () => win?.show() };
  }

  // Les mises à jour Windows n'ont pas de sens ici : on masque le lien d'installateur et on bloque les .exe.
  function protectPage() {
    if (!win || win.isDestroyed()) return;
    win.webContents.insertCSS(`#updateStatus .download-link, #updateStatus button.secondary { display: none !important; }
      #updateStatus::after { content: "Sur JMH OS Salon, l’application se met à jour avec le système."; display: block; margin-top: 8px; opacity: .8; }`).catch(() => {});
  }
  // Téléchargements : jamais de fenêtre « Enregistrer sous » (elle bloque l'écran sous Cage) ; les programmes Windows sont refusés.
  function guardDownloads(ses = session.defaultSession) {
    ses.on('will-download', (event, item) => {
      if (/\.(exe|msi|bat|cmd|ps1)$/i.test(item.getFilename())) { event.preventDefault(); bureau?.webContents.send('os:toast', 'Ce fichier est un programme Windows : il ne s’ouvre pas sur JMH OS Salon.'); return; }
      item.setSavePath(path.join(app.getPath('downloads'), item.getFilename()));
      item.once('done', (_e, state) => bureau?.webContents.send('os:toast', state === 'completed' ? 'Téléchargé dans « Téléchargements » : ' + item.getFilename() : 'Téléchargement interrompu.'));
    });
  }

  const fromBureau = event => bureau && !bureau.webContents.isDestroyed() && event.sender === bureau.webContents;
  const handle = (name, fn) => ipcMain.handle('os:' + name, async (event, ...args) => {
    if (!fromBureau(event)) return { ok: false, error: 'Vue non autorisée.' };
    try { return await fn(...args); } catch (error) { return { ok: false, error: error.message }; }
  });

  handle('mode', async next => { await setMode(next); return { ok: true, mode }; });
  handle('fermer', async nom => { if (nom !== 'jmh' && !appli(nom)) throw Error('Application inconnue.'); await fermerAppli(nom); return { ok: true }; });
  handle('applis', async () => ({ ok: true, catalogue: CATALOGUE, installees: installees() }));
  handle('applis-installer', async (id, oui) => {
    if (!CATALOGUE.some(a => a.id === id)) throw Error('Application inconnue.');
    const liste = installees().filter(x => x !== id); if (oui) liste.push(id);
    require('fs').writeFileSync(fichierApplis(), JSON.stringify(liste));
    return { ok: true, installees: liste };
  });
  handle('jmh', async action => {
    if (!win || win.isDestroyed()) return { ok: false, error: 'JMH n’est pas ouvert.' };
    if (action === 'recharger') { win.webContents.reload(); await setMode('jmh'); }
    else if (action === 'connexion') hooks.openSetup?.();
    return { ok: true };
  });
  handle('web', async (action, valeur) => {
    // La barre d'adresse et les favoris ouvrent toujours « Internet » ; les boutons agissent sur l'application affichée.
    if (action === 'aller') { const url = adresse(valeur); if (vues.has('web')) vues.get('web').vue.webContents.loadURL(url).catch(() => {}); else ouvrirAppli('web', url); await setMode('web'); return { ok: true }; }
    const v = vueCourante();
    if (!v) { await setMode('web'); return { ok: true }; }
    const c = v.vue.webContents;
    if (action === 'retour') c.navigationHistory.goBack();
    else if (action === 'avant') c.navigationHistory.goForward();
    else if (action === 'recharger') { if (c.isLoading()) c.stop(); else c.reload(); }
    else if (action === 'accueil') c.loadURL(appli(current)?.url || ACCUEIL_WEB).catch(() => {});
    etatWeb(); return { ok: true };
  });
  handle('info', async () => {
    const [host, ip] = await Promise.all([run('hostname', []), run('hostname', ['-I'])]);
    let release = ''; try { release = require('fs').readFileSync('/etc/jmh-os-release', 'utf8'); } catch {}
    const version = (release.match(/^VERSION="?([^"\n]*)/m) || [])[1] || '';
    return { ok: true, host: host.out.trim(), ip: ip.out.trim().split(/\s+/)[0] || '', version, app: app.getVersion() };
  });

  // ── Réseau (NetworkManager) ──
  handle('reseau', async () => {
    const dev = await run('nmcli', ['-t', '-f', 'DEVICE,TYPE,STATE,CONNECTION', 'device']);
    if (!dev.ok) return { ok: false, error: 'NetworkManager ne répond pas.' };
    const devices = dev.out.trim().split('\n').filter(Boolean).map(fields).map(([device, type, state, connection]) => ({ device, type, state, connection }))
      .filter(d => ['ethernet', 'wifi'].includes(d.type));
    const wifi = devices.find(d => d.type === 'wifi');
    let networks = [];
    if (wifi) {
      const list = await run('nmcli', ['-t', '-f', 'IN-USE,SSID,SIGNAL,SECURITY', 'device', 'wifi', 'list', '--rescan', 'auto'], { timeout: 25000 });
      const seen = new Map();
      for (const [use, ssid, signal, security] of list.out.trim().split('\n').filter(Boolean).map(fields)) {
        if (!ssid) continue;
        const n = { ssid, signal: Number(signal) || 0, secure: !!security && security !== '--', active: use === '*' };
        const prev = seen.get(ssid); if (!prev || n.active || n.signal > prev.signal) seen.set(ssid, { ...n, active: n.active || prev?.active });
      }
      networks = [...seen.values()].sort((a, b) => b.active - a.active || b.signal - a.signal).slice(0, 30);
    }
    const radio = await run('nmcli', ['radio', 'wifi']);
    return { ok: true, devices, wifi: !!wifi, wifiOn: radio.out.trim() === 'enabled', networks };
  });
  handle('wifi-connecter', async (ssid, password) => {
    if (typeof ssid !== 'string' || !ssid || ssid.length > 64) throw Error('Nom de réseau invalide.');
    if (password !== undefined && (typeof password !== 'string' || password.length > 128)) throw Error('Mot de passe invalide.');
    const args = ['device', 'wifi', 'connect', ssid]; if (password) args.push('password', password);
    const r = await run('nmcli', args, { timeout: 45000 });
    if (!r.ok) throw Error(/Secrets were required|password|802-11-wireless-security/i.test(r.err) ? 'Mot de passe refusé par la box.' : 'Connexion impossible : ' + (r.err.split('\n')[0] || 'erreur inconnue'));
    return { ok: true };
  });
  handle('wifi-oublier', async ssid => { if (typeof ssid !== 'string' || !ssid) throw Error('Réseau invalide.'); const r = await run('nmcli', ['connection', 'delete', 'id', ssid]); return { ok: r.ok, error: r.ok ? '' : 'Ce réseau n’était pas enregistré.' }; });
  handle('wifi-radio', async on => { const r = await run('nmcli', ['radio', 'wifi', on ? 'on' : 'off']); return { ok: r.ok }; });

  // ── Son (PipeWire) ──
  handle('son', async (change) => {
    if (typeof change === 'number' && change >= 0 && change <= 1.5) await run('wpctl', ['set-volume', '-l', '1.5', '@DEFAULT_AUDIO_SINK@', String(change)]);
    if (change === 'muet') await run('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle']);
    const r = await run('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@']);
    const m = r.out.match(/Volume:\s*([\d.]+)/);
    return { ok: !!m, volume: m ? Number(m[1]) : 0, muet: /MUTED/.test(r.out) };
  });
  // Sorties du son (haut-parleurs, enceinte Bluetooth, écran HDMI) : liste et choix de la sortie par défaut.
  async function listeSorties() {
    const st = await run('wpctl', ['status']);
    const bloc = (st.out.split(/Sinks:/)[1] || '').split(/Sources:|Filters:|Streams:/)[0];
    const sorties = [];
    for (const l of bloc.split('\n')) {
      const m = l.match(/(\*)?\s*(\d+)\.\s+(.+?)\s*(\[vol:.*)?$/); if (!m) continue;
      const ins = await run('wpctl', ['inspect', m[2]]);
      const bluetooth = /bluez/i.test(ins.out);
      const hdmi = /hdmi|displayport/i.test(m[3]);
      sorties.push({ id: m[2], nom: bluetooth ? m[3] : hdmi ? 'Écran (HDMI)' : 'Haut-parleurs', detail: m[3], actif: !!m[1], type: bluetooth ? 'bluetooth' : hdmi ? 'ecran' : 'interne' });
    }
    return sorties;
  }
  handle('sorties', async id => {
    if (id !== undefined) {
      if (!/^\d+$/.test(String(id))) throw Error('Sortie inconnue.');
      if (!(await listeSorties()).some(s => s.id === String(id))) throw Error('Cette sortie n’est plus disponible.');
      await run('wpctl', ['set-default', String(id)]);
    }
    return { ok: true, sorties: await listeSorties() };
  });

  // ── Batterie (ordinateurs portables) : lue dans /sys, rien à installer ──
  handle('batterie', async () => {
    const fsx = require('fs'), base = '/sys/class/power_supply';
    let noms = []; try { noms = fsx.readdirSync(base); } catch {}
    const lire = (n, f) => { try { return fsx.readFileSync(base + '/' + n + '/' + f, 'utf8').trim(); } catch { return ''; } };
    // « scope = Device » : pile d'une souris ou d'un casque, pas la batterie de l'ordinateur.
    const bats = noms.filter(n => lire(n, 'type') === 'Battery' && lire(n, 'scope') !== 'Device');
    const niveaux = bats.map(b => Number(lire(b, 'capacity'))).filter(n => Number.isFinite(n));
    if (!niveaux.length) return { ok: true, present: false };
    const statut = lire(bats[0], 'status');
    const secteur = noms.some(n => lire(n, 'type') === 'Mains' && lire(n, 'online') === '1');
    return { ok: true, present: true, niveau: Math.round(niveaux.reduce((a, b) => a + b, 0) / niveaux.length), enCharge: statut === 'Charging', plein: statut === 'Full', secteur };
  });

  // ── Météo (Open-Meteo : service libre et gratuit, sans compte ni clé) ──
  const fichierMeteo = () => path.join(require('electron').app.getPath('userData'), 'jmh-os-meteo.json');
  const CIEL = [[0, 'Ciel dégagé'], [1, 'Peu nuageux'], [2, 'Éclaircies'], [3, 'Couvert'], [48, 'Brouillard'], [57, 'Bruine'],
    [67, 'Pluie'], [77, 'Neige'], [82, 'Averses'], [86, 'Averses de neige'], [99, 'Orage']];
  const ciel = code => (CIEL.find(([max]) => code <= max) || CIEL[CIEL.length - 1])[1];
  async function json(url) {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw Error('Service météo indisponible.');
    return r.json();
  }
  handle('meteo', async (action, valeur) => {
    const fsx = require('fs');
    if (action === 'ville') {
      const nom = String(valeur || '').trim().slice(0, 80);
      if (!nom) { try { fsx.unlinkSync(fichierMeteo()); } catch {} return { ok: true, ville: null }; }
      const g = await json('https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&format=json&name=' + encodeURIComponent(nom));
      const v = g.results?.[0]; if (!v) throw Error('Ville introuvable : ' + nom);
      fsx.writeFileSync(fichierMeteo(), JSON.stringify({ nom: v.name, lat: v.latitude, lon: v.longitude }));
    }
    let ville = null; try { ville = JSON.parse(fsx.readFileSync(fichierMeteo(), 'utf8')); } catch {}
    if (!ville) return { ok: true, ville: null };
    const m = await json(`https://api.open-meteo.com/v1/forecast?latitude=${ville.lat}&longitude=${ville.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`);
    return { ok: true, ville: ville.nom, temperature: Math.round(m.current.temperature_2m), ciel: ciel(m.current.weather_code),
      max: Math.round(m.daily.temperature_2m_max[0]), min: Math.round(m.daily.temperature_2m_min[0]) };
  });

  // ── Bluetooth (BlueZ) : enceintes et casques ──
  // Une session « bluetoothctl » reste ouverte pendant la recherche et l'association (agent « sans code »),
  // les autres commandes passent par des appels courts.
  let btSession = null, btArret = null;
  function btDemarrer() {
    if (!btSession || btSession.exitCode !== null) {
      btSession = spawn('bluetoothctl', [], { env: { ...process.env, LC_ALL: 'C.UTF-8' } });
      btSession.on('error', () => { btSession = null; });
      btSession.stdout.on('data', () => {}); btSession.stderr.on('data', () => {});
      btSession.stdin.write('agent NoInputNoOutput\ndefault-agent\n');
    }
    clearTimeout(btArret); btArret = setTimeout(btStop, 120000);
    return btSession;
  }
  function btStop() {
    const s = btSession; btSession = null; clearTimeout(btArret);
    if (!s) return;
    try { s.stdin.write('scan off\nquit\n'); } catch {}
    setTimeout(() => { try { s.kill(); } catch {} }, 1500);
  }
  const bt = (...args) => run('bluetoothctl', args, { timeout: 15000 });
  const estMac = v => typeof v === 'string' && /^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/i.test(v);
  async function btInfo(mac) {
    const r = await bt('info', mac);
    const champ = k => (r.out.match(new RegExp('^\\s*' + k + ':\\s*(.+)$', 'm')) || [])[1] || '';
    return { nom: champ('Alias') || champ('Name') || mac, apparie: champ('Paired') === 'yes', connecte: champ('Connected') === 'yes' };
  }
  // Le son part vers l'enceinte dès qu'elle est connectée.
  async function sortieSon(nom) {
    for (let i = 0; i < 8; i++) {
      const st = await run('wpctl', ['status']);
      const bloc = (st.out.split(/Sinks:/)[1] || '').split(/Sources:|Filters:|Streams:/)[0];
      const ligne = bloc.split('\n').find(l => l.includes(nom));
      const id = ligne && (ligne.match(/(\d+)\.\s/) || [])[1];
      if (id) { await run('wpctl', ['set-default', id]); return true; }
      await attendre(1000);
    }
    return false;
  }
  async function btConnecter(mac) {
    const s = btDemarrer();
    let info = await btInfo(mac);
    if (!info.apparie) {
      s.stdin.write('pair ' + mac + '\n');
      for (let i = 0; i < 25 && !(info = await btInfo(mac)).apparie; i++) await attendre(1000);
      if (!info.apparie) throw Error('Association refusée : mets l’appareil en mode appairage (souvent un appui long sur son bouton Bluetooth), puis réessaie.');
    }
    await bt('trust', mac);
    for (let i = 0; i < 12 && !(info = await btInfo(mac)).connecte; i++) { if (i % 4 === 0) await bt('connect', mac); await attendre(1000); }
    if (!info.connecte) throw Error('Associé, mais la connexion a échoué. Rallume l’appareil et réessaie.');
    await sortieSon(info.nom);
  }
  handle('bluetooth', async (action, cible) => {
    let show = await bt('show');
    if (!show.ok || /No default controller|not available/i.test(show.out + show.err)) return { ok: true, present: false };
    if (action === 'allumer' || action === 'eteindre') { await bt('power', action === 'allumer' ? 'on' : 'off'); if (action === 'eteindre') btStop(); show = await bt('show'); }
    const allume = /Powered:\s*yes/.test(show.out);
    if (action === 'chercher' && allume) btDemarrer().stdin.write('scan on\n');
    if (action === 'arreter') btStop();
    if (['connecter', 'deconnecter', 'oublier'].includes(action)) {
      if (!estMac(cible)) throw Error('Appareil inconnu.');
      if (action === 'connecter') await btConnecter(cible);
      else await bt(action === 'oublier' ? 'remove' : 'disconnect', cible);
    }
    const lister = async filtre => (await bt('devices', ...(filtre ? [filtre] : []))).out.split('\n')
      .map(l => l.match(/^Device\s+(\S+)\s+(.+)$/)).filter(Boolean).map(m => ({ mac: m[1], nom: m[2].trim() }));
    const [tous, apparies, connectes] = await Promise.all([lister(), lister('Paired'), lister('Connected')]);
    const P = new Set(apparies.map(d => d.mac)), C = new Set(connectes.map(d => d.mac));
    // Sans nom, bluetoothctl affiche l'adresse (AA-BB-…) : ces appareils-là ne sont pas proposés.
    const appareils = tous.filter(d => P.has(d.mac) || !/^([0-9A-F]{2}-){5}[0-9A-F]{2}$/i.test(d.nom))
      .map(d => ({ ...d, apparie: P.has(d.mac), connecte: C.has(d.mac) }));
    return { ok: true, present: true, allume, recherche: !!btSession, appareils };
  });

  // ── Alimentation ──
  handle('alimentation', async action => {
    if (!['eteindre', 'redemarrer', 'veille'].includes(action)) throw Error('Action inconnue.');
    const r = await run('systemctl', [action === 'eteindre' ? 'poweroff' : action === 'redemarrer' ? 'reboot' : 'suspend']);
    if (!r.ok) throw Error('Le système a refusé : ' + (r.err.split('\n')[0] || 'droits insuffisants'));
    return { ok: true };
  });

  return { attach, guardDownloads, setMode };
}

module.exports = { createOsSalon };
