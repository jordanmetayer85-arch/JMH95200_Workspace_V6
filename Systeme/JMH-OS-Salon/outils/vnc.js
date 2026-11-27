// Pilote la VM de test par le serveur VNC intégré à VMware (RemoteDisplay.vnc.* dans le .vmx).
// Usage : node vnc.js [--port 5911] commande… ; commandes enchaînées dans l'ordre :
//   shot FICHIER.png          capture de l'écran
//   type "texte"              tape du texte (converti pour un clavier français AZERTY dans la VM)
//   key ctrl+alt+F2           appuie sur une touche ou une combinaison
//   click X Y [droit]         clic (gauche par défaut) ; dblclick X Y ; move X Y
//   scroll X Y haut|bas [n]   molette
//   wait MILLISECONDES
// Aucun mot de passe ici : le serveur VNC n'écoute que sur 127.0.0.1.
'use strict';
const net = require('net'), zlib = require('zlib'), fs = require('fs');

const args = process.argv.slice(2);
let port = 5911, layout = 'fr';
if (args[0] === '--port') { port = Number(args[1]); args.splice(0, 2); }
if (args[0] === '--us') { layout = 'us'; args.shift(); }

const KEYS = {
  enter: 0xff0d, return: 0xff0d, tab: 0xff09, esc: 0xff1b, escape: 0xff1b, backspace: 0xff08, delete: 0xffff, suppr: 0xffff,
  up: 0xff52, down: 0xff54, left: 0xff51, right: 0xff53, home: 0xff50, end: 0xff57, pageup: 0xff55, pagedown: 0xff56,
  space: 0x20, ctrl: 0xffe3, alt: 0xffe9, shift: 0xffe1, super: 0xffeb, win: 0xffeb, altgr: 0xffea
};
for (let i = 1; i <= 12; i++) KEYS['f' + i] = 0xffbd + i;

// La VM est en AZERTY et VMware ne regarde que la position de la touche (keysym minuscule US) :
// pour chaque caractère, on donne la touche QWERTY et les modificateurs à tenir (s = Maj, g = AltGr).
const FR = {};
const put = (chars, keys, mod) => [...chars].forEach((c, i) => { if (c !== '·') FR[c] = [keys[i], mod]; });
put('&é"\'(-è_çà)=', '1234567890-=', '');
put('1234567890°+', '1234567890-=', 's');
put('·~#{[|`\\^@]}', '1234567890-=', 'g');
put('azertyuiopqsdfghjklmwxcvbn', 'qwertyuiopasdfghjkl;zxcvbn', '');
put('AZERTYUIOPQSDFGHJKLMWXCVBN', 'qwertyuiopasdfghjkl;zxcvbn', 's');
put(',;:!ù*$', "m,./'\\]", '');
put('?./§%µ£¨', "m,./'\\][", 's');
put(' ', ' ', '');
function keysymOf(ch) { return ch.charCodeAt(0); }

