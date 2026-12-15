'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawn}=require('child_process');
function youtubeUrl(value){if(typeof value!=='string'||value.length>2048)throw Error('Lien invalide.');let u;try{u=new URL(value)}catch{throw Error('Lien invalide.')}if(u.protocol!=='https:'||u.username||u.password||u.port||!['youtube.com','www.youtube.com','music.youtube.com','youtu.be'].includes(u.hostname))throw Error('Colle un lien HTTPS YouTube ou YouTube Music.');const id=u.hostname==='youtu.be'?u.pathname.slice(1):u.pathname==='/watch'?u.searchParams.get('v'):'';if(!/^[A-Za-z0-9_-]{11}$/.test(id||''))throw Error('Le lien doit désigner un seul titre.');return 'https://www.youtube.com/watch?v='+id;}

// Téléchargement d'un titre YouTube en MP3 (import d'un lien ou synchro de
// playlist). Aucun shell : binaire lancé directement, arguments sûrs, trois
// minutes maximum, métadonnées intégrées. Renvoie le chemin du MP3.
async function telechargerAudio({videoId,dossier,nomFichier,binaire,spawnFn=spawn,cacheDir,dureeMaxMs=180000}){
 if(!/^[A-Za-z0-9_-]{11}$/.test(videoId||''))throw Error('Identifiant de vidéo YouTube invalide.');
 if(!nomFichier||nomFichier.includes('/')||nomFichier.includes('\\')||nomFichier.includes('..'))throw Error('Nom de fichier invalide.');
 fs.mkdirSync(dossier,{recursive:true});
 if(fs.lstatSync(dossier).isSymbolicLink()||fs.realpathSync(dossier)!==path.resolve(dossier))throw Error('Dossier redirigé');
 const url='https://www.youtube.com/watch?v='+videoId;
 const args=['--ignore-config','--no-plugin-dirs','--no-playlist','--no-cache-dir','--no-update','--no-progress','--socket-timeout','15','--retries','1','--fragment-retries','1','--max-filesize','200M','--match-filter','!is_live & duration < 1800','--js-runtimes','node:/usr/local/bin/node','--extract-audio','--audio-format','mp3','--audio-quality','2','--embed-metadata','--ffmpeg-location','/usr/bin','--restrict-filenames','--no-overwrites','--output',path.join(dossier,nomFichier+'.%(ext)s'),'--',url];
 return await new Promise((résous,échoue)=>{
  let enfant;try{enfant=spawnFn(binaire,args,{shell:false,stdio:['ignore','ignore','pipe'],env:{PATH:process.env.PATH,HOME:cacheDir,LANG:'C.UTF-8'}})}catch{return échoue(Error('L’outil d’import n’a pas démarré.'))}
  let fait=false,chrono=false,erreurs='',codeSortie=null;
  enfant.stderr?.on('data',b=>{erreurs=(erreurs+b).slice(-4000)});
  const minuteur=setTimeout(()=>{chrono=true;enfant.kill('SIGKILL')},dureeMaxMs);
  const terminer=()=>{if(fait)return;fait=true;clearTimeout(minuteur);
   try{
    const cible=path.join(dossier,nomFichier+'.mp3');
    const info=fs.existsSync(cible)?fs.lstatSync(cible):null;
    if(codeSortie!==0||!info?.isFile()||info.isSymbolicLink()||!info.size||info.size>220*1024**2)throw Error('download failed');
    résous(cible);
   }catch{
    échoue(Error(chrono?'Le téléchargement a dépassé trois minutes. Réessaie un titre plus court.':/sign in|bot|403|429|unavailable|private|premium|members|drm/i.test(erreurs)?'YouTube refuse ce titre depuis le NAS. Aucun accès privé ou protection n’est contourné.':'L’import a échoué. Vérifie que ce titre public est accessible et réessaie.'));
   }};
  enfant.once('error',()=>{codeSortie=-1;terminer()});
  enfant.once('close',code=>{codeSortie=code;terminer()});
 });
}

function createDownloadRouter({express,requireAuth,requireAdmin,DATA_DIR,storageRoot,importFile,spawnOverride,covers=null}){
 const router=express.Router(),file=path.join(DATA_DIR,'music_download_job.json');let running=false;
 const read=()=>{try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return null}};
 const persist=job=>{const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(job),{mode:0o600});fs.renameSync(tmp,file)};
 const old=read();if(old?.status==='running'){old.status='failed';old.error='Téléchargement interrompu lors du redémarrage du serveur. Réessaie le lien.';persist(old);}
 router.use(requireAuth,requireAdmin);
 router.get('/status',(req,res)=>res.set('Cache-Control','no-store').json({job:read()}));
 router.post('/',async(req,res)=>{
  let videoId;try{videoId=new URL(youtubeUrl(req.body?.url)).searchParams.get('v')}catch(e){return res.status(400).json({error:e.message})}
  if(running)return res.status(409).json({error:'Un téléchargement est déjà en cours.'});
  const binary=path.join(__dirname,'vendor','yt-dlp_linux');if(!spawnOverride&&(!fs.existsSync(binary)||process.platform!=='linux'))return res.status(503).json({error:'L’import YouTube est disponible sur le serveur NAS.'});
  const folder=require('./music-library-storage').centralMusicFolder(storageRoot),id=crypto.randomUUID();
  const job={id,status:'running',startedAt:new Date().toISOString()};persist(job);running=true;
  const utilisateur=req.session?.user;
  // Réponse immédiate : un téléchargement dure souvent plus longtemps que le
  // délai d'attente du navigateur. Le travail continue en arrière-plan et la
  // page suit son avancement via /status.
  res.status(202).json({ok:true,id});
  void (async()=>{
   try{
    const cible=await telechargerAudio({videoId,dossier:folder,nomFichier:id,binaire:binary,spawnFn:spawnOverride||spawn,cacheDir:path.join(path.dirname(DATA_DIR),'download-cache')});
    const imported=await importFile(cible,utilisateur);
    job.status='complete';job.filename=id+'.mp3';
    const trackId=imported?.tracks?.[0]?.id;if(covers&&trackId)void covers.remember(trackId,videoId);
   }catch(e){job.status='failed';job.error=e.message||'L’import a échoué. Vérifie que ce titre public est accessible et réessaie.';}
   finally{job.finishedAt=new Date().toISOString();persist(job);running=false;}
  })();
 });return router;
}
module.exports={youtubeUrl,telechargerAudio,createDownloadRouter};
