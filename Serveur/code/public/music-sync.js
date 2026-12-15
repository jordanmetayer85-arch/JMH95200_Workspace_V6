'use strict';
// Playlists synchronisées (administrateur) : réglages et état de la
// synchronisation automatique YouTube / Spotify vers le NAS.
// Page construite avec textContent / createElement uniquement.
(() => {
  const $ = id => document.getElementById(id);
  const DIRIGEANTS = { youtube: 'YouTube', spotify: 'Spotify' };

  function ligne(titre, message, classe) {
    const élément = document.createElement('div'); élément.className = 'music-sync-ligne' + (classe ? ' ' + classe : '');
    const nom = document.createElement('strong'); nom.textContent = titre;
    const détail = document.createElement('small'); détail.textContent = message;
    élément.append(nom, détail);
    return élément;
  }

  function rendreÉtat(état, réglages) {
    const boîte = $('musicSyncÉtat'); boîte.replaceChildren();
    const aperçu = document.createElement('p'); aperçu.className = 'music-sync-apercu';
    if (état.enCours) { aperçu.textContent = 'Synchronisation en cours…'; boîte.append(aperçu); }
    else aperçu.textContent = état.derniereSynchro ? 'Dernière synchronisation : ' + new Date(état.derniereSynchro).toLocaleString('fr-FR') + '.' : 'Jamais synchronisé.';
    boîte.append(aperçu);
    if (!état.configured) { boîte.append(ligne('Aucune playlist réglée', 'Renseigne au moins un lien de playlist ci-dessous.', 'attention')); return; }
    boîte.append(ligne('Titres sur le NAS', String(état.telecharges ?? 0) + ' titre(s) téléchargé(s) depuis les playlists.'));
    for (const t of état.attente || []) boîte.append(ligne(t.titre, t.message, 'attente'));
    for (const t of état.introuvables || []) boîte.append(ligne(t.titre, 'Introuvable sur YouTube après ' + t.essais + ' essai(s). Nouvel essai automatique prévu.', 'attention'));
    for (const t of état.echecs || []) boîte.append(ligne(t.titre, 'Échec : ' + (t.raison || 'raison inconnue'), 'attention'));
    for (const e of (état.erreurs || []).slice(-3)) boîte.append(ligne('Message du serveur', e.message || String(e), 'attention'));
    if (!(état.attente || []).length && !(état.introuvables || []).length && !(état.echecs || []).length && !état.enCours) boîte.append(ligne('Rien en attente', 'Tous les titres des playlists sont sur le NAS.'));
    if (réglages?.youtube) boîte.append(ligne('Playlist YouTube', réglages.youtube));
    if (réglages?.spotify) boîte.append(ligne('Playlist Spotify', réglages.spotify));
  }

  async function charger() {
    if (me?.role !== 'admin') return;
    let état = null, réglages = null;
    try { [état, réglages] = await Promise.all([api('/api/playlist-sync/status'), api('/api/playlist-sync/settings')]); }
    catch (e) { const boîte = $('musicSyncÉtat'); boîte.replaceChildren(); boîte.textContent = e.message; return; }
    $('musicSyncYoutube').value = réglages.youtube || '';
    $('musicSyncSpotify').value = réglages.spotify || '';
    $('musicSyncClientId').value = réglages.spotifyClientId || '';
    $('musicSyncSecret').value = ''; $('musicSyncSecret').placeholder = réglages.spotifySecretEnregistré ? 'enregistré' : '';
    $('musicSyncJeton').value = ''; $('musicSyncJeton').placeholder = réglages.spotifyJetonEnregistré ? 'enregistré' : '';
    $('musicSyncJellyfinUrl').value = réglages.jellyfinUrl || '';
    $('musicSyncJellyfinCle').value = ''; $('musicSyncJellyfinCle').placeholder = réglages.jellyfinCleEnregistrée ? 'enregistré' : '';
    $('musicSyncDossier').value = réglages.nomDossier || '';
    $('musicSyncDelai').value = String(réglages.delaiJours ?? 3);
    rendreÉtat(état, réglages);
    // Pendant une synchronisation, on rafraîchit l'état.
    clearInterval(charger.minuterie);
    if (état.enCours) charger.minuterie = setInterval(() => api('/api/playlist-sync/status').then(e => { rendreÉtat(e, réglages); if (!e.enCours) { clearInterval(charger.minuterie); charger(); } }).catch(() => {}), 3000);
  }

  function ouvrir() {
    if (me?.role !== 'admin') return;
    const dialog = $('musicSyncDialog');
    if (!dialog.open) dialog.showModal();
    void charger();
  }

  document.addEventListener('DOMContentLoaded', () => {
    // La visibilité du bouton est gérée par app.js via la classe admin-only.
    document.addEventListener('click', event => { if (event.target.closest('#musicSyncBtn')) ouvrir(); });
    $('musicSyncClose').addEventListener('click', () => $('musicSyncDialog').close());
    $('musicSyncRun').addEventListener('click', async event => {
      event.preventDefault();
      const bouton = event.currentTarget; bouton.disabled = true;
      try { await api('/api/playlist-sync/run', { method: 'POST' }); toast('Synchronisation lancée.'); void charger(); }
      catch (e) { toast(e.message); }
      bouton.disabled = false;
    });
    $('musicSyncForm').addEventListener('submit', async event => {
      event.preventDefault();
      const bouton = event.target.querySelector('button[type="submit"]'); bouton.disabled = true;
      try {
        await api('/api/playlist-sync/settings', {
          method: 'PUT',
          body: JSON.stringify({
            youtube: $('musicSyncYoutube').value.trim(), spotify: $('musicSyncSpotify').value.trim(),
            spotifyClientId: $('musicSyncClientId').value.trim(), spotifyClientSecret: $('musicSyncSecret').value,
            spotifyRefreshToken: $('musicSyncJeton').value, jellyfinUrl: $('musicSyncJellyfinUrl').value.trim(), jellyfinApiKey: $('musicSyncJellyfinCle').value, nomDossier: $('musicSyncDossier').value.trim(),
            delaiJours: Number($('musicSyncDelai').value)
          })
        });
        $('musicSyncSecret').value = ''; $('musicSyncJeton').value = ''; $('musicSyncJellyfinCle').value = '';
        toast('Réglages enregistrés.'); void charger();
      } catch (e) { toast(e.message); }
      bouton.disabled = false;
    });
  });
})();
