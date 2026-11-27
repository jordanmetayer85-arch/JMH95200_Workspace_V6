// JMH 8 · Page Musique en trois colonnes : bibliothèque à gauche, contenu au centre, « En cours » à droite.
// Le moteur de la musique (music.js) reste seul maître des données : ce fichier ne fait que déplacer
// le contenu existant dans une grille et dessiner les deux colonnes à partir de JMHMusic.snapshot().
// Les colonnes sont redessinées sur l'événement « jmh:music-state » (aucun observateur de page : pas de boucle).
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = String(text); return n; };
  const PALETTE = [['#ffb547', '#ff5f6d'], ['#3a2c5a', '#9b6bff'], ['#0f3d3a', '#2ee6c5'], ['#5a1f2c', '#ff7a59'], ['#1c2a4a', '#5b8cff'], ['#46310f', '#e8c45a'], ['#381248', '#ff6fd8']];
  const ICON = {
    plus: 'M12 5v14M5 12h14', heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
    notes: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', eq: 'M6 18V9M12 18V5M18 18v-7'
  };
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  function tint(node, seed) {
    let h = 0; for (const c of String(seed || 'JMH')) h = ((h << 5) - h + c.charCodeAt(0)) | 0;
    const [a, b] = PALETTE[Math.abs(h) % PALETTE.length];
    node.style.background = `linear-gradient(135deg, ${a}, ${b})`;
  }
  function cover(cls, src, seed, round = false) {
    const box = el('span', cls + (round ? ' is-round' : '')); tint(box, seed);
    if (src) { const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.src = src; img.addEventListener('error', () => img.remove(), { once: true }); box.append(img); }
    return box;
  }

  let lib, now, built = false, view = 'playlists';

  function build() {
    const page = $('musicPage'), content = $('musicContent');
    if (built || !page || !content) return;
    built = true;
    const layout = el('div', 'm8-layout'), main = el('div', 'm8-main');
    lib = el('aside', 'm8-col m8-lib'); lib.setAttribute('aria-label', 'Ma bibliothèque musicale');
    now = el('aside', 'm8-col m8-now'); now.setAttribute('aria-label', 'En cours de lecture');
    content.before(layout);
    main.append(content);
    layout.append(lib, main, now);
    page.classList.add('m8-page');
    // Les boutons de la colonne de gauche.
    lib.addEventListener('click', event => {
      const chip = event.target.closest('[data-m8-view]');
      if (chip) { view = chip.dataset.m8View; draw(); return; }
      const item = event.target.closest('[data-m8-open]');
      if (item) { window.JMHMusic?.showCollection(item.dataset.m8Open, item.dataset.m8Playlist || null); return; }
      if (event.target.closest('[data-m8-create]')) $('musicNewPlaylistBtn')?.click();
    });
    now.addEventListener('click', event => {
      const next = event.target.closest('[data-m8-play]');
      if (next) { const snap = window.JMHMusic?.snapshot(); window.JMHMusic?.playById(next.dataset.m8Play, snap?.queue?.length ? snap.queue : null); return; }
      if (event.target.closest('[data-m8-details]')) $('musicDockArtwork')?.click();
    });
  }

  function drawLibrary(snap) {
    const head = el('div', 'm8-lib-head'), create = el('button', 'm8-create');
    create.type = 'button'; create.dataset.m8Create = '1'; create.innerHTML = svg(ICON.plus) + '<span>Créer</span>';
    create.hidden = !$('musicNewPlaylistBtn') || $('musicNewPlaylistBtn').classList.contains('hidden');
    head.append(el('h2', '', 'Bibliothèque'), create);
    const chips = el('div', 'm8-chips'); chips.setAttribute('role', 'tablist');
    for (const [id, label] of [['playlists', 'Playlists'], ['collections', 'Collections']]) {
      const chip = el('button', 'm8-chip' + (view === id ? ' is-active' : ''), label);
      chip.type = 'button'; chip.dataset.m8View = id; chip.setAttribute('role', 'tab'); chip.setAttribute('aria-selected', String(view === id));
      chips.append(chip);
    }
    const list = el('div', 'm8-lib-list');
    const row = (open, playlistId, art, title, sub, active) => {
      const button = el('button', 'm8-lib-item' + (active ? ' is-active' : ''));
      button.type = 'button'; button.dataset.m8Open = open; if (playlistId) button.dataset.m8Playlist = playlistId;
      if (active) button.setAttribute('aria-current', 'true');
      const copy = el('span', 'm8-lib-copy'); copy.append(el('b', '', title), el('small', '', sub));
      button.append(art, copy);
      if (active && snap.current && !snap.paused) button.insertAdjacentHTML('beforeend', '<span class="m8-eq">' + svg(ICON.eq) + '</span>');
      return button;
    };
    const heart = el('span', 'm8-cover m8-cover-liked'); heart.innerHTML = svg(ICON.heart);
    list.append(row('favorite', null, heart, 'Titres aimés', `Collection · ${snap.favoriteCount.toLocaleString('fr-FR')} titre${snap.favoriteCount > 1 ? 's' : ''}`, snap.filter === 'favorite'));
    if (view === 'collections') {
      const all = el('span', 'm8-cover m8-cover-all'); all.innerHTML = svg(ICON.notes);
      list.append(row('all', null, all, 'Toute la bibliothèque', `${snap.trackCount.toLocaleString('fr-FR')} titres`, snap.filter === 'all' && !snap.playlistId));
      const lists = el('span', 'm8-cover m8-cover-all'); lists.innerHTML = svg(ICON.eq);
      list.append(row('playlists', null, lists, 'Toutes mes playlists', `${snap.playlists.length} playlist${snap.playlists.length > 1 ? 's' : ''}`, snap.filter === 'playlists' && !snap.playlistId));
    } else {
      for (const p of snap.playlists) list.append(row('playlists', p.id, cover('m8-cover', p.cover, p.seed), p.name, `Playlist · ${p.count.toLocaleString('fr-FR')} titre${p.count > 1 ? 's' : ''}`, snap.playlistId === p.id));
      if (!snap.playlists.length) list.append(el('p', 'm8-empty', 'Pas encore de playlist. Crée la première avec « Créer ».'));
    }
    lib.replaceChildren(head, chips, list);
  }

  function drawNow(snap) {
    const t = snap.current;
    if (!t) {
      const empty = el('div', 'm8-now-empty');
      empty.append(el('span', 'm8-now-icon', '♪'), el('b', '', 'Rien en lecture'), el('small', '', 'Choisis un titre au centre : il s’affichera ici, en grand.'));
      now.replaceChildren(el('h3', 'm8-now-label', 'En cours'), empty);
      return;
    }
    const big = cover('m8-now-cover', t.cover, t.seed);
    const open = el('button', 'm8-now-open'); open.type = 'button'; open.dataset.m8Details = '1'; open.setAttribute('aria-label', 'Ouvrir la fiche de ' + t.title); open.append(big);
    const title = el('div', 'm8-now-title'); title.append(el('b', '', t.title));
    if (t.favorite) { const fav = el('span', 'm8-now-fav'); fav.innerHTML = svg(ICON.heart); fav.title = 'Dans tes favoris'; title.append(fav); }
    const parts = [el('h3', 'm8-now-label', snap.paused ? 'En pause' : 'En cours'), open, title, el('small', 'm8-now-artist', `${t.artist} · ${t.album}`)];
    if (snap.upNext.length) {
      const card = el('div', 'm8-next'); card.append(el('h4', '', 'À suivre'));
      for (const n of snap.upNext) {
        const item = el('button', 'm8-next-item'); item.type = 'button'; item.dataset.m8Play = n.id; item.setAttribute('aria-label', 'Écouter ' + n.title);
        const copy = el('span', 'm8-lib-copy'); copy.append(el('b', '', n.title), el('small', '', n.artist));
        item.append(cover('m8-cover m8-cover-s', n.cover, n.seed), copy); card.append(item);
      }
      parts.push(card);
    }
    now.replaceChildren(...parts);
  }

  let last = '';
  function draw() {
    if (!built || !window.JMHMusic?.snapshot) return;
    const snap = window.JMHMusic.snapshot();
    // On ne redessine que si quelque chose a changé (la lecture envoie l'événement souvent).
    const key = JSON.stringify([view, snap.filter, snap.playlistId, snap.trackCount, snap.favoriteCount, snap.playlists, snap.current, snap.paused, snap.upNext]);
    if (key === last) return;
    last = key;
    drawLibrary(snap); drawNow(snap);
  }

  document.addEventListener('DOMContentLoaded', () => { build(); draw(); });
  window.addEventListener('jmh:music-state', draw);
})();