(async () => {
  const sock = net.connect(port, '127.0.0.1');
  let buf = Buffer.alloc(0), waiters = [];
  sock.on('data', d => { buf = Buffer.concat([buf, d]); pump(); });
  sock.on('error', e => { console.error('VNC :', e.message); process.exit(1); });
  function pump() { while (waiters.length && buf.length >= waiters[0].n) { const w = waiters.shift(); const out = buf.subarray(0, w.n); buf = buf.subarray(w.n); w.res(out); } }
  const read = n => new Promise(res => { waiters.push({ n, res }); pump(); });
  const send = b => sock.write(b);
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // Poignée de main RFB 3.8, sans authentification.
  const ver = (await read(12)).toString();
  send(Buffer.from('RFB 003.008\n'));
  if (ver >= 'RFB 003.007') {
    const n = (await read(1))[0]; const types = [...await read(n)];
    if (!types.includes(1)) throw Error('le serveur VNC demande un mot de passe (types ' + types + ')');
    send(Buffer.from([1]));
  }
  const result = (await read(4)).readUInt32BE(0); if (result) throw Error('connexion VNC refusée');
  send(Buffer.from([1]));
  const init = await read(24); const W = init.readUInt16BE(0), H = init.readUInt16BE(2);
  await read(init.readUInt32BE(20));
  // Pixels : 32 bits, petit-boutiste, rouge en 16, vert en 8, bleu en 0.
  const pf = Buffer.from([0, 0, 0, 0, 32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 16, 8, 0, 0, 0, 0]);
  send(pf);
  const enc = Buffer.alloc(8); enc[0] = 2; enc.writeUInt16BE(1, 2); enc.writeInt32BE(0, 4); send(enc);

  let mx = 0, my = 0;
  const pointer = (mask, x, y) => { const b = Buffer.alloc(6); b[0] = 5; b[1] = mask; b.writeUInt16BE(x, 2); b.writeUInt16BE(y, 4); send(b); mx = x; my = y; };
  const keyev = (down, sym) => { const b = Buffer.alloc(8); b[0] = 4; b[1] = down ? 1 : 0; b.writeUInt32BE(sym, 4); send(b); };
  const tap = async (syms) => { for (const s of syms) { keyev(true, s); await sleep(15); } for (const s of [...syms].reverse()) { keyev(false, s); await sleep(15); } await sleep(25); };

  async function typeText(text) {
    for (const ch of text) {
      if (ch === '\n') { await tap([KEYS.enter]); continue; }
      if (layout === 'fr' && FR[ch]) { const [k, m] = FR[ch]; await tap([...(m === 's' ? [KEYS.shift] : m === 'g' ? [KEYS.altgr] : []), keysymOf(k)]); continue; }
      await tap([keysymOf(ch)]);
    }
  }
  async function combo(spec) {
    const parts = spec.split('+').map(p => { const l = p.toLowerCase(); if (KEYS[l] !== undefined) return KEYS[l]; const c = layout === 'fr' && FR[p] ? FR[p][0] : p; return keysymOf(c); });
    await tap(parts);
  }

  async function shot(file) {
    const req = Buffer.alloc(10); req[0] = 3; req[1] = 0; req.writeUInt16BE(W, 6); req.writeUInt16BE(H, 8); send(req);
    const fb = Buffer.alloc(W * H * 4);
    for (;;) {
      const t = (await read(1))[0];
      if (t === 0) {
        const h = await read(3); const n = h.readUInt16BE(1);
        for (let i = 0; i < n; i++) {
          const r = await read(12); const x = r.readUInt16BE(0), y = r.readUInt16BE(2), w = r.readUInt16BE(4), hh = r.readUInt16BE(6), e = r.readInt32BE(8);
          if (e !== 0) throw Error('encodage inattendu ' + e);
          const px = await read(w * hh * 4);
          for (let row = 0; row < hh; row++) px.copy(fb, ((y + row) * W + x) * 4, row * w * 4, (row + 1) * w * 4);
        }
        break;
      } else if (t === 2) { /* sonnerie */ } else if (t === 3) { const h = await read(7); await read(h.readUInt32BE(3)); } else if (t === 1) { const h = await read(5); await read(h.readUInt16BE(3) * 6); } else throw Error('message VNC inconnu ' + t);
    }
    const raw = Buffer.alloc((W * 3 + 1) * H);
    for (let y = 0; y < H; y++) { const o = y * (W * 3 + 1); raw[o] = 0; for (let x = 0; x < W; x++) { const s = (y * W + x) * 4; raw[o + 1 + x * 3] = fb[s + 2]; raw[o + 2 + x * 3] = fb[s + 1]; raw[o + 3 + x * 3] = fb[s]; } }
    const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
    fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
    console.log(`capture ${W}x${H} → ${file}`);
  }

  for (let i = 0; i < args.length;) {
    const cmd = args[i++];
    if (cmd === 'shot') await shot(args[i++]);
    else if (cmd === 'type') await typeText(args[i++]);
    else if (cmd === 'key') await combo(args[i++]);
    else if (cmd === 'wait') await sleep(Number(args[i++]));
    else if (cmd === 'move') { pointer(0, +args[i++], +args[i++]); await sleep(50); }
    else if (cmd === 'click' || cmd === 'dblclick') {
      const x = +args[i++], y = +args[i++]; let mask = 1; if (args[i] === 'droit') { mask = 4; i++; }
      pointer(0, x, y); await sleep(40);
      for (let k = 0; k < (cmd === 'dblclick' ? 2 : 1); k++) { pointer(mask, x, y); await sleep(60); pointer(0, x, y); await sleep(80); }
    } else if (cmd === 'scroll') {
      const x = +args[i++], y = +args[i++], dir = args[i++]; const n = /^\d+$/.test(args[i] || '') ? +args[i++] : 3;
      for (let k = 0; k < n; k++) { pointer(dir === 'haut' ? 8 : 16, x, y); await sleep(30); pointer(0, x, y); await sleep(30); }
    } else throw Error('commande inconnue : ' + cmd);
  }
  console.log(`écran ${W}x${H}, pointeur ${mx},${my}`);
  sock.end(); setTimeout(() => process.exit(0), 100);
})().catch(e => { console.error('ÉCHEC', e.message); process.exit(1); });
