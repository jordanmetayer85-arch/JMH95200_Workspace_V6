# Graph Report - JMH95200_Workspace_V6  (2026-11-29)

## Corpus Check
- 178 files · ~124,341 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 60 file(s) not represented in the graph (top: .css 24, (none) 16, .woff2 4)

## Summary
- 1997 nodes · 3487 edges · 151 communities (108 shown, 43 thin omitted)
- Extraction: 88% EXTRACTED · 12% INFERRED · 0% AMBIGUOUS · INFERRED: 419 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `6300b37d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- index.js
- docker-publish.yml
- music-covers.js
- tv.ps1
- Allègement télé Android TV / Google TV
- fabriquer-paquet.js
- app.cjs
- INSTALLATION_SIMPLE.md
- open-space
- code/server.js
- evolution.js
- code/public/music.js
- serveur-installation.js
- createAuthority
- app/windows-audio.cs
- secure-server.js
- code/public/refonte.js
- app/public/owner-qr.js
- createMusicRouter
- pave-tactile.c
- code/package.json
- code/electron-main.js
- request-security.js
- m/app.js
- serveur-installation.js
- authority-bootstrap.js
- halo.js
- ref_node_crypto
- pages8.js
- code/public/cinema.js
- nas-server.cjs
- atelier-client.js
- vnc.js
- code/desktop-updater.js
- code/public/app.js
- atelier-update/public/app.js
- settings8.js
- browser-transcoder.js
- JMH OS Salon
- code/atelier-service.js
- bureau.js
- Blocks
- code/public/private-vault.js
- authority-server.js
- readJson
- desktop-agent.cjs
- arcade-pocket/app.mjs
- code/public/authority.js
- cinema-library-storage.js
- createPosterService
- jmh-os-setup.sh
- createMusicDurationIndex
- createStorageSearch
- createDesktopAgent
- design74.js
- code/public/workspace-core.js
- createDesktopUpdater
- createAtelierClient
- installation-defaults.js
- api
- preparer-cle.js
- code/public/navigation.js
- ref_fs
- ref_node_fs
- ref_node_fs
- finitions.js
- app/remote-access-server.js
- code/music-library-storage.js
- createNasBridge
- app/catalog-response.js
- code/public/gallery.js
- code/desktop-health.js
- enterApp
- FileStore
- atelier-client.js
- getStorageRoot
- loadStorage
- design75.js
- NavigationHistory
- code/public/user-wizard.js
- code/public/vault-crypto.js
- code/password-onboarding.js
- code/public/atelier/app.js
- attachments.js
- code/public/tools.js
- vpn-server.js
- nas-bridge.cjs
- maintenance-artwork-manifest.cjs
- code/public/mini-games.js
- code/public/moderation-appeals.js
- code/vpn-proxy.ps1
- installation-profile.js
- createPlaybackCache
- createPrivateVault
- atelier-update/public/dictation.js
- public/images.js
- code/authority-transfer.js
- code/public/atelier/dictation.js
- atelier/images.js
- egaliseur71.js
- code/public/local-accounts.js
- createOsSalon
- upload-limits.js
- code/connection-setup.js
- createLocalLoginVault
- code/nas-remap-catalogues.cjs
- atelier/desktop-approval.js
- audit72.js
- code/public/personal-space.js
- code/public/atelier-page.js
- cinema-player.js
- search
- code/public/password-onboarding.js
- public/desktop-approval.js
- ajustements.js
- code/public/home.js
- code/public/settings-tools.js
- solitaire71.js
- atelier-chat-input.js
- code/public/library-search.js
- code/public/vpn-credentials.js
- cleanupUpdateTemporary
- manifest.json
- code/public/dictation.js
- galerie71.js
- wire
- code/public/vault-stream-worker.js
- code/public/vpn-verification.js
- createWindowsDictation
- code/public/sw.js

## God Nodes (most connected - your core abstractions)
1. `createAuthority()` - 41 edges
2. `wire()` - 31 edges
3. `createOsSalon()` - 23 edges
4. `createPosterService()` - 23 edges
5. `createCinemaRouter()` - 23 edges
6. `render()` - 21 edges
7. `createMusicRouter()` - 21 edges
8. `render()` - 20 edges
9. `api()` - 20 edges
10. `wire()` - 17 edges

## Surprising Connections (you probably didn't know these)
- `navigateWorkspace()` --indirect_call--> `loadStorage()`  [INFERRED]
  Serveur/code/public/workspace-core.js → Serveur/code/public/app.js
- `inspect()` --indirect_call--> `build()`  [INFERRED]
  Serveur/code/desktop-updater.js → Serveur/code/storage-search.js
- `newer()` --indirect_call--> `build()`  [INFERRED]
  Serveur/code/desktop-updater.js → Serveur/code/storage-search.js
- `enterApp()` --indirect_call--> `applyAppSettings()`  [INFERRED]
  Serveur/code/public/app.js → Serveur/code/public/workspace-core.js
- `bindWorkspaceControls()` --indirect_call--> `renderEvents()`  [INFERRED]
  Serveur/code/public/workspace-core.js → Serveur/code/public/app.js

## Import Cycles
- None detected.

## Communities (151 total, 43 thin omitted)

### Community 0 - "index.js"
Cohesion: 0.06
Nodes (37): better-sqlite3, cors, dotenv, helmet, jsonwebtoken, morgan, dependencies, bcryptjs@^2.4.3 (+29 more)

### Community 1 - "docker-publish.yml"
Cohesion: 0.08
Nodes (24): runs-on, steps, jobs, build-test-push, name, on, push, workflow_dispatch (+16 more)

### Community 2 - "music-covers.js"
Cohesion: 0.15
Nodes (26): artistsOf(), cleanTrackTitle(), createMusicCoverService(), fetchOne(), file(), grouping(), needs(), remember() (+18 more)

### Community 3 - "tv.ps1"
Cohesion: 0.39
Nodes (5): Accelerer(), Desactiver(), Lister(), Restaurer(), Shell()

### Community 4 - "Allègement télé Android TV / Google TV"
Cohesion: 0.29
Nodes (6): 1. Préparer la télé (une seule fois), 2. Préparer le PC Windows (une seule fois), 3. Utiliser, Allègement télé Android TV / Google TV, Précautions, Télés compatibles

### Community 5 - "fabriquer-paquet.js"
Cohesion: 0.15
Nodes (12): client, CODE, copier(), crypto, DIST, empreinte, { execFileSync }, fs (+4 more)

### Community 6 - "app.cjs"
Cohesion: 0.12
Nodes (29): chat(), connections(), crypto, DATA, desktopAgent, desktopChat(), files, fs (+21 more)

### Community 8 - "open-space"
Cohesion: 0.07
Nodes (27): Faille de sécurité, Licence, Participer à Open Space, Proposer une correction, Quelques règles, Signaler un problème (sans écrire de code), TZ, container_name (+19 more)

### Community 9 - "code/server.js"
Cohesion: 0.03
Nodes (49): ANNOUNCEMENTS_FILE, app, APP_SETTINGS_FILE, AUDIT_FILE, bcrypt, browserTranscoder, canViewMessage(), cinemaRouter (+41 more)

### Community 10 - "evolution.js"
Cohesion: 0.15
Nodes (13): action(), activity(), applyEnergy(), closeMenu(), heartbeat(), localFiles(), onNavigate(), permissions() (+5 more)

### Community 11 - "code/public/music.js"
Cohesion: 0.10
Nodes (55): addedTime(), addToPlaylist(), albumButton(), albumSection(), announce(), applyEqualizer(), art(), captureView() (+47 more)

### Community 12 - "serveur-installation.js"
Cohesion: 0.22
Nodes (9): createClientVpn(), handle(), status(), normalizeVpn(), directPublicIp(), http, https, probeProxy() (+1 more)

### Community 13 - "createAuthority"
Cohesion: 0.12
Nodes (25): createAuthority(), blocked(), catalog(), challengeUser(), gateMedia(), guard(), isVerified(), moderation() (+17 more)

### Community 14 - "app/windows-audio.cs"
Cohesion: 0.11
Nodes (7): JmhWindows, Controls, Enumerator, IDevice, IDevices, IVolume, PowerStatus

### Community 15 - "secure-server.js"
Cohesion: 0.29
Nodes (4): crypto, fs, https, path

### Community 16 - "code/public/refonte.js"
Cohesion: 0.14
Nodes (29): buildMenu(), fitMenu(), placePanel(), refit(), set(), setOpen(), accentOf(), apply() (+21 more)

### Community 17 - "app/public/owner-qr.js"
Cohesion: 0.09
Nodes (3): QRCode(), render(), require()

### Community 18 - "createMusicRouter"
Cohesion: 0.10
Nodes (35): AUDIO_TYPES, createMusicRouter(), absoluteExisting(), availableFile(), catalog(), concurrentMap(), deriveMetadata(), findTrack() (+27 more)

### Community 20 - "code/package.json"
Cohesion: 0.08
Nodes (35): express-session, multer, socket.io, ws, buildMemoryGroups(), crypto, createGalleryRouter(), absolute() (+27 more)

### Community 21 - "code/electron-main.js"
Cohesion: 0.10
Nodes (33): { app, BrowserWindow, shell, dialog, ipcMain, globalShortcut, safeStorage, session, net, Menu, clipboard }, atelierClient, checkNetworkFile, clientVpn, configuredOrigin(), configuring, connectionConfigPath(), createBaseWindow() (+25 more)

### Community 22 - "request-security.js"
Cohesion: 0.22
Nodes (4): createRequestSecurity(), crypto, fs, path

### Community 23 - "m/app.js"
Cohesion: 0.13
Nodes (26): api(), bindPosters(), bindTracks(), cached(), fallbackImage(), filesView(), go(), renderers (+18 more)

### Community 24 - "serveur-installation.js"
Cohesion: 0.25
Nodes (7): DIST, FICHIERS, fs, http, os, path, TYPES

### Community 25 - "authority-bootstrap.js"
Cohesion: 0.13
Nodes (16): bcrypt, bootstrap(), crypto, fs, path, atomic(), ensureAuthorityKeys(), createModerationAppeals() (+8 more)

### Community 26 - "halo.js"
Cohesion: 0.28
Nodes (4): appliquerAccent(), construireAccents(), construireRecherche(), fermerPalette()

### Community 27 - "ref_node_crypto"
Cohesion: 0.11
Nodes (12): crypto, fs, path, path, crypto, fs, path, allowedQuality (+4 more)

### Community 29 - "code/public/cinema.js"
Cohesion: 0.17
Nodes (29): closeDialog(), configurePlayback(), destroy(), detectNative(), editMovie(), favoriteMovie(), importMovies(), init() (+21 more)

### Community 32 - "nas-server.cjs"
Cohesion: 0.25
Nodes (9): configureNas(), crypto, environment_password(), existingDirectory(), firstSetup(), fs, path, startNas() (+1 more)

### Community 33 - "atelier-client.js"
Cohesion: 0.23
Nodes (9): createConnectorUpdater(), local(), plain(), safePath(), update(), crypto, fs, http (+1 more)

### Community 34 - "vnc.js"
Cohesion: 0.11
Nodes (14): createHttpsOnly(), httpsOnly(), isLoopback(), net, safeHost(), args, combo(), FR (+6 more)

### Community 35 - "code/desktop-updater.js"
Cohesion: 0.16
Nodes (12): compareNumbers(), crypto, fs, http, https, manifest(), path, { pipeline } (+4 more)

### Community 36 - "code/public/app.js"
Cohesion: 0.09
Nodes (18): ACCESS_PRESETS, allMessages, dropZone, loadRecipients(), loginFeedback, notificationIcon(), PERMISSION_DEFINITIONS, recipientTag() (+10 more)

### Community 37 - "atelier-update/public/app.js"
Cohesion: 0.13
Nodes (20): addFiles(), addMessage(), api(), attachments, dashboard(), extension(), form, historyMessages (+12 more)

### Community 38 - "settings8.js"
Cohesion: 0.83
Nodes (3): build(), choose(), refresh()

### Community 39 - "browser-transcoder.js"
Cohesion: 0.33
Nodes (6): childProcess, createBrowserTranscoder(), describe(), stream(), fs, path

### Community 40 - "JMH OS Salon"
Cohesion: 0.29
Nodes (6): Ce que fait le système, Installer avec une clé USB Ventoy (sans le PC), Installer (test dans VMware ou sur un PC), JMH OS Salon, Limites de la version 0.1, Organisation des fichiers

### Community 41 - "code/atelier-service.js"
Cohesion: 0.16
Nodes (19): createAtelierRouter(), createImage(), devices(), identity(), inferenceAuth(), limit(), relay(), session() (+11 more)

### Community 42 - "bureau.js"
Cohesion: 0.14
Nodes (19): actionsBt(), afficher(), afficherBt(), afficherMeteo(), afficherSorties(), batterie(), chargerReseau(), dessinerApplis() (+11 more)

### Community 44 - "code/public/private-vault.js"
Cohesion: 0.24
Nodes (20): askSupervision(), closePreview(), configured(), download(), formCard(), importFiles(), loadFiles(), lock() (+12 more)

### Community 45 - "authority-server.js"
Cohesion: 0.15
Nodes (16): base32(), createJournal(), createSecurity(), crypto, decode32(), equal(), fs, hash() (+8 more)

### Community 47 - "readJson"
Cohesion: 0.13
Nodes (23): atelier, authority, backfillUserPermissions(), canAccessStorage(), createNotification(), effectivePermissions(), hasPermission(), normalizePermissions() (+15 more)

### Community 48 - "desktop-agent.cjs"
Cohesion: 0.15
Nodes (15): start(), crypto, fs, path, {spawn,execFile}, {StringDecoder}, ACTION_TOOLS, connectorConfig() (+7 more)

### Community 50 - "arcade-pocket/app.mjs"
Cohesion: 0.21
Nodes (19): cleanup(), definitions, later(), memory(), profile, puzzleGame(), render(), reflex() (+11 more)

### Community 51 - "code/public/authority.js"
Cohesion: 0.26
Nodes (20): button(), copy(), decide(), dialog(), enter(), finishAuth(), header(), inputDialog() (+12 more)

### Community 53 - "cinema-library-storage.js"
Cohesion: 0.19
Nodes (19): categoryFolder(), createFilmUploadRouter(), space(), writable(), createFilmWatcher(), file(), run(), scan() (+11 more)

### Community 54 - "createPosterService"
Cohesion: 0.05
Nodes (64): cleanTitle(), createPosterService(), download(), fetchOne(), file(), findFilmPage(), fromTmdb(), fromWikipedia() (+56 more)

### Community 57 - "createMusicDurationIndex"
Cohesion: 0.70
Nodes (4): createMusicDurationIndex(), duration(), record(), schedule()

### Community 58 - "createStorageSearch"
Cohesion: 0.53
Nodes (5): createStorageSearch(), build(), search(), warm(), normalize()

### Community 59 - "createDesktopAgent"
Cohesion: 0.27
Nodes (10): createDesktopAgent(), cancel(), chat(), event(), reply(), write(), status(), stop() (+2 more)

### Community 60 - "design74.js"
Cohesion: 0.19
Nodes (19): applyRights(), arrangeSettings(), buildApplications(), buildCinemaSettings(), posters(), status(), buildFilmDrop(), enqueue() (+11 more)

### Community 61 - "code/public/workspace-core.js"
Cohesion: 0.16
Nodes (19): applyAppSettings(), appSettings, bindWorkspaceControls(), checkUpdatesAfterLogin(), compareUpdateParts(), currentAnnouncements, currentEvents, currentNotifications (+11 more)

### Community 62 - "createDesktopUpdater"
Cohesion: 0.36
Nodes (12): createDesktopUpdater(), attempted(), attemptPath(), configuredOrigin(), context(), download(), executable(), inspect() (+4 more)

### Community 63 - "createAtelierClient"
Cohesion: 0.67
Nodes (6): createAtelierClient(), command(), identity(), installed(), launch(), local()

### Community 66 - "api"
Cohesion: 0.22
Nodes (19): api(), escapeHtml(), eventAudience(), formatDate(), loadAnnouncements(), loadAudit(), loadDashboard(), loadEventAttendees() (+11 more)

### Community 67 - "preparer-cle.js"
Cohesion: 0.12
Nodes (14): createDownloadRouter(), crypto, fs, path, {spawn}, youtubeUrl(), conf, DIST (+6 more)

### Community 68 - "code/public/navigation.js"
Cohesion: 0.17
Nodes (20): build(), cover(), draw(), drawLibrary(), drawNow(), tint(), anchorOf(), apply() (+12 more)

### Community 69 - "ref_fs"
Cohesion: 0.08
Nodes (20): crypto, fs, path, PHOTO, {spawn}, VIDEO, crypto, fs (+12 more)

### Community 70 - "ref_node_fs"
Cohesion: 0.17
Nodes (8): crypto, fs, path, fs, http, os, path, {spawn}

### Community 71 - "ref_node_fs"
Cohesion: 0.15
Nodes (8): fs, path, fs, createStorageUsage(), get(), scan(), fs, path

### Community 74 - "finitions.js"
Cohesion: 0.24
Nodes (10): applyLogin(), buildPanel(), renderPanel(), save(), tick(), usePhoto(), wallCss(), buildPanel() (+2 more)

### Community 76 - "app/remote-access-server.js"
Cohesion: 0.32
Nodes (6): approvedLink(), createRemoteAccessRouter(), fs, net, path, readState()

### Community 78 - "code/music-library-storage.js"
Cohesion: 0.21
Nodes (11): crypto, fs, migrateMusicDownloads(), path, AUDIO_EXTENSIONS, centralMusicFolder(), copyNewAudio(), createMusicUploadRouter() (+3 more)

### Community 79 - "createNasBridge"
Cohesion: 0.27
Nodes (13): messageEvents(), readJson(), createNasBridge(), connect(), crypt(), equal(), image(), json() (+5 more)

### Community 83 - "app/catalog-response.js"
Cohesion: 0.29
Nodes (5): createCatalogResponder(), crypto, gzip, {promisify}, zlib

### Community 89 - "code/public/gallery.js"
Cohesion: 0.32
Nodes (13): close(), fetchPage(), load(), memories(), open(), pagination(), prime(), query() (+5 more)

### Community 92 - "code/desktop-health.js"
Cohesion: 0.20
Nodes (11): createDesktopHealth(), cpu(), diagnostic(), sensors(), snapshot(), fs, os, path (+3 more)

### Community 94 - "enterApp"
Cohesion: 0.23
Nodes (13): applyMyPermissions(), bindCinemaForUser(), boundedDesktopCall(), canUseScreenCapture(), captureScreenImage(), enterApp(), invalidateStorageCache(), openScreenPreview() (+5 more)

### Community 103 - "atelier-client.js"
Cohesion: 0.18
Nodes (8): crypto, {execFile}, fs, http, path, fs, path, {spawn}

### Community 104 - "getStorageRoot"
Cohesion: 0.22
Nodes (10): ensureAllUserFolders(), ensureTrashDir(), ensureUserFolder(), fileInfo(), getLocalIps(), getStorageRoot(), loadConfig(), resolveStoragePath() (+2 more)

### Community 105 - "loadStorage"
Cohesion: 0.23
Nodes (12): cacheStorage(), cancelStorageRequest(), currentStorageRequest(), fileIcon(), formatBytes(), loadStorage(), renderBreadcrumb(), renderStorageItems() (+4 more)

### Community 106 - "design75.js"
Cohesion: 0.35
Nodes (10): applyRights(), attach(), buildSettings(), decorate(), detailsCover(), dock(), refreshEverywhere(), scheduleRetry() (+2 more)

### Community 108 - "code/public/user-wizard.js"
Cohesion: 0.32
Nodes (9): advance(), copy(), credentialFields(), hide(), loadVault(), open(), paintRights(), rights() (+1 more)

### Community 109 - "code/public/vault-crypto.js"
Cohesion: 0.29
Nodes (7): create(), passwordKey(), recoveryRaw(), recoveryText(), resetPassword(), supervise(), unlock()

### Community 112 - "code/password-onboarding.js"
Cohesion: 0.19
Nodes (13): createCredentialVault(), crypto, fs, path, createPasswordFlow(), begin(), challengeUser(), complete() (+5 more)

### Community 113 - "code/public/atelier/app.js"
Cohesion: 0.25
Nodes (5): api(), devices(), status(), tab(), toast()

### Community 114 - "attachments.js"
Cohesion: 0.33
Nodes (9): addFiles(), clear(), extension(), humanSize(), isTextFile(), readDataUrl(), readText(), renderAttachments() (+1 more)

### Community 115 - "code/public/tools.js"
Cohesion: 0.38
Nodes (8): act(), downloads(), health(), message(), onNavigate(), proxyStatus(), showProxyStatus(), vpn()

### Community 116 - "vpn-server.js"
Cohesion: 0.15
Nodes (16): configureCertificateTrust(), autoCertificate(), crypto, https, publicKeyPin(), tls, verifyPinnedCertificate(), createVpnRouter() (+8 more)

### Community 123 - "nas-bridge.cjs"
Cohesion: 0.20
Nodes (7): crypto, {execFileSync}, fs, http, https, os, path

### Community 124 - "maintenance-artwork-manifest.cjs"
Cohesion: 0.11
Nodes (14): crypto, entries, fs, path, service, stamps, store, tracks (+6 more)

### Community 125 - "code/public/mini-games.js"
Cohesion: 0.36
Nodes (8): act(), card(), draw(), open(), pause(), play(), renderSolitaire(), tick()

### Community 126 - "code/public/moderation-appeals.js"
Cohesion: 0.38
Nodes (8): create(), dialog(), list(), notice(), ownerNotifications(), textarea(), thread(), render()

### Community 127 - "code/vpn-proxy.ps1"
Cohesion: 0.49
Nodes (8): Assert-VpnStatePath(), Get-VpnCredential(), Get-VpnPublicIp(), Get-VpnValues(), Invoke-VpnAction(), Read-VpnJson(), Set-VpnValues(), Write-VpnJson()

### Community 134 - "installation-profile.js"
Cohesion: 0.17
Nodes (16): crypto, fs, http, https, normalizeServerUrl(), path, probeNasServer(), readClientConfig() (+8 more)

### Community 135 - "createPlaybackCache"
Cohesion: 0.47
Nodes (9): createPlaybackCache(), identity(), load(), prepare(), quota(), run(), save(), status() (+1 more)

### Community 136 - "createPrivateVault"
Cohesion: 0.33
Nodes (7): createPrivateVault(), config(), envelope(), locate(), manifest(), reserve(), safeDir()

### Community 146 - "atelier-update/public/dictation.js"
Cohesion: 0.36
Nodes (5): feedback(), native(), nativeBridge(), setActive(), stop()

### Community 147 - "public/images.js"
Cohesion: 0.39
Nodes (5): bubble(), card(), clearWelcome(), create(), lightbox()

### Community 148 - "code/authority-transfer.js"
Cohesion: 0.32
Nodes (7): crypto, digest(), fs, inventory(), walk(), path, transfer()

### Community 149 - "code/public/atelier/dictation.js"
Cohesion: 0.36
Nodes (5): feedback(), native(), nativeBridge(), setActive(), stop()

### Community 150 - "atelier/images.js"
Cohesion: 0.39
Nodes (5): bubble(), card(), clearWelcome(), create(), lightbox()

### Community 151 - "egaliseur71.js"
Cohesion: 0.57
Nodes (7): adopt(), applyPreset(), dress(), markPreset(), opened(), place(), schedule()

### Community 152 - "code/public/local-accounts.js"
Cohesion: 0.54
Nodes (7): actions(), close(), erase(), open(), paint(), refresh(), select()

### Community 153 - "createOsSalon"
Cohesion: 0.08
Nodes (28): attendre(), createOsSalon(), attach(), btConnecter(), btDemarrer(), btInfo(), btStop(), etatWeb() (+20 more)

### Community 154 - "upload-limits.js"
Cohesion: 0.32
Nodes (7): cleanStaging(), createUploadLimits(), freeBytes(), middleware(), fs, isUpload(), path

### Community 159 - "code/connection-setup.js"
Cohesion: 0.57
Nodes (6): byId(), operation(), profile, read(), render(), status()

### Community 160 - "createLocalLoginVault"
Cohesion: 0.52
Nodes (6): createLocalLoginVault(), available(), file(), read(), validAccount(), write()

### Community 162 - "code/nas-remap-catalogues.cjs"
Cohesion: 0.33
Nodes (5): crypto, fs, path, planRemap(), remapPath()

### Community 163 - "atelier/desktop-approval.js"
Cohesion: 0.38
Nodes (4): configure(), decide(), refresh(), waitForApprovalClick()

### Community 165 - "code/public/personal-space.js"
Cohesion: 0.52
Nodes (6): apply(), fill(), loadProfile(), profileUI(), read(), showAvatar()

### Community 171 - "code/public/atelier-page.js"
Cohesion: 0.53
Nodes (4): allowed(), command(), launch(), permissions()

### Community 172 - "cinema-player.js"
Cohesion: 0.73
Nodes (5): build(), flash(), sync(), togglePlay(), wake()

### Community 173 - "search"
Cohesion: 0.53
Nodes (5): bind(), hide(), search(), render(), run()

### Community 174 - "code/public/password-onboarding.js"
Cohesion: 0.47
Nodes (4): clear(), finish(), run(), showTemporary()

### Community 185 - "code/public/home.js"
Cohesion: 0.70
Nodes (4): filmCard(), load(), renderFilms(), renderTracks()

### Community 186 - "code/public/settings-tools.js"
Cohesion: 0.60
Nodes (3): apply(), fill(), save()

### Community 187 - "solitaire71.js"
Cohesion: 0.80
Nodes (4): attach(), dress(), face(), layout()

### Community 194 - "cleanupUpdateTemporary"
Cohesion: 0.50
Nodes (4): cleanupUpdateTemporary(), openRegularUpdate(), receiveUpdateInstaller(), updatePathEqual()

## Knowledge Gaps
- **43 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createWindowsTools()` connect `evolution.js` to `code/public/refonte.js`, `ref_fs`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **Are the 13 inferred relationships involving `createAuthority()` (e.g. with `authority-server.js` and `begin()`) actually correct?**
  _`createAuthority()` has 13 INFERRED edges - model-reasoned connections that need verification._
- **Should `index.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06155632984901278 - nodes in this community are weakly interconnected._
- **Why does `settings()` connect `code/public/refonte.js` to `evolution.js`?**
  _High betweenness centrality (0.020) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `wire()` (e.g. with `addToPlaylist()` and `createPlaylist()`) actually correct?**
  _`wire()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `docker-publish.yml` be split into smaller, more focused modules?**
  _Cohesion score 0.08 - nodes in this community are weakly interconnected._
- **Why does `createOsSalon()` connect `createOsSalon` to `ref_fs`?**
  _High betweenness centrality (0.019) - this node is a cross-community bridge._