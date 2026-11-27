// JMH OS Salon : le « bureau » autour de JMH (barre des tâches, menu, écran d'accueil, Wi-Fi, son, extinction).
// Chargé seulement sous Linux avec l'option --jmh-os-salon (voir Systeme/JMH-OS-Salon/systeme/jmh-session).
// La fenêtre de JMH garde sa page ; on y ajoute une seconde vue (le bureau), posée en bas ou par-dessus.
'use strict';
const path = require('path');
const { execFile } = require('child_process');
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
const fields = line => line.split(/(?<!\\):/).map(v => v.replace(/\\:/g, ':').replace(/\\\\/g, '\\'));

function createOsSalon({ app, health }) {
  let win = null, page = null, web = null, bureau = null, mode = 'accueil', current = 'jmh', webPlein = false, hooks = {}, logged = false;
  const ouverts = new Set();          // applications ouvertes (boutons de la barre des tâches)
  const ACCUEIL_WEB = 'https://www.google.com/';

  // La vue de la page JMH n'expose pas toujours « webContents » : on passe par la fenêtre.
  const contenu = v => !v ? null : v === page ? (win && !win.isDestroyed() ? win.webContents : null) : v.webContents;

  // Modes : « accueil » (bureau plein écran), « jmh » / « web » (application au-dessus de la barre), « menu » (panneau ouvert).
  function layout() {
    if (!win || win.isDestroyed() || !page || !bureau) return;
    const [w, h] = win.getContentSize();
    const tout = { x: 0, y: 0, width: w, height: h }, haut = { x: 0, y: 0, width: w, height: Math.max(0, h - BAR) };
    const appli = mode !== 'accueil';
    page.setVisible(appli); page.setBounds(haut);
    if (web) { web.setVisible(appli && current === 'web'); web.setBounds(webPlein ? tout : haut); }
    bureau.setVisible(!(webPlein && current === 'web' && mode !== 'menu'));
    bureau.setBounds(mode === 'accueil' || mode === 'menu' ? tout : { x: 0, y: h - BAR, width: w, height: BAR });
    if (mode === 'accueil' || mode === 'menu') bureau.webContents.focus(); else contenu(current === 'web' && web ? web : page)?.focus();
    // Sous Cage (rendu logiciel), une vue redimensionnée n'est pas toujours redessinée : on force.
    for (const t of [30, 200, 600]) setTimeout(() => { for (const v of [bureau, page, web]) { const c = contenu(v); if (c && !c.isDestroyed()) c.invalidate(); } }, t);
    if (!logged) { logged = true; console.log('[JMH OS] bureau', JSON.stringify({ mode, current, fenetre: [w, h], page: page.getBounds(), bureau: bureau.getBounds() })); }
  }
  async function setMode(next) {
    if (next === 'barre') next = ouverts.has(current) ? current : 'accueil';
    next = ['accueil', 'menu', 'jmh', 'web'].includes(next) ? next : 'jmh';
    if (next === 'web') ouvrirWeb();
    // Sous Cage, la transparence entre deux vues s'affiche en noir : pour le menu, le bureau couvre tout
    // et montre en fond une image figée de l'application ouverte.
    if (next === 'menu' && mode !== 'menu' && mode !== 'accueil') {
      const vue = current === 'web' && web ? web : page;
      try { const image = await contenu(vue).capturePage(); bureau?.webContents.send('os:fond', image.isEmpty() ? '' : image.toDataURL()); } catch { bureau?.webContents.send('os:fond', ''); }
    }
    if (next === 'jmh' || next === 'web') { current = next; ouverts.add(next); }
    mode = next;
    logged = false; layout(); setTimeout(layout, 100);
    bureau?.webContents.send('os:mode', { mode, app: current, ouverts: [...ouverts] });
  }
  const toggleMenu = () => setMode(mode === 'menu' ? 'barre' : 'menu');
  // Fermer une application : le navigateur est détruit (pages, sons, mémoire) ; JMH est rechargé (la lecture s'arrête).
  async function fermerAppli(nom) {
    if (nom === 'web' && web) {
      const vue = web; web = null; webPlein = false;
      try { win?.contentView.removeChildView(vue); } catch {}
      try { vue.webContents.close(); } catch {}
    } else if (nom === 'jmh' && win && !win.isDestroyed()) win.webContents.reload();
    ouverts.delete(nom);
    const autre = nom === 'web' ? 'jmh' : 'web';
    if (current === nom) current = ouverts.has(autre) ? autre : 'jmh';
    await setMode(mode === 'accueil' || !ouverts.has(current) ? 'accueil' : current);
  }
  const touches = (event, input) => { if (input.type === 'keyDown' && input.key === 'Meta') { event.preventDefault(); toggleMenu(); } };

  // ── Navigateur internet : moteur Chromium d'Electron, session séparée de JMH (cookies et comptes à part) ──
  function etatWeb() {
    if (!web || !bureau) return;
    const c = web.webContents, h = c.navigationHistory;
    bureau.webContents.send('os:web', { url: c.getURL(), titre: c.getTitle(), retour: h.canGoBack(), avant: h.canGoForward(), charge: c.isLoading() });
  }
  function ouvrirWeb(url) {
    if (!win) return;
    if (!web) {
      const ses = session.fromPartition('persist:navigateur');
      // Sans « Electron » dans l'identifiant, Google et les autres traitent la page comme Chrome.
      ses.setUserAgent(ses.getUserAgent().replace(/\s?Electron\/\S+/, '').replace(/\s?jmh95200[^\s]*\/\S+/i, ''));
      ses.setPermissionRequestHandler((_c, permission, callback) => callback(['fullscreen', 'clipboard-sanitized-write', 'pointerLock'].includes(permission)));
      guardDownloads(ses);
      web = new WebContentsView({ webPreferences: { session: ses, contextIsolation: true, nodeIntegration: false, sandbox: true } });
      web.setBackgroundColor('#ffffff');
      const root = win.contentView; root.addChildView(web, root.children.indexOf(bureau));
      const c = web.webContents;
      c.setWindowOpenHandler(({ url: cible }) => { if (/^https?:/.test(cible)) c.loadURL(cible); return { action: 'deny' }; });
      for (const e of ['did-navigate', 'did-navigate-in-page', 'page-title-updated', 'did-start-loading', 'did-stop-loading']) c.on(e, etatWeb);
      c.on('enter-html-full-screen', () => { webPlein = true; layout(); });
      c.on('leave-html-full-screen', () => { webPlein = false; layout(); });
      c.on('before-input-event', touches);
      c.loadURL(url || ACCUEIL_WEB).catch(() => {});
      return;
    }
    if (url) web.webContents.loadURL(url).catch(() => {});
  }
  function adresse(texte) {
    const t = String(texte || '').trim(); if (!t) return ACCUEIL_WEB;
    if (/^https?:\/\//i.test(t)) return t;
    if (/^[^\s]+\.[a-z]{2,}(\/.*)?$/i.test(t)) return 'https://' + t;
    return 'https://www.google.com/search?q=' + encodeURIComponent(t);
  }

  // Branche le bureau sur la fenêtre principale de JMH (appelé à chaque création de fenêtre).
  function attach(window, options = {}) {
    hooks = options; win = window; web = null; webPlein = false; current = 'jmh'; ouverts.clear();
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
      const wb = web && !webPlein ? web.getBounds() : null;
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
    win.once('closed', () => { clearInterval(garde); win = null; page = null; web = null; bureau = null; });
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
  handle('fermer', async nom => { if (!['jmh', 'web'].includes(nom)) throw Error('Application inconnue.'); await fermerAppli(nom); return { ok: true }; });
  handle('jmh', async action => {
    if (!win || win.isDestroyed()) return { ok: false, error: 'JMH n’est pas ouvert.' };
    if (action === 'recharger') { win.webContents.reload(); await setMode('jmh'); }
    else if (action === 'connexion') hooks.openSetup?.();
    return { ok: true };
  });
  handle('web', async (action, valeur) => {
    if (action === 'aller') { const url = adresse(valeur); if (web) web.webContents.loadURL(url).catch(() => {}); else ouvrirWeb(url); await setMode('web'); }
    else if (!web) await setMode('web');
    else if (action === 'retour') web.webContents.navigationHistory.goBack();
    else if (action === 'avant') web.webContents.navigationHistory.goForward();
    else if (action === 'recharger') { if (web.webContents.isLoading()) web.webContents.stop(); else web.webContents.reload(); }
    else if (action === 'accueil') web.webContents.loadURL(ACCUEIL_WEB).catch(() => {});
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
