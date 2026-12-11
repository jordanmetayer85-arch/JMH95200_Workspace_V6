# Carnet du projet (napkin)

## Règles de tenue
- Re-trier à chaque lecture, garder seulement ce qui revient souvent.
- 10 entrées maximum par rubrique, chacune avec une date et un « À faire ».

## Exécution et vérification (priorité haute)
1. **[2026-11-29] Vérifier le client web par captures, pas à l'œil**
   À faire : `node jmh-refonte/capture.js <design> pc,mobile homePage` (serveur de démo port 3108), puis lire les PNG de `jmh-refonte/captures8/<design>/`.
2. **[2026-11-29] JMH OS Salon : boucle VM**
   À faire : `node outils/fabriquer-paquet.js`, puis `vmrun reset … hard` dans un appel Bash séparé (enchaîné avec vnc.js, la sortie se perd), puis `node outils/vnc.js wait 150000 shot F.png`.

## Shell et scripts
1. **[2026-11-29] L'outil Bash avale les doubles barres obliques inverses dans les heredocs et node -e**
   À faire : écrire les scripts qui contiennent des chemins Windows avec l'outil Write (ou String.fromCharCode(92)).
2. **[2026-11-29] Plusieurs fichiers sont en CRLF (design8.js, home.css, bureau.html…)**
   À faire : dans un script de remplacement, convertir `\n` en `\r\n` si le fichier contient `\r\n`, et toujours `s.replace(a, () => b)`.

## Pièges du code
1. **[2026-11-29] Ton NAS : nas-server.cjs ne contient plus ton partage Windows par défaut**
   À faire : avant de déployer nas-server.cjs ou media-paths.js sur le NAS, ajouter JMH_NAS_CLIENT_SHARE (le partage Windows du NAS, de la forme `\\adresse\JMH`) dans l'application TrueNAS (sinon l'ouverture des films avec le lecteur Windows s'arrête).
2. **[2026-11-29] Adresse du NAS du client Windows : Serveur/code/installation-defaults.local.json (non publié)**
   À faire : ne jamais remettre d'adresse dans installation-defaults.json ; le paquet JMH OS embarque le fichier local.
3. **[2026-11-29] Spécificité de `:is()` = celle de son argument le plus fort (un `#id` l'emporte sur tout)**
   À faire : pour un style partagé facile à surcharger, utiliser `:where()`.
4. **[2026-11-29] Bureau OS Salon : CSP `style-src 'self'`**
   À faire : pas d'attribut `style="…"` dans le HTML ; des classes, ou `element.style.setProperty` en JS.
5. **[2026-11-29] Bureau OS Salon dans la VM : `backdrop-filter` sur de grands calques noircit l'écran (rendu logiciel)**
   À faire : assombrir sans flou.

## Consignes de l'utilisateur
1. **[2026-11-29] Tout en français, y compris la boîte de fin de tour**
   À faire : boutons et résumés en français.
2. **[2026-11-29] Rien n'est déployé sur le NAS ni poussé sur GitHub sans accord**
   À faire : montrer des captures, attendre la validation.

## Déploiement NAS (audit 2026-12-11)
1. **[2026-12-11] VPN : adresses désormais hors du code (controlUrl, nasUrl, proxyHost, proxyPort)**
   À faire : avant de redéployer le code serveur du NAS depuis git, ajouter `controlUrl` et `nasUrl` (ou les variables `JMH_VPN_CONTROL_URL`, `JMH_NAS_URL`, `JMH_PROXY_HOST`, `JMH_PROXY_PORT`) dans `controller.json` / l'environnement de l'app TrueNAS, sinon le VPN et Maps ne répondent plus.
2. **[2026-12-11] Migration ancien partage : JMH_LEGACY_NAS_SHARE**
   À faire : définir `JMH_LEGACY_NAS_SHARE=\adresse\JMH` dans l'environnement au moment d'une migration de catalogues depuis l'ancien serveur.
