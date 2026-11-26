// JMH 8 · Accueil : grande affiche « Ajouté récemment » construite à partir du dernier film de la collection.
// Ne modifie pas la logique de home.js : on lit les cartes qu'il affiche et on réutilise leurs actions.
(() => {
  'use strict';
  const page = document.getElementById('homePage');
  const recent = document.getElementById('homeRecentFilms');
  if (!page || !recent) return;

  const hero = document.createElement('section');
  hero.className = 'd8-hero';
  hero.setAttribute('aria-label', 'Film à l’affiche');
  hero.hidden = true;
  hero.innerHTML = `
    <div class="d8-hero-backdrop" aria-hidden="true"></div>
    <div class="d8-hero-copy">
      <span class="d8-hero-eyebrow">Ajouté récemment</span>
      <h1 class="d8-hero-title"></h1>
      <p class="d8-hero-meta"></p>
      <div class="d8-hero-actions">
        <button type="button" class="primary d8-hero-play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>Lecture</button>
        <button type="button" class="secondary d8-hero-info">Voir la fiche</button>
      </div>
    </div>
    <div class="d8-hero-poster" aria-hidden="true"></div>`;
  page.prepend(hero);

  const title = hero.querySelector('.d8-hero-title'), meta = hero.querySelector('.d8-hero-meta');
  const backdrop = hero.querySelector('.d8-hero-backdrop'), poster = hero.querySelector('.d8-hero-poster');
  let card = null;

  function update() {
    card = recent.querySelector('.home-film-card[data-home-movie]');
    if (!card) { hero.hidden = true; return; }
    const name = card.querySelector('strong')?.textContent.trim() || '';
    const genre = card.querySelector('small')?.textContent.trim() || '';
    const image = card.querySelector('img')?.getAttribute('src') || '';
    title.textContent = name;
    meta.textContent = genre ? genre + ' · dans ta collection' : 'Dans ta collection';
    const url = image ? `url("${image.replace(/"/g, '%22')}")` : 'none';
    backdrop.style.backgroundImage = url;
    poster.style.backgroundImage = url;
    poster.hidden = !image;
    hero.hidden = false;
  }
  // La carte ouvre la fiche ; « Lecture » passe la demande de lecture au même mécanisme (data-play).
  hero.querySelector('.d8-hero-info').addEventListener('click', () => card?.click());
  hero.querySelector('.d8-hero-play').addEventListener('click', async () => {
    const id = card?.dataset.homeMovie;
    if (!id) return;
    try { await window.navigateWorkspace('cinemaPage'); await window.JMHCinema.open(id, true); }
    catch (error) { window.toast?.(error.message); }
  });
  new MutationObserver(update).observe(recent, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  update();
})();
