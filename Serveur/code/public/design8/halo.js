// JMH 8 · Design « Halo » : couleur d'accent au choix, raccourci Ctrl/⌘K pour la recherche,
// ouverture animée de l'application et chiffres de l'accueil qui défilent.
(() => {
  'use strict';
  const root = document.documentElement;
  const KEY = 'jmh-halo-accent';
  const ACCENTS = [
    ['corail', 'Corail', '#f0583a'],
    ['violet', 'Violet', '#7c4dff'],
    ['bleu', 'Bleu', '#2f6fed'],
    ['vert', 'Vert', '#0f9f6e'],
    ['rose', 'Rose', '#e2407f']
  ];
  const halo = () => root.dataset.design === 'halo';
  const calme = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- Couleur d'accent ----------
  function lireAccent() { try { return localStorage.getItem(KEY) || 'corail'; } catch { return 'corail'; } }
  function appliquerAccent(id) {
    const choix = ACCENTS.find(a => a[0] === id) || ACCENTS[0];
    if (halo()) root.style.setProperty('--accent', choix[2]); else root.style.removeProperty('--accent');
    document.querySelectorAll('.halo-accents button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.accent === choix[0])));
  }
  function construireAccents() {
    const profil = document.querySelector('.sidebar .profile-card');
    if (!profil || document.querySelector('.halo-accents')) return;
    const bloc = document.createElement('div');
    bloc.className = 'halo-accents';
    bloc.setAttribute('role', 'radiogroup');
    bloc.setAttribute('aria-label', 'Couleur de l’interface');
    bloc.innerHTML = '<span>Couleur</span><div></div>';
    for (const [id, nom, couleur] of ACCENTS) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.accent = id; b.title = nom;
      b.setAttribute('role', 'radio'); b.setAttribute('aria-label', nom);
      b.style.setProperty('--c', couleur);
      b.addEventListener('click', () => { try { localStorage.setItem(KEY, id); } catch {} appliquerAccent(id); });
      bloc.lastElementChild.append(b);
    }
    profil.before(bloc);
  }

  // ---------- Palette de recherche (Ctrl/⌘K) ----------
  let voile = null;
  const champ = () => document.getElementById('globalSearch');
  function ouvrirPalette() {
    const input = champ();
    if (!input || input.closest('.hidden')) return;
    if (halo()) root.classList.add('halo-palette');
    input.focus(); input.select();
  }
  function fermerPalette() { root.classList.remove('halo-palette'); }
  function construireRecherche() {
    const input = champ();
    if (!input || input.parentElement.querySelector('.halo-kbd')) return;
    const kbd = document.createElement('kbd');
    kbd.className = 'halo-kbd';
    kbd.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
    input.after(kbd);
    voile = document.createElement('div');
    voile.className = 'halo-scrim';
    voile.addEventListener('click', () => { fermerPalette(); input.blur(); });
    // Même parent que le champ : le voile reste sous la palette quel que soit l'empilement du cadre.
    input.closest('.global-search').before(voile);
    // On ferme un peu après la perte du focus : le clic sur un résultat doit avoir le temps d'arriver.
    input.closest('.global-search').addEventListener('focusout', () => setTimeout(() => {
      if (!input.closest('.global-search').contains(document.activeElement)) fermerPalette();
    }, 180));
  }
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') { event.preventDefault(); ouvrirPalette(); }
    else if (event.key === 'Escape' && root.classList.contains('halo-palette')) { fermerPalette(); champ()?.blur(); }
  });

  // ---------- Ouverture animée (une fois par session) ----------
  function surveillerOuverture() {
    const app = document.getElementById('appView');
    if (!app) return;
    const essai = () => {
      if (app.classList.contains('hidden') || !halo() || calme.matches) return;
      try { if (sessionStorage.getItem('jmh-halo-ouvert')) return; sessionStorage.setItem('jmh-halo-ouvert', '1'); } catch {}
      app.classList.add('halo-reveal');
      app.addEventListener('animationend', () => app.classList.remove('halo-reveal'), { once: true });
    };
    new MutationObserver(essai).observe(app, { attributes: true, attributeFilter: ['class'] });
    essai();
  }

  // ---------- Chiffres de l'accueil ----------
  function animerChiffres() {
    const stats = document.getElementById('homeStats');
    if (!stats) return;
    new MutationObserver(() => {
      if (!halo() || calme.matches) return;
      for (const strong of stats.querySelectorAll('.home-stat strong')) {
        const cible = Number(strong.textContent.replace(/\D/g, ''));
        if (!cible) continue;
        const debut = performance.now(), duree = 1100;
        const pas = maintenant => {
          const t = Math.min(1, (maintenant - debut) / duree), e = 1 - Math.pow(1 - t, 3);
          strong.textContent = Math.round(cible * e).toLocaleString('fr-FR');
          if (t < 1) requestAnimationFrame(pas);
        };
        requestAnimationFrame(pas);
      }
    }).observe(stats, { childList: true });
  }

  window.addEventListener('jmh:design', () => { appliquerAccent(lireAccent()); if (!halo()) fermerPalette(); });
  document.addEventListener('DOMContentLoaded', () => {
    construireAccents();
    construireRecherche();
    appliquerAccent(lireAccent());
    surveillerOuverture();
    animerChiffres();
  });
})();
