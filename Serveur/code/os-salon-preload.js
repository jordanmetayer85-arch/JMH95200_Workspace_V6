// Pont entre le bureau de JMH OS Salon (os-salon/bureau.html) et le système. Rien d'autre n'est exposé.
const { contextBridge, ipcRenderer } = require('electron');
const call = (name, ...args) => ipcRenderer.invoke('os:' + name, ...args);
contextBridge.exposeInMainWorld('jmhOS', {
  mode: m => call('mode', m),
  jmh: action => call('jmh', action),
  fermer: nom => call('fermer', nom),
  applis: () => call('applis'),
  applisInstaller: (id, oui) => call('applis-installer', id, !!oui),
  info: () => call('info'),
  reseau: () => call('reseau'),
  wifiConnecter: (ssid, password) => call('wifi-connecter', ssid, password),
  wifiOublier: ssid => call('wifi-oublier', ssid),
  wifiRadio: on => call('wifi-radio', !!on),
  son: change => call('son', change),
  alimentation: action => call('alimentation', action),
  bluetooth: (action, cible) => call('bluetooth', action, cible),
  batterie: () => call('batterie'),
  meteo: (action, valeur) => call('meteo', action, valeur),
  sorties: id => call('sorties', id),
  onMode: fn => ipcRenderer.on('os:mode', (_e, m) => fn(m)),
  onToast: fn => ipcRenderer.on('os:toast', (_e, t) => fn(t)),
  web: (action, valeur) => call('web', action, valeur),
  onWeb: fn => ipcRenderer.on('os:web', (_e, etat) => fn(etat)),
  onFond: fn => ipcRenderer.on('os:fond', (_e, url) => fn(url)),
  onJmh: fn => ipcRenderer.on('os:jmh', (_e, info) => fn(info))
});
