'use strict';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const count=n=>n+(n===1?' canción':' canciones');
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const fmt=s=>isFinite(s)&&s>0?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'0:00';
const store={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}};

/* ---------- datos (IndexedDB) ---------- */
let db=null,songs=[],lists=[];
const memory={blobs:new Map()};
function openDB(){return new Promise(res=>{try{const r=indexedDB.open('mimusica',1);
 r.onupgradeneeded=()=>{r.result.createObjectStore('songs',{keyPath:'id'});r.result.createObjectStore('lists',{keyPath:'id'});r.result.createObjectStore('blobs')};
 r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)}catch{res(null)}})}
function tx(name,mode,fn){return new Promise((res,rej)=>{const t=db.transaction(name,mode),r=fn(t.objectStore(name));t.oncomplete=()=>res(r.result);t.onerror=t.onabort=()=>rej(t.error)})}
async function save(name,obj){if(!db)return;try{await tx(name,'readwrite',s=>s.put(obj))}catch{toast('No se pudo guardar: puede que falte espacio.')}}
async function del(name,id){if(db)await tx(name,'readwrite',s=>s.delete(id))}
async function putBlob(id,b){if(db){try{await tx('blobs','readwrite',s=>s.put(b,id));return}catch{toast('Sin espacio: esta canción solo durará hasta cerrar la página.')}}memory.blobs.set(id,b)}
async function getBlob(id){return memory.blobs.get(id)||(db&&await tx('blobs','readonly',s=>s.get(id)))}

/* ---------- interfaz ---------- */
let view={type:'all'},query='',selected=new Set(),queue=[],current=null,shuffle=false,repeat=0;
function toast(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(t._h);t._h=setTimeout(()=>t.hidden=true,4500)}
const ic=n=>`<span class="i i-${n}" aria-hidden="true"></span>`;
const coverHTML=(src,icon=ic('song'))=>src?`<img class="cover" src="${esc(src)}" alt="" loading="lazy" draggable="false">`:`<div class="cover">${icon}</div>`;
const artistsOf=s=>s.artists.length?s.artists:['Artista desconocido'];
const splitArtists=t=>[...new Set(String(t).split(/\s*(?:[,;\0]|\s(?:feat\.?|ft\.?)\s)\s*/i).map(x=>x.trim()).filter(Boolean))];
const allArtists=()=>[...new Set(songs.flatMap(artistsOf))].sort((a,b)=>a.localeCompare(b,'es'));

function visible(){
 let l=view.type==='all'?songs.filter(s=>!s.video):songs;
 if(view.type==='videos')l=songs.filter(s=>s.video||s.yt);
 if(view.type==='favs')l=favSongs();
 if(view.type==='album')l=albumSongs(view.key);
 if(view.type==='mood')l=moodSongs(view.mood);
 if(view.type==='list'){const p=lists.find(x=>x.id===view.id);l=p?p.songs.map(id=>songs.find(s=>s.id===id)).filter(Boolean):[]}
 if(view.type==='artist')l=songs.filter(s=>artistsOf(s).includes(view.name));
 if(query){const q=query.toLowerCase();l=l.filter(s=>(s.title+' '+s.artists.join(' ')).toLowerCase().includes(q))}
 return l;
}
function renderSide(){
 const n=(t,label,extra='')=>`<button class="nav ${view.type===t&&!extra?'on':''}" data-view="${t}">${label}</button>`;
 $('#side').innerHTML=`<h1 class="brand" aria-label="NexPlay">${ic("mark")}${ic("word")}</h1>${n('all',ic('song')+'Canciones')}${n('favs',ic('heart')+'Favoritos')}${n('queue',ic('queue')+'Cola')}${n('albums',ic('album')+'Álbumes')}${n('videos',ic('video')+'Videos')}${n('lists',ic('list')+'Playlists')}${n('artists',ic('artist')+'Artistas')}${n('moods',ic('mood')+'Ánimo')}${n('stats',ic('stats')+'Tu mes')}<button class="nav" data-nex>${ic('nex')}Nex</button>${n('themes',ic('temas')+'Temas')}${n('connect',ic('link')+'Conectar y guardar')}${n('eq',ic('eq')+'Ecualizador')}<button class="nav" data-focus>${ic('focus')}Modo concentración</button>${n('settings',ic('gear')+'Configuración')}
 <div class="label">Tus playlists</div>${lists.map(p=>`<button translate="no" class="nav ${view.type==='list'&&view.id===p.id?'on':''}" data-list="${p.id}">${ic("list")}${esc(p.name)}</button>`).join('')}
 <button class="nav" data-act="newlist">＋ Nueva</button>
 <button class="nav" id="theme" data-act="theme">${document.documentElement.dataset.theme==='dark'?ic('sun')+'Modo claro':ic('moon')+'Modo oscuro'}</button>${account?`<button class="nav" data-act="lock">${ic('lock')}Cerrar sesión</button>`:''}<button class="nav${newRelease||pending?' hasupdate':''}" data-act="update">${ic('update')}${pending?'Actualizar ahora':newRelease?'Actualización disponible':`<span>Versión ${VERSION_NAME}</span>`}</button>`;
}
function render(){
 renderSide();
 const m=$('#main');
 const addBtns=`<button class="btn primary" data-act="add">＋ Mi música</button><button class="btn" data-act="folder">＋ Carpeta</button><button class="btn" data-act="youtube">▶ YouTube</button>`;
 if(view.type==='themes')return renderThemes();
 if(view.type==='eq')return renderEQ();
 if(view.type==='queue')return renderQueue();
 if(view.type==='settings')return renderSettings();
 if(view.type==='connect')return renderConnect();
 if(view.type==='albums')return renderAlbums();
 if(view.type==='stats')return renderStats();
 if(view.type==='moods')return renderMoods();
 if(view.type==='lists'){
  m.innerHTML=`<div class="head"><h2>Playlists</h2><button class="btn" data-act="folder">＋ Carpeta</button><button class="btn primary" data-act="newlist">＋ Nueva playlist</button></div>`+
  (lists.length?`<div class="grid">${lists.map(p=>{const c=p.cover||p.songs.map(id=>songs.find(s=>s.id===id)?.cover).find(Boolean);
   return `<button class="tile" data-list="${p.id}">${coverHTML(c,ic('list'))}<div class="title" translate="no">${esc(p.name)}</div><div class="sub">${count(p.songs.length)}</div></button>`}).join('')}</div>`
  :`<div class="empty"><b>Todavía no hay playlists</b>Crea una playlist o añade una carpeta de música.</div>`);
  return;
 }
 if(view.type==='artists'){
  m.innerHTML=`<div class="head"><h2>Artistas</h2></div>`+(songs.length?`<div class="grid">${allArtists().map(a=>{const l=songs.filter(s=>artistsOf(s).includes(a));
   return `<button class="tile" data-artist="${esc(a)}">${coverHTML(l.find(s=>s.cover)?.cover,ic('artist'))}<div class="title" translate="no">${esc(a)}</div><div class="sub">${count(l.length)}</div></button>`}).join('')}</div>`
  :`<div class="empty"><b>Aún no hay artistas</b>Aparecerán al añadir canciones.</div>`);
  return;
 }
 const p=view.type==='list'?lists.find(x=>x.id===view.id):null;
 const title=p?p.name:view.type==='artist'?view.name:view.type==='videos'?'Videos':view.type==='favs'?'Favoritos':view.type==='mood'?MOODS[view.mood].label:view.type==='album'?albumSongs(view.key)[0]?.album||'Álbum':'Canciones';
 m.innerHTML=`<div class="head"><h2 ${['list','artist','album'].includes(view.type)?'translate="no"':''}>${esc(title)}</h2><input id="search" type="search" placeholder="Buscar canción o artista" value="${esc(query)}">${p?`<button class="btn" data-act="addto">＋ Añadir canciones</button><button class="btn" data-act="editlist">Editar</button>`:view.type==='album'?'<button class="btn" data-act="autoorder">Orden automático</button>':view.type==='mood'?'<button class="btn primary" data-act="moodplay">▶ Mezclar</button>':view.type==='artist'&&view.name!=='Artista desconocido'?wikiLink(view.name,'Wikipedia'):addBtns}</div>${view.type==='artist'?artistAlbums(view.name):''}<div id="rows"></div>`;
 renderRows();
}
function renderRows(){
 const l=visible(),box=$('#rows'),move=canReorder();if(!box)return;
 box.innerHTML=(l.length?l.map(s=>`<div class="row ${current===s.id?'playing':''} ${move?'movable':''}" data-id="${s.id}" ${move?`draggable="true" data-drag="${s.id}"`:''}>
  <input type="checkbox" aria-label="Seleccionar ${esc(s.title)}" ${selected.has(s.id)?'checked':''}>
  <button data-act="playsong" aria-label="Reproducir ${esc(s.title)}">${coverHTML(s.cover,s.yt?'▶':ic('song'))}</button>
  <div style="min-width:0"><div class="title" translate="no" data-act="playsong">${esc(s.title)}</div><div class="sub">${s.yt?'YouTube':(s.nd?'Navidrome ':s.gd?'Drive ':'')+esc(s.format||'Archivo local')} · ${esc(artistsOf(s).join(', '))}${s.date?' · '+esc(niceDate(s.date)):''}</div></div>
  <div class="sub artists" translate="no">${artistsOf(s).map(a=>`<button class="link" data-artist="${esc(a)}">${esc(a)}</button>`).join(', ')}</div>
  <span class="sub dur">${s.duration?fmt(s.duration):''}</span>
  <span class="moves">${move?'<button class="btn" data-act="move" data-dir="-1" aria-label="Subir">▲</button><button class="btn" data-act="move" data-dir="1" aria-label="Bajar">▼</button>':''}${heartBtn(s)}<button class="btn" data-act="edit" aria-label="Editar ${esc(s.title)}">⋯</button></span></div>`).join('')
 :`<div class="empty"><b>${query?'Sin resultados':'Aquí no hay canciones todavía'}</b>${query?'Prueba con otra palabra.':view.type==='list'?'Pulsa «Añadir canciones» para llenar esta playlist.':view.type==='favs'?'Toca el corazón de una canción para guardarla aquí.':'Arrastra canciones o carpetas a esta ventana, o usa «Mi música» y «Carpeta».'}</div>`)+
 (selected.size?`<div class="sel"><b>${selected.size} seleccionadas</b><button class="btn" data-act="sel-next">Reproducir después</button><button class="btn" data-act="sel-queue">A la cola</button><button class="btn" data-act="sel-list">A una playlist</button><button class="btn" data-act="sel-artist">Asignar artistas</button><button class="btn" data-act="sel-album">Poner en álbum</button><button class="btn" data-act="sel-mood">Ánimo</button>${view.type==='list'?'<button class="btn" data-act="sel-out">Quitar de la playlist</button>':''}<button class="btn danger" data-act="sel-del">Borrar</button><button class="btn" data-act="sel-clear">Cancelar</button></div>`:'');
}
function renderNow(){
 const s=songs.find(x=>x.id===current),n=$('#now');
 if(!$('#full').hidden){renderFull();renderLyrics()}
 if(view.type==='queue')renderQueue();
 if(n.dataset.id!==String(current)){n.dataset.id=current;n.classList.remove('change');void n.offsetWidth;n.classList.add('change')}
 n.innerHTML=s?`${coverHTML(s.cover,s.yt?'▶':ic('song'))}<div translate="no"><div class="title">${esc(s.title)}</div><div class="sub">${artistsOf(s).map(a=>`<button class="link" data-artist="${esc(a)}">${esc(a)}</button>`).join(', ')}</div></div>${heartBtn(s,'nowbtn')}<button class="nowbtn" id="qbtn" data-queue title="Cola" aria-label="Ver la cola">${ic('queue')}</button><button id="lyrbtn" data-more="openlyrics" title="Letra" aria-label="Ver la letra"><span class="i i-lyrics"></span></button><button id="expand" title="Pantalla completa" aria-label="Pantalla completa"><span class="i i-expand"></span></button>`:`${coverHTML()}<div class="sub">Elige una canción</div>`;
}
const refresh=()=>{render();renderNow()};

/* ---------- etiquetas ID3 ---------- */
async function readID3(file){
 const out={};
 try{
  const h=new Uint8Array(await file.slice(0,10).arrayBuffer());
  if(String.fromCharCode(h[0],h[1],h[2])!=='ID3'||h[3]<3)return out;
  const sync=(a,i)=>a[i]<<21|a[i+1]<<14|a[i+2]<<7|a[i+3];
  const size=Math.min(sync(h,6),8e6),d=new Uint8Array(await file.slice(10,10+size).arrayBuffer());
  const dec=(enc,b)=>new TextDecoder(['windows-1252','utf-16','utf-16be','utf-8'][enc]||'utf-8').decode(b).replace(/\0+$/,'');
  for(let i=0;i+10<d.length;){
   const id=String.fromCharCode(...d.slice(i,i+4));
   const n=h[3]===4?sync(d,i+4):(d[i+4]<<24|d[i+5]<<16|d[i+6]<<8|d[i+7])>>>0;
   if(!/^[A-Z0-9]{4}$/.test(id)||!n)break;
   const f=d.slice(i+10,i+10+n);i+=10+n;
   if(id==='TIT2')out.title=dec(f[0],f.slice(1));
   if(id==='TPE1')out.artist=dec(f[0],f.slice(1));
   if(id==='TALB')out.album=dec(f[0],f.slice(1));
   if(id==='TCON')out.genre=dec(f[0],f.slice(1));
   if(id==='TPE2')out.albumArtist=dec(f[0],f.slice(1));
   if(id==='TDRC'||id==='TYER')out.date=dec(f[0],f.slice(1)).slice(0,10);
   if(id==='TRCK')out.track=parseInt(dec(f[0],f.slice(1)))||0;
   if(id==='TPOS')out.disc=parseInt(dec(f[0],f.slice(1)))||0;
   if(id==='APIC'){
    let j=1;while(f[j])j++;
    const mime=new TextDecoder().decode(f.slice(1,j))||'image/jpeg';j+=2;
    if(f[0]===1||f[0]===2){while(j<f.length&&(f[j]||f[j+1]))j+=2;j+=2}else{while(f[j])j++;j++}
    if(/^image\/(jpe?g|png)$/i.test(mime))out.cover=await shrink(new Blob([f.slice(j)],{type:mime})).catch(()=>null);
   }
  }
 }catch{}
 return out;
}
function shrink(blob){return new Promise((res,rej)=>{const u=URL.createObjectURL(blob),i=new Image();
 i.onload=()=>{const k=Math.min(1,600/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);c.getContext('2d').drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c.toDataURL('image/jpeg',.85))};
 i.onerror=()=>{URL.revokeObjectURL(u);rej()};i.src=u})}
/* duración, si tiene imagen, y una miniatura del video */
const probe=file=>new Promise(res=>{const v=document.createElement('video'),u=URL.createObjectURL(file);let done=false;v.muted=true;v.preload='auto';
 const end=(d,video=false,thumb=null)=>{if(done)return;done=true;v.removeAttribute('src');URL.revokeObjectURL(u);res({d,video,thumb})};
 const shot=()=>{try{const c=document.createElement('canvas'),k=Math.min(1,480/v.videoWidth);c.width=v.videoWidth*k;c.height=v.videoHeight*k;c.getContext('2d').drawImage(v,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.8)}catch{return null}};
 v.onloadedmetadata=()=>{const d=isFinite(v.duration)?v.duration:0;if(!v.videoWidth)return end(d);v.onseeked=()=>end(d,true,shot());v.currentTime=Math.min(1,d/3)||.1;setTimeout(()=>end(d,true),2500)};
 v.onerror=()=>end(-1);setTimeout(()=>end(0),5000);v.src=u});

async function addFiles(files,folder){
 const list=[...files].filter(f=>/^(audio|video)\//.test(f.type)||AUDIO_EXT.test(f.name));
 if(!list.length)return toast('No encontré archivos de audio.');
 navigator.storage?.persist?.();
 const target=folder||(view.type==='list'?lists.find(x=>x.id===view.id):null);
 let dup=0;
 const bad=[];
 for(const [k,f] of list.entries()){
  toast(`Añadiendo ${k+1} de ${list.length}…`);
  const key=f.name+'|'+f.size,old=folder&&songs.find(x=>x.file===key);
  if(old){if(!folder.songs.includes(old.id))folder.songs.push(old.id);dup++;continue}
  const tags=await readTags(f),name=f.name.replace(/\.[^.]+$/,''),parts=name.split(' - ');
  const s={id:uid(),title:tags.title||(parts.length>1?parts.slice(1).join(' - '):name),artists:splitArtists(tags.artist||(parts.length>1?parts[0]:'')),cover:tags.cover||null,format:(f.name.match(/\.([^.]+)$/)?.[1]||'').toUpperCase(),added:Date.now(),file:key};
  let media=f;
  if(/\.(aif|aiff|aifc)$/i.test(f.name))media=await aiffToWav(f).catch(()=>f);
  const info=await probe(media);s.duration=info.d;
  if(s.duration<0||/\.m4p$/i.test(f.name)){bad.push(f.name);continue}
  if(info.video){s.video=true;s.cover=s.cover||info.thumb}
  for(const k of['album','albumArtist','date','track','disc','genre'])if(tags[k])s[k]=tags[k];
  await putBlob(s.id,media);songs.push(s);await save('songs',s);
  if(target)target.songs.push(s.id);
 }
 if(target)await save('lists',target);
 toast(`${count(list.length-bad.length-dup)} ${list.length-bad.length-dup===1?'añadida':'añadidas'}.`+(dup?` ${dup} ya estaban.`:'')+(bad.length?` Este navegador no puede reproducir: ${bad.slice(0,3).join(', ')}${bad.length>3?` y ${bad.length-3} más`:''}.`:''));refresh();
}

/* ---------- etiquetas y formatos ---------- */
const AUDIO_EXT=/\.(mp3|m4a|m4b|mp4|aac|flac|ogg|oga|opus|wav|webm|weba|aif|aiff|aifc|caf|mka|wma|ape|alac|mov|m4v|mkv|ogv|avi|m4p)$/i;
const txt=b=>new TextDecoder().decode(b);
const bytes=async(f,a,b)=>new Uint8Array(await f.slice(a,b).arrayBuffer());
const view32=(d,i,le)=>new DataView(d.buffer,d.byteOffset).getUint32(i,le);
const picture=(data,mime)=>shrink(new Blob([data],{type:mime})).catch(()=>null);
async function flacPicture(d,out){
 let i=4;const m=view32(d,i);i+=4;const mime=txt(d.subarray(i,i+m));i+=m;i+=4+view32(d,i)+16;const n=view32(d,i);i+=4;
 out.cover=await picture(d.slice(i,i+n),mime);
}
/* comentarios Vorbis (FLAC, OGG, Opus) */
async function vorbis(d,out){
 let i=4+view32(d,0,true);const count=view32(d,i,true),artists=[];i+=4;
 for(let k=0;k<count&&i+4<=d.length;k++){
  const n=view32(d,i,true);i+=4;const c=txt(d.subarray(i,i+n));i+=n;
  const eq=c.indexOf('='),key=c.slice(0,eq).toUpperCase(),val=c.slice(eq+1);
  if(key==='TITLE')out.title=val;
  if(key==='ARTIST')artists.push(val);
  if(key==='ALBUM')out.album=val;
  if(key==='GENRE')out.genre=val;
  if(key==='ALBUMARTIST')out.albumArtist=val;
  if(key==='DATE')out.date=val.slice(0,10);
  if(key==='TRACKNUMBER')out.track=parseInt(val)||0;
  if(key==='DISCNUMBER')out.disc=parseInt(val)||0;
  if(key==='METADATA_BLOCK_PICTURE'&&!out.cover)try{await flacPicture(Uint8Array.from(atob(val),x=>x.charCodeAt(0)),out)}catch{}
 }
 if(artists.length)out.artist=artists.join(';');
}
async function readFLAC(f,out){
 for(let pos=4;pos<f.size;){
  const h=await bytes(f,pos,pos+4),type=h[0]&127,n=h[1]<<16|h[2]<<8|h[3];
  if(type===4)await vorbis(await bytes(f,pos+4,pos+4+n),out);
  if(type===6&&n<8e6)await flacPicture(await bytes(f,pos+4,pos+4+n),out);
  if(h[0]&128)break;pos+=4+n;
 }
}
async function readOGG(f,out){
 const d=await bytes(f,0,4e6),packets=[];let parts=[],serial=null;
 for(let i=0;i+27<d.length&&packets.length<2&&txt(d.subarray(i,i+4))==='OggS';){
  const id=view32(d,i+14,true),segs=d.subarray(i+27,i+27+d[i+26]);let p=i+27+segs.length;serial??=id;
  for(const s of segs){if(id===serial){parts.push(d.subarray(p,p+s));if(s<255){packets.push(new Uint8Array(await new Blob(parts).arrayBuffer()));parts=[]}}p+=s}
  i=p;
 }
 const c=packets[1];if(!c)return;
 const skip=txt(c.subarray(0,8))==='OpusTags'?8:txt(c.subarray(1,7))==='vorbis'?7:0;
 if(skip)await vorbis(c.subarray(skip),out);
}
/* átomos de M4A / MP4 */
async function readMP4(f,out){
 async function walk(start,end){
  for(let pos=start;pos+8<=end;){
   const h=await bytes(f,pos,pos+16);let n=view32(h,0),head=8;
   const type=String.fromCharCode(...h.subarray(4,8));
   if(n===1){n=view32(h,8)*2**32+view32(h,12);head=16}else if(!n)n=end-pos;
   if(n<head)return;
   if(['moov','udta','ilst'].includes(type))await walk(pos+head,pos+n);
   if(type==='meta')await walk(pos+head+4,pos+n);
   if(['\xa9nam','\xa9ART','covr','\xa9alb','\xa9day','aART','trkn','disk','\xa9gen'].includes(type)&&n<8e6){
    const d=await bytes(f,pos+head,pos+n),v=d.slice(16,view32(d,0));
    const field={'\xa9nam':'title','\xa9ART':'artist','\xa9alb':'album','\xa9day':'date',aART:'albumArtist','\xa9gen':'genre'}[type];
    if(field)out[field]=field==='date'?txt(v).slice(0,10):txt(v);
    else if(type==='trkn')out.track=v[2]<<8|v[3];else if(type==='disk')out.disc=v[2]<<8|v[3];
    else out.cover=await picture(v,view32(d,8)===14?'image/png':'image/jpeg');
   }
   pos+=n;
  }
 }
 await walk(0,f.size);
}
async function readTags(file){
 const out={};
 try{
  const h=await bytes(file,0,12),a=txt(h.subarray(0,4));
  if(a.startsWith('ID3'))return await readID3(file);
  if(a==='fLaC')await readFLAC(file,out);
  else if(a==='OggS')await readOGG(file,out);
  else if(txt(h.subarray(4,8))==='ftyp')await readMP4(file,out);
 }catch{}
 return out;
}
/* AIFF -> WAV: la mayoría de navegadores no abre AIFF */
async function aiffToWav(file){
 const b=await file.arrayBuffer(),v=new DataView(b),id=i=>txt(new Uint8Array(b,i,4));
 if(id(0)!=='FORM'||!/^AIF[FC]$/.test(id(8)))throw 0;
 let ch,bits,rate,codec='NONE',pcm;
 for(let i=12;i+8<=b.byteLength;){
  const t=id(i),n=v.getUint32(i+4);
  if(t==='COMM'){ch=v.getUint16(i+8);bits=v.getUint16(i+14);rate=Math.round(v.getUint32(i+18)*2**(v.getUint16(i+16)-16383-31));if(id(8)==='AIFC')codec=id(i+26)}
  if(t==='SSND')pcm=new Uint8Array(b.slice(i+16+v.getUint32(i+8),i+8+n));
  i+=8+n+(n&1);
 }
 if(!pcm||!['NONE','sowt','twos'].includes(codec)||![8,16,24,32].includes(bits))throw 0;
 const size=bits/8;
 if(size>1&&codec!=='sowt')for(let i=0;i+size<=pcm.length;i+=size)pcm.subarray(i,i+size).reverse();
 if(size===1)for(let i=0;i<pcm.length;i++)pcm[i]^=128;
 const w=new DataView(new ArrayBuffer(44)),s=(o,t)=>[...t].forEach((c,i)=>w.setUint8(o+i,c.charCodeAt(0)));
 s(0,'RIFF');w.setUint32(4,36+pcm.length,true);s(8,'WAVEfmt ');w.setUint32(16,16,true);w.setUint16(20,1,true);w.setUint16(22,ch,true);
 w.setUint32(24,rate,true);w.setUint32(28,rate*ch*size,true);w.setUint16(32,ch*size,true);w.setUint16(34,bits,true);s(36,'data');w.setUint32(40,pcm.length,true);
 return new Blob([w,pcm],{type:'audio/wav'});
}

/* ---------- carpetas: cada una se vuelve una playlist ---------- */
async function addFolders(folders){
 let made=0,last=null;
 for(const{name,files}of folders){
  const audios=files.filter(f=>AUDIO_EXT.test(f.name)).sort((a,b)=>(a.webkitRelativePath||a.path||a.name).localeCompare(b.webkitRelativePath||b.path||b.name,'es',{numeric:true}));
  if(!audios.length)continue;
  let p=lists.find(x=>x.name===name),isNew=!p;
  if(isNew){p={id:uid(),name,songs:[],cover:null};lists.push(p)}
  const art=files.find(f=>/^(cover|folder|front|portada|album)\.(jpe?g|png)$/i.test(f.name));
  if(art&&!p.cover)p.cover=await shrink(art).catch(()=>null);
  await addFiles(audios,p);
  if(isNew&&!p.songs.length){lists=lists.filter(x=>x!==p);continue}
  await save('lists',p);made++;last=p;
 }
 if(!made)return toast('No encontré música en esa carpeta.');
 view=made===1?{type:'list',id:last.id}:{type:'lists'};query='';selected.clear();refresh();animateIn();
 toast(made===1?`Playlist «${last.name}» lista con ${last.songs.length} canciones.`:`${made} playlists listas.`);
}
/* lee una carpeta arrastrada a la ventana */
async function readEntry(entry,out,path=''){
 if(entry.isFile){const f=await new Promise((res,rej)=>entry.file(res,rej)).catch(()=>null);if(f&&!f.name.startsWith('.')){f.path=path+f.name;out.push(f)}return}
 const reader=entry.createReader();
 for(;;){const batch=await new Promise((res,rej)=>reader.readEntries(res,rej)).catch(()=>[]);if(!batch.length)break;for(const e of batch)await readEntry(e,out,path+entry.name+'/')}
}
async function dropped(entries,loose){
 const folders=[];
 for(const e of entries.filter(e=>e.isDirectory)){const files=[];await readEntry(e,files);folders.push({name:e.name,files})}
 if(loose.length)await addFiles(loose);
 await addFolders(folders);
}

/* ---------- YouTube ---------- */
let ytPlayer=null,ytReady=null;
function loadYT(){return ytReady||=new Promise((res,rej)=>{
 window.onYouTubeIframeAPIReady=()=>res();
 const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';s.onerror=()=>{ytReady=null;rej()};document.head.append(s)})}
function parseYT(t){try{const u=new URL(t.trim());const h=u.hostname.replace(/^(www|m|music)\./,'');
 if(!['youtube.com','youtu.be','youtube-nocookie.com'].includes(h))return null;
 let v=h==='youtu.be'?u.pathname.slice(1):u.searchParams.get('v')||u.pathname.match(/\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
 if(v&&!/^[\w-]{11}$/.test(v))v=null;
 const list=u.searchParams.get('list');
 return v||list?{video:v,list}:null}catch{return null}}
async function ytInfo(id){
 try{const r=await fetch('https://noembed.com/embed?url='+encodeURIComponent('https://www.youtube.com/watch?v='+id));const j=await r.json();
  if(j.title)return{title:j.title,artist:(j.author_name||'').replace(/ - Topic$|VEVO$/,'')}}catch{}
 return{title:'Video de YouTube '+id,artist:''};
}
async function playlistIds(list){
 await loadYT();
 return new Promise(res=>{
  const host=document.createElement('div'),el=document.createElement('div');host.style.cssText='position:fixed;left:-9999px;width:320px;height:200px';host.append(el);document.body.append(host);
  let p,tries=0,timer;const done=ids=>{clearInterval(timer);p?.destroy();host.remove();res(ids)};
  p=new YT.Player(el,{width:320,height:200,playerVars:{listType:'playlist',list},events:{onReady:()=>{timer=setInterval(()=>{const ids=p.getPlaylist();if(ids?.length)done(ids);else if(++tries>30)done([])},300)}}});
  setTimeout(()=>{if(host.isConnected)done([])},15000);
 });
}
async function addYouTube(text,asList){
 const links=text.split(/\s+/).map(parseYT).filter(Boolean);
 if(!links.length)return toast('No reconozco ningún enlace de YouTube.');
 toast('Leyendo YouTube…');
 let ids=[],pl=null,failed=false;
 for(const l of links){
  if(l.list&&(asList||!l.video)){try{const x=await playlistIds(l.list);if(x.length)ids.push(...x);else failed=true}catch{failed=true}}
  else if(l.video)ids.push(l.video);
 }
 ids=[...new Set(ids)];
 if(!ids.length)return toast('No pude leer la lista. Tiene que ser pública u oculta y la página debe abrirse como explica la ayuda de YouTube.');
 if(view.type==='list')pl=lists.find(x=>x.id===view.id);
 else if(asList&&links.some(l=>l.list)){pl={id:uid(),name:'De YouTube '+(lists.length+1),songs:[],cover:null};lists.push(pl)}
 for(const [k,v] of ids.entries()){
  let s=songs.find(x=>x.yt===v);
  if(!s){toast(`Añadiendo ${k+1} de ${ids.length}…`);const i=await ytInfo(v);s={id:uid(),yt:v,title:i.title,artists:splitArtists(i.artist),cover:`https://i.ytimg.com/vi/${v}/hqdefault.jpg`,added:Date.now()};songs.push(s);await save('songs',s)}
  if(pl&&!pl.songs.includes(s.id))pl.songs.push(s.id);
 }
 if(pl)await save('lists',pl);
 toast(failed?'Añadido, aunque una lista no se pudo leer.':`${ids.length} videos añadidos.`);refresh();
}

/* ---------- reproducción ---------- */
const audio=$('#audio');let playing=false,url=null,token=0;
const isYT=()=>!!songs.find(x=>x.id===current)?.yt;
function setPlaying(v){playing=v;document.body.classList.toggle('paused',!v);$('#play').innerHTML=`<span class="i i-${v?'pause':'play'}"></span>`;$('#play').setAttribute('aria-label',v?'Pausar':'Reproducir')}
function stopAll(){endFade();audio.pause();$('#vbox').classList.add('off');ytPlayer?.stopVideo?.();$('#ytbox').classList.add('off');setPlaying(false)}
async function play(id,newQueue){
 const s=songs.find(x=>x.id===id);if(!s)return;
 if(newQueue)setQueue(newQueue,id);
 const my=++token;stopAll();current=id;renderRows();renderNow();$('#seek').value=0;$('#cur').textContent='0:00';$('#tot').textContent=fmt(s.duration);
 if('mediaSession'in navigator)navigator.mediaSession.metadata=new MediaMetadata({title:s.title,artist:artistsOf(s).join(', '),artwork:s.cover?[{src:s.cover}]:[]});
 if(s.yt){
  if(location.protocol==='file:'){ytHelp(s.yt);return}
  try{await loadYT()}catch{return toast('No hay conexión con YouTube.')}
  if(my!==token)return;$('#ytbox').classList.remove('off');
  if(ytPlayer){if(ytPlayer.loadVideoById){ytPlayer.loadVideoById(s.yt)}return}
  ytPlayer=new YT.Player('yt',{width:'100%',height:'100%',videoId:s.yt,playerVars:{autoplay:1,playsinline:1},events:{
   onReady:e=>{e.target.setVolume(+$('#vol').value);e.target.setPlaybackRate?.(rate);const c=songs.find(x=>x.id===current);if(c?.yt){if(e.target.getVideoData().video_id!==c.yt)e.target.loadVideoById(c.yt);else e.target.playVideo()}else e.target.stopVideo()},
   onStateChange:e=>{if(!isYT())return;if(e.data===1)setPlaying(true);if(e.data===2)setPlaying(false);if(e.data===0)next(true)},
   onError:()=>toast('YouTube no permite reproducir este video aquí.')}});
 }else{
  let src;try{src=await mediaFor(s)}catch(e){return toast(e.message)}
  if(my!==token){if(src.startsWith('blob:'))URL.revokeObjectURL(src);return}
  if(url)URL.revokeObjectURL(url);url=src.startsWith('blob:')?src:null;prepareAudio(s);audio.src=src;$('#vbox').classList.toggle('off',!s.video);renderRows();renderNow();
  audio.play().catch(e=>toast(e.name==='NotAllowedError'?'Toca ▶ para empezar.':s.nd?'No pude reproducirla desde Navidrome.':'Tu navegador no pudo reproducir este formato.'));
 }
}
function toggle(){
 endFade();
 if(!current){const l=visible();if(l[0])play(l[0].id,l.map(s=>s.id));return}
 if(isYT()){if(!ytPlayer?.getPlayerState)return play(current);playing?ytPlayer.pauseVideo():ytPlayer.playVideo()}
 else audio.src?(audio.paused?audio.play():audio.pause()):play(current);
}
function next(auto){
 if(auto===true&&sleep.song){setSleep('0');stopAll();toast('Temporizador terminado: música en pausa.');return}
 if(auto===true&&repeat===2)return play(current);
 if(!queue.length)return;
 let i=queue.indexOf(current);
 if(auto===true&&repeat===0&&i===queue.length-1){stopAll();return}
 play(queue[(i+1)%queue.length]);
}
function prev(){
 const t=isYT()?ytPlayer?.getCurrentTime?.()||0:audio.currentTime;
 if(t>3)return isYT()?ytPlayer.seekTo(0,true):(audio.currentTime=0);
 if(queue.length)play(queue[(queue.indexOf(current)-1+queue.length)%queue.length]);
}
function progress(t,d){if(!d)return;$('#cur').textContent=fmt(t);$('#tot').textContent=fmt(d);if(document.activeElement!==$('#seek'))$('#seek').value=t/d*1000}
audio.ontimeupdate=()=>{if(!isYT())progress(audio.currentTime,audio.duration)};
audio.onplay=()=>setPlaying(true);audio.onpause=()=>{if(!isYT())setPlaying(false)};audio.onended=()=>next(true);
setInterval(()=>{if(isYT()&&ytPlayer?.getDuration)progress(ytPlayer.getCurrentTime(),ytPlayer.getDuration())},500);
$('#seek').oninput=e=>{endFade();const k=e.target.value/1000;if(isYT()){const d=ytPlayer?.getDuration?.();if(d)ytPlayer.seekTo(k*d,true)}else if(isFinite(audio.duration))audio.currentTime=k*audio.duration};
$('#seek').onchange=e=>e.target.blur();
$('#vol').value=store.get('vol')??80;audio.volume=$('#vol').value/100;
$('#vol').oninput=e=>{audio.volume=e.target.value/100;ytPlayer?.setVolume?.(+e.target.value);store.set('vol',e.target.value)};
$('#play').onclick=toggle;$('#next').onclick=()=>next();$('#prev').onclick=prev;
$('#shuffle').onclick=e=>{shuffle=!shuffle;e.currentTarget.classList.toggle('on',shuffle);setShuffle()};
$('#repeat').onclick=e=>{repeat=(repeat+1)%3;const b=e.currentTarget;b.classList.toggle('on',repeat>0);b.classList.toggle('one',repeat===2);if(view.type==='queue')renderQueue();toast(['Sin repetir','Repetir todo','Repetir esta canción'][repeat])};
if('mediaSession'in navigator){const m=navigator.mediaSession;m.setActionHandler('play',toggle);m.setActionHandler('pause',toggle);m.setActionHandler('nexttrack',()=>next());m.setActionHandler('previoustrack',prev)}

/* ---------- diálogos ---------- */
const dlg=$('#dlg');
function modal(html,onOk){
 dlg.innerHTML=`<form method="dialog">${html}</form>`;dlg.showModal();
 dlg.querySelector('form').onsubmit=e=>{if(e.submitter?.value==='ok'){e.preventDefault();dlg.close();onOk?.()}};
}
const acts=(ok='Guardar',extra='')=>`<div class="acts">${extra}<button class="btn" value="no" formnovalidate>Cancelar</button><button class="btn primary" value="ok">${ok}</button></div>`;
function ytHelp(id){
 modal(`<h3>YouTube necesita un servidor local</h3><p>YouTube bloquea su reproductor cuando la página se abre con doble clic. Abre una terminal en la carpeta del archivo y escribe:</p><p style="margin:10px 0"><code>python3 -m http.server 8000</code></p><p>Después entra en <code>http://localhost:8000/reproductor.html</code>. Esa dirección guarda su propia biblioteca, así que úsala siempre si vas a mezclar tu música y YouTube.</p><div class="acts"><a class="btn" href="https://www.youtube.com/watch?v=${esc(id)}" target="_blank" rel="noopener">Abrir en YouTube</a><button class="btn primary" value="no">Entendido</button></div>`);
}
function youtubeDialog(){
 modal(`<h3>Añadir desde YouTube</h3><label for="yl">Pega enlaces de videos o de una playlist (pública u oculta)</label><textarea id="yl" rows="4" required></textarea><label><input type="checkbox" id="ya" checked> Traer la playlist completa si el enlace es de una lista</label>${acts('Añadir')}`,()=>addYouTube($('#yl').value,$('#ya').checked));
}
/* selector de carátula compartido */
let draft=null;
const coverField=(q)=>`<label>Carátula</label><div class="coverbox"><div id="cp">${coverHTML(draft)}</div><div><button type="button" class="btn" data-cover="file">Subir JPG o PNG</button><button type="button" class="btn" data-cover="web">Buscar en internet</button><button type="button" class="btn" data-cover="none">Quitar</button></div></div><div id="websearch" hidden><label for="wq">Buscar carátula</label><div style="display:flex;gap:8px"><input type="text" id="wq" value="${esc(q)}"><button type="button" class="btn" data-cover="go">Buscar</button></div><div id="results"></div><p class="sub" style="margin-top:8px;white-space:normal">¿No aparece? <a id="gimg" target="_blank" rel="noopener" style="color:var(--accent)">Búscala en Google Imágenes</a>, descárgala y súbela.</p></div>`;
const setDraft=v=>{draft=v;$('#cp').innerHTML=coverHTML(v)};
function searchCovers(){
 const q=$('#wq').value.trim(),box=$('#results');if(!q)return;
 $('#gimg').href='https://www.google.com/search?tbm=isch&q='+encodeURIComponent(q+' portada');
 box.textContent='Buscando…';
 const cb='cb_'+uid(),s=document.createElement('script');
 const end=()=>{delete window[cb];s.remove();clearTimeout(t)};
 const fail=()=>{window[cb]=()=>{};s.remove();box.textContent='No pude conectar. Revisa tu internet.'};
 const t=setTimeout(fail,9000);
 window[cb]=data=>{end();const r=(data.results||[]).filter(x=>x.artworkUrl100);
  box.innerHTML=r.length?r.map(x=>`<button type="button" data-art="${esc(x.artworkUrl100.replace('100x100','600x600'))}" title="${esc(x.artistName+' – '+x.trackName)}"><img src="${esc(x.artworkUrl100)}" alt=""><div class="sub">${esc(x.artistName)}</div></button>`).join(''):'Sin resultados. Prueba con otras palabras.'};
 s.onerror=()=>{clearTimeout(t);fail()};
 s.src=`https://itunes.apple.com/search?media=music&entity=song&limit=12&term=${encodeURIComponent(q)}&callback=${cb}`;
 document.head.append(s);
}
dlg.addEventListener('click',e=>{
 const c=e.target.closest('[data-cover]')?.dataset.cover,a=e.target.closest('[data-art]');
 if(a)setDraft(a.dataset.art);
 if(c==='file')$('#img').click();
 if(c==='none')setDraft(null);
 if(c==='web'){$('#websearch').hidden=false;searchCovers()}
 if(c==='go')searchCovers();
});
dlg.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='wq'){e.preventDefault();searchCovers()}});
$('#img').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{setDraft(await shrink(f))}catch{toast('No pude leer esa imagen.')}};

function editSong(id){
 const s=songs.find(x=>x.id===id);draft=s.cover;
 modal(`<h3>Editar canción</h3><div class="chips"><button type="button" class="btn" id="q-next">Reproducir después</button><button type="button" class="btn" id="q-last">Añadir a la cola</button></div><label for="et">Título</label><input type="text" id="et" value="${esc(s.title)}" required><label for="ea">Artistas (sepáralos con comas)</label><input type="text" id="ea" value="${esc(s.artists.join(', '))}"><label for="eal">Álbum</label><input type="text" id="eal" value="${esc(s.album||'')}"><label for="eaa">Artista del álbum</label><input type="text" id="eaa" value="${esc(s.albumArtist||'')}"><label for="ed">Fecha de grabación (año, o año-mes-día)</label><input type="text" id="ed" value="${esc(s.date||'')}" placeholder="2024-05-17" pattern="\\d{4}(-\\d\\d(-\\d\\d)?)?"><label>Estado de ánimo</label>${moodChecks(moodsOf(s))}<label for="etr">Número de pista</label><input type="text" id="etr" inputmode="numeric" value="${s.track||''}">${coverField((s.artists[0]||'')+' '+s.title)}${acts('Guardar','<button type="button" class="btn danger" id="rm" style="margin-right:auto">Borrar</button>')}`,async()=>{
  s.edited=true;s.title=$('#et').value.trim()||s.title;s.artists=splitArtists($('#ea').value);s.cover=draft;s.album=$('#eal').value.trim();s.albumArtist=$('#eaa').value.trim();s.date=$('#ed').value.trim();s.track=parseInt($('#etr').value)||0;{const m=checkedMoods();if(String(m)!==String(moodsOf(s)))s.moods=m}await save('songs',s);if(view.type==='album')view.key=albumKey(s)||view.key;refresh()});
 $('#rm').onclick=()=>{dlg.close();confirmDelete([id])};
 $('#q-next').onclick=()=>{dlg.close();enqueue([id],true)};
 $('#q-last').onclick=()=>{dlg.close();enqueue([id],false)};
}
function confirmDelete(ids){
 modal(`<h3>¿Borrar ${ids.length===1?'esta canción':ids.length+' canciones'}?</h3><p>Se quita del reproductor y de tus playlists. Tus archivos originales no se tocan.</p>${acts('Borrar')}`,async()=>{
  for(const id of ids){await del('songs',id);await del('blobs',id);memory.blobs.delete(id)}
  songs=songs.filter(s=>!ids.includes(s.id));
  for(const p of lists){p.songs=p.songs.filter(x=>!ids.includes(x));await save('lists',p)}
  if(ids.includes(current)){stopAll();audio.removeAttribute('src');current=null}
  queue=queue.filter(x=>!ids.includes(x));selected.clear();refresh()});
}
function listDialog(p){
 draft=p?.cover||null;
 modal(`<h3>${p?'Editar playlist':'Nueva playlist'}</h3><label for="pn">Nombre</label><input type="text" id="pn" value="${esc(p?.name||'')}" required>${coverField(p?.name||'')}${acts(p?'Guardar':'Crear',p?'<button type="button" class="btn danger" id="rm" style="margin-right:auto">Borrar playlist</button>':'')}`,async()=>{
  const l=p||{id:uid(),songs:[]};l.name=$('#pn').value.trim()||'Sin nombre';l.cover=draft;if(!p)lists.push(l);await save('lists',l);view={type:'list',id:l.id};query='';selected.clear();refresh()});
 if(p)$('#rm').onclick=()=>modal(`<h3>¿Borrar «${esc(p.name)}»?</h3><p>Las canciones siguen en tu biblioteca.</p>${acts('Borrar')}`,async()=>{await del('lists',p.id);lists=lists.filter(x=>x!==p);view={type:'lists'};refresh()});
}
function pickSongs(){
 const p=lists.find(x=>x.id===view.id),rest=songs.filter(s=>!p.songs.includes(s.id));
 if(!rest.length){toast(songs.length?'Ya están todas. Puedes añadir archivos nuevos.':'Primero añade tu música.');return $('#files').click()}
 modal(`<h3>Añadir a ${esc(p.name)}</h3><div style="max-height:45vh;overflow:auto">${rest.map(s=>`<label style="color:var(--text)"><input type="checkbox" class="pk" value="${s.id}"> ${esc(s.title)} · ${esc(artistsOf(s).join(', '))}</label>`).join('')}</div>${acts('Añadir','<button type="button" class="btn" id="nf" style="margin-right:auto">Archivos nuevos</button>')}`,async()=>{
  p.songs.push(...[...dlg.querySelectorAll('.pk:checked')].map(c=>c.value));await save('lists',p);refresh()});
 $('#nf').onclick=()=>{dlg.close();$('#files').click()};
}
function selToList(){
 if(!lists.length)return toast('Crea primero una playlist con «＋ Nueva».');
 modal(`<h3>Añadir a una playlist</h3><select id="sl" translate="no">${lists.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>${acts('Añadir')}`,async()=>{
  const p=lists.find(x=>x.id===$('#sl').value);p.songs=[...new Set([...p.songs,...selected])];await save('lists',p);toast(`Añadidas a ${p.name}.`);selected.clear();refresh()});
}
function selArtist(){
 modal(`<h3>Asignar artistas</h3><label for="sa">Artistas, separados por comas</label><input type="text" id="sa" required><label><input type="checkbox" id="sk"> Conservar los artistas que ya tienen</label>${acts('Asignar')}`,async()=>{
  const names=splitArtists($('#sa').value);if(!names.length)return;
  for(const s of songs.filter(x=>selected.has(x.id))){s.artists=$('#sk').checked?[...new Set([...s.artists,...names])]:names;await save('songs',s)}
  selected.clear();refresh()});
}

/* ---------- temas ---------- */
const COLOR_KEYS=[['accent','Principal'],['bg','Fondo'],['side','Menú'],['card','Tarjetas'],['text','Texto']];
const palette=(name,accent,bg,side,card,text)=>({name,colors:{accent,bg,side,card,text}});
const PRESETS=[
 {...palette('Glass','#0a84ff','#e8ecf7','#ffffff','#ffffff','#10131c'),glass:true},
 {...palette('Glass oscuro','#64b5ff','#0b0e1a','#1b2033','#232940','#f4f6ff'),glass:true},
 palette('Claro','#0b6fb8','#eef6fb','#ddedf7','#ffffff','#0b2236'),
 palette('Oscuro','#4cc3e0','#061522','#04101b','#0c2133','#e4f3fb'),
 palette('iPod','#2f6fd0','#e9ebee','#d6d9de','#ffffff','#14171c'),
 palette('Vinilo','#e3a13b','#1a1310','#120d0b','#271c17','#f5e9d8'),
 palette('Synthwave','#ff4fd8','#160b2e','#0f0720','#241246','#f3e9ff'),
 palette('Océano','#4cc3e0','#0c1b26','#08141d','#132736','#e6f4f8'),
 palette('Atardecer','#e8643c','#fff3ea','#fde5d6','#fffaf6','#3a2019'),
 palette('Bosque','#8fce7a','#101a14','#0b130e','#19271e','#e8f2e6'),
 palette('Rosa','#d6478c','#fff0f6','#fbe0ec','#ffffff','#3b1729'),
 palette('Neón','#39ffb0','#0a0a0f','#050508','#15151f','#f2f2ff')
];
const FONTS={system:['Del sistema','system-ui,-apple-system,"Segoe UI",Roboto,sans-serif'],serif:['Clásica','Georgia,"Times New Roman",serif'],round:['Redondeada','ui-rounded,"SF Pro Rounded","Nunito","Varela Round",system-ui,sans-serif'],mono:['Máquina de escribir','ui-monospace,Menlo,Consolas,monospace'],hand:['A mano','"Comic Sans MS","Chalkboard SE","Comic Neue",cursive'],custom:['Mi fuente','"NexCustom",system-ui,sans-serif']};
let custom=null,myThemes=[],fontFace=null,fontLoaded='';
const isHex=c=>/^#[0-9a-f]{6}$/i.test(c);
const lum=h=>{const n=parseInt(h.slice(1),16);return(.299*(n>>16)+.587*(n>>8&255)+.114*(n&255))/255};
/* limpia cualquier tema, también los importados */
function cleanTheme(t){
 if(!t||!t.colors||!COLOR_KEYS.every(([k])=>isHex(t.colors[k])))return null;
 const num=(v,a,b,d)=>Number.isFinite(+v)?Math.min(b,Math.max(a,+v)):d;
 const data=(v,re)=>typeof v==='string'&&re.test(v)?v:null;
 const fontData=data(t.fontData,/^data:[\w\/+.-]*;base64,[A-Za-z0-9+\/=]+$/);
 return{id:uid(),name:String(t.name||'Mi tema').slice(0,40),colors:Object.fromEntries(COLOR_KEYS.map(([k])=>[k,t.colors[k]])),
  font:Object.hasOwn(FONTS,t.font)&&(t.font!=='custom'||fontData)?t.font:'system',fontData,fontName:String(t.fontName||'').slice(0,60),
  photo:data(t.photo,/^data:image\/(jpeg|png);base64,[A-Za-z0-9+\/=]+$/),veil:num(t.veil,0,95,70),size:num(t.size,13,19,15),glass:t.glass===true};
}
async function useFont(data){
 if(data===fontLoaded)return true;
 try{const f=new FontFace('NexCustom',await(await fetch(data)).arrayBuffer());await f.load();if(fontFace)document.fonts.delete(fontFace);document.fonts.add(f);fontFace=f;fontLoaded=data;return true}catch{return false}
}
function applyTheme(){
 const r=document.documentElement,names=['--accent','--bg','--side','--card','--text','--muted','--line','--accent-soft','--on','--font','--size','--photo','--veil'];
 names.forEach(n=>r.style.removeProperty(n));document.body.classList.toggle('photo',!!custom?.photo);document.body.classList.toggle('glass',!!custom?.glass);document.body.classList.toggle('sea',!custom);
 if(!custom){r.dataset.theme=store.get('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');return}
 const c=custom.colors,set=(n,v)=>r.style.setProperty(n,v);
 r.dataset.theme=lum(c.bg)<.5?'dark':'light';
 for(const[k]of COLOR_KEYS)set('--'+k,c[k]);
 set('--muted',`color-mix(in srgb,${c.text} 65%,${c.bg})`);set('--line',`color-mix(in srgb,${c.text} 14%,${c.bg})`);
 set('--accent-soft',`color-mix(in srgb,${c.accent} 20%,${c.card})`);set('--on',lum(c.accent)>.6?'#111111':'#ffffff');
 set('--font',FONTS[custom.font][1]);set('--size',custom.size+'px');
 if(custom.photo){set('--photo',`url("${custom.photo}")`);set('--veil',custom.veil+'%')}
 if(custom.fontData)useFont(custom.fontData);
}
const persist=async()=>{if(db)await tx('blobs','readwrite',s=>s.put({active:custom,mine:myThemes},'themes')).catch(()=>toast('No se pudo guardar el tema.'))};
/* copia editable de lo que se ve ahora */
function draftTheme(){
 if(custom)return custom;
 const p=PRESETS.find(p=>p.name===(document.documentElement.dataset.theme==='dark'?'Oscuro':'Claro'));
 return custom=cleanTheme({name:'Mi tema',colors:{...p.colors}});
}
const themeTile=(t,attr)=>`<button class="tile" ${attr}><div class="swatch ${t.glass?'gl':''}" style="background:${t.colors.bg}${t.photo?` url(${t.photo}) center/cover`:''}">${['accent','card','text'].map(k=>`<i style="background:${t.colors[k]}"></i>`).join('')}</div><div class="title">${esc(t.name)}</div></button>`;
function renderThemes(){
 const base=PRESETS.find(p=>p.name===(document.documentElement.dataset.theme==='dark'?'Oscuro':'Claro'));
 const t=custom||{colors:base.colors,font:'system',photo:null,veil:70,size:15,name:'Mi tema'};
 $('#main').innerHTML=`<div class="head"><h2>Temas</h2><button class="btn" data-act="th-import">Importar</button><button class="btn" data-act="th-export">Exportar</button><button class="btn" data-act="th-reset">Restablecer</button></div>
 <h3 class="sec">Listos para usar</h3><div class="grid small">${PRESETS.map((p,i)=>themeTile(p,`data-act="th-preset" data-i="${i}"`)).join('')}</div>
 <h3 class="sec">Mis temas</h3>${myThemes.length?`<div class="grid small">${myThemes.map(m=>`<div class="mine">${themeTile(m,`data-act="th-use" data-i="${m.id}"`)}<button class="link" data-act="th-del" data-i="${m.id}">Borrar</button></div>`).join('')}</div>`:'<p class="sub">Aún no has guardado ninguno.</p>'}
 <h3 class="sec">Personalizar</h3><div class="panel">
  <div class="colors">${COLOR_KEYS.map(([k,l])=>`<label>${l}<input type="color" data-color="${k}" value="${t.colors[k]}"></label>`).join('')}</div>
  <label class="switch"><input type="checkbox" id="th-glass" ${t.glass?'checked':''}> Efecto cristal (Glass)</label>
  <label>Tipo de letra<select id="th-font">${Object.entries(FONTS).filter(([k])=>k!=='custom'||t.fontData).map(([k,v])=>`<option value="${k}" ${t.font===k?'selected':''}>${esc(k==='custom'&&t.fontName?t.fontName:v[0])}</option>`).join('')}</select></label>
  <button class="btn" data-act="th-font">Subir fuente (TTF, OTF o WOFF)</button>
  <label>Tamaño de letra<input type="range" id="th-size" min="13" max="19" value="${t.size}"></label>
  <div class="acts left"><button class="btn" data-act="th-photo">${t.photo?'Cambiar foto de fondo':'Añadir foto de fondo'}</button>${t.photo?'<button class="btn" data-act="th-nophoto">Quitar foto</button>':''}</div>
  ${t.photo?`<label>Cuánto se atenúa la foto<input type="range" id="th-veil" min="0" max="95" value="${t.veil}"></label>`:''}
  <label>Nombre del tema<input type="text" id="th-name" maxlength="40" value="${esc(t.name)}"></label>
  <button class="btn primary" data-act="th-save">Guardar en mis temas</button></div>`;
}
async function themeChanged(redraw=true){applyTheme();await persist();if(redraw){renderSide();renderThemes()}}
const themeActions={
 'th-preset':i=>{const d=draftTheme();d.colors={...PRESETS[i].colors};d.glass=!!PRESETS[i].glass;d.name=PRESETS[i].name;themeChanged()},
 'th-use':id=>{custom=structuredClone(myThemes.find(t=>t.id===id));themeChanged()},
 'th-del':id=>modal(`<h3>¿Borrar este tema?</h3>${acts('Borrar')}`,()=>{myThemes=myThemes.filter(t=>t.id!==id);themeChanged()}),
 'th-reset':()=>{custom=null;themeChanged()},
 'th-save':()=>{const d=draftTheme();d.name=$('#th-name').value.trim()||'Mi tema';const i=myThemes.findIndex(t=>t.name===d.name),copy={...structuredClone(d),id:i<0?uid():myThemes[i].id};i<0?myThemes.push(copy):myThemes[i]=copy;themeChanged();toast('Tema guardado.')},
 'th-photo':()=>$('#th-photofile').click(),
 'th-nophoto':()=>{draftTheme().photo=null;themeChanged()},
 'th-font':()=>$('#th-fontfile').click(),
 'th-import':()=>$('#th-jsonfile').click(),
 'th-export':()=>{const d=draftTheme(),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:'application/json'}));a.download=(d.name.replace(/[^\p{L}\p{N} _-]/gu,'')||'tema')+'.nexplay.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);persist()}
};
function photoURL(file){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),i=new Image();
 i.onload=()=>{const k=Math.min(1,1920/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);c.getContext('2d').drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c.toDataURL('image/jpeg',.85))};
 i.onerror=()=>{URL.revokeObjectURL(u);rej()};i.src=u})}
const pick=(id,fn)=>$(id).onchange=async e=>{const f=e.target.files[0];e.target.value='';if(f)await fn(f)};
pick('#th-photofile',async f=>{try{const p=await photoURL(f);draftTheme().photo=p;themeChanged()}catch{toast('No pude leer esa imagen.')}});
pick('#th-fontfile',async f=>{
 if(f.size>5e6)return toast('La fuente pesa demasiado (máximo 5 MB).');
 const data=await new Promise(res=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(f)});
 if(!await useFont(data))return toast('Ese archivo no es una fuente válida.');
 Object.assign(draftTheme(),{font:'custom',fontData:data,fontName:f.name.replace(/\.[^.]+$/,'')});themeChanged();
});
pick('#th-jsonfile',async f=>{
 let t=null;try{if(f.size<2e7)t=cleanTheme(JSON.parse(await f.text()))}catch{}
 if(!t)return toast('Ese archivo no es un tema de NexPlay.');
 myThemes.push(t);custom=structuredClone(t);themeChanged();toast('Tema importado.');
});
$('#main').addEventListener('input',e=>{
 const el=e.target;
 if(el.dataset.color)draftTheme().colors[el.dataset.color]=el.value;
 else if(el.id==='th-glass')draftTheme().glass=el.checked;
 else if(el.id==='th-size')draftTheme().size=+el.value;
 else if(el.id==='th-veil')draftTheme().veil=+el.value;
 else if(el.id==='th-name'){draftTheme().name=el.value;return}
 else if(el.id==='th-font')draftTheme().font=el.value;
 else return;
 applyTheme();
});
$('#main').addEventListener('change',e=>{if(e.target.matches('[data-color],#th-glass,#th-size,#th-veil,#th-font,#th-name')){persist();renderSide()}});

/* ---------- soniditos ---------- */
let soundsOn=store.get('sounds')!=='off',actx=null;
function blip(freqs=[620],gain=.05){
 if(!soundsOn)return;
 try{actx||=new(window.AudioContext||window.webkitAudioContext)();actx.resume();
  freqs.forEach((f,i)=>{const o=actx.createOscillator(),g=actx.createGain(),t=actx.currentTime+i*.06;o.frequency.value=f;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(gain,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+.09);o.connect(g).connect(actx.destination);o.start(t);o.stop(t+.1)})}catch{}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button,input[type=checkbox]');if(!b)return;
 if(b.id==='play'||b.dataset.act==='playsong')blip([523,784]);
 else if(b.id==='next')blip([660,880]);else if(b.id==='prev')blip([880,660]);
 else if(b.matches('.nav,.tile'))blip([520]);else if(b.value==='ok')blip([660,990]);else blip([720],.035);
},true);

/* ---------- fuentes externas: Navidrome y Google Drive ---------- */
let sources={nd:null,drive:{client:''}};
const persistSources=async()=>{if(db)await tx('blobs','readwrite',s=>s.put(sources,'sources')).catch(()=>toast('No se pudo guardar la conexión.'))};
async function putMany(name,items){if(db&&items.length)await tx(name,'readwrite',s=>{let r;for(const x of items)r=s.put(x);return r}).catch(()=>toast('No se pudo guardar: puede que falte espacio.'))}
function md5(str){
 const d=new TextEncoder().encode(str),n=((d.length+8>>6)+1)*16,x=new Uint32Array(n);
 d.forEach((b,i)=>x[i>>2]|=b<<(i%4*8));x[d.length>>2]|=128<<(d.length%4*8);x[n-2]=d.length*8;
 const S=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21],h=[0x67452301,0xefcdab89,0x98badcfe,0x10325476];
 for(let o=0;o<n;o+=16){let[a,b,c,e]=h;
  for(let i=0;i<64;i++){const r=i>>4,f=r===0?(b&c)|(~b&e):r===1?(e&b)|(~e&c):r===2?b^c^e:c^(b|~e),g=r===0?i:r===1?(5*i+1)%16:r===2?(3*i+5)%16:7*i%16,
   v=a+f+Math.floor(Math.abs(Math.sin(i+1))*2**32)+x[o+g]|0,k=S[r*4+i%4];a=e;e=c;c=b;b=b+(v<<k|v>>>32-k)|0}
  [a,b,c,e].forEach((v,i)=>h[i]=h[i]+v|0)}
 return h.map(v=>[0,8,16,24].map(k=>(v>>>k&255).toString(16).padStart(2,'0')).join('')).join('');
}
const ndURL=(method,params={},c=sources.nd)=>`${c.url}/rest/${method}?`+new URLSearchParams({u:c.user,t:c.token,s:c.salt,v:'1.16.1',c:'NexPlay',f:'json',...params});
async function nd(method,params,c){
 const r=await fetch(ndURL(method,params,c)),j=(await r.json())['subsonic-response'];
 if(j.status!=='ok')throw new Error(j.error?.message||'El servidor rechazó la petición');
 return j;
}
async function ndConnect(url,user,pass){
 url=url.trim().replace(/\/+$/,'').replace(/\/app.*$/,'');if(!/^https?:\/\//i.test(url))url='http://'+url;
 const salt=uid(),c={url,user:user.trim(),salt,token:md5(pass+salt)};
 toast('Conectando…');
 try{await nd('ping',{},c)}catch(e){return toast(e instanceof TypeError||e instanceof SyntaxError?'No pude llegar al servidor. Revisa la dirección y que esté encendido.':e.message)}
 sources.nd=c;await persistSources();await ndSync();
}
async function ndSync(){
 if(!sources.nd)return;
 try{
  const known=new Map(songs.filter(s=>s.nd).map(s=>[s.nd,s])),changed=new Set();
  const take=x=>{let s=known.get(x.id);if(!s){s={id:uid(),nd:x.id,added:Date.now()+known.size};songs.push(s);known.set(x.id,s)}
   if(!s.edited)Object.assign(s,{album:x.album,albumArtist:x.displayAlbumArtist,track:x.track,disc:x.discNumber,date:x.year?String(x.year):''});
   s.genre=x.genre||s.genre;
   Object.assign(s,{title:s.edited?s.title:x.title,artists:s.edited?s.artists:splitArtists((x.artists?.map(a=>a.name).join(';'))||x.artist||''),duration:x.duration||0,format:(x.suffix||'').toUpperCase()});
   if(!s.edited)s.cover=x.coverArt?ndURL('getCoverArt',{id:x.coverArt,size:300}):null;changed.add(s);return s};
  for(let off=0;;off+=500){
   toast(`Leyendo Navidrome… ${off||''}`);
   const l=(await nd('search3',{query:'',songCount:500,songOffset:off,albumCount:0,artistCount:0})).searchResult3.song||[];
   l.forEach(take);if(l.length<500)break;
  }
  const pls=(await nd('getPlaylists')).playlists.playlist||[];
  for(const x of pls){
   const entries=(await nd('getPlaylist',{id:x.id})).playlist.entry||[];
   let p=lists.find(l=>l.nd===x.id);if(!p){p={id:uid(),nd:x.id,name:x.name,songs:[],cover:null};lists.push(p)}
   p.songs=entries.map(e=>take(e).id);await save('lists',p);
  }
  await putMany('songs',[...changed]);
  toast(`Navidrome: ${changed.size} canciones y ${pls.length} playlists.`);refresh();
 }catch(e){toast('No pude sincronizar Navidrome: '+e.message)}
}
let gToken=null,gExpires=0,gsi=null;
const loadGSI=()=>gsi||=new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.onload=res;s.onerror=()=>{gsi=null;s.remove();rej(new Error('No hay conexión con Google'))};document.head.append(s)});
async function driveToken(){
 if(gToken&&Date.now()<gExpires)return gToken;
 if(location.protocol==='file:')throw new Error('Google Drive necesita abrir NexPlay en http://localhost:8000');
 if(!sources.drive.client)throw new Error('Falta tu ID de cliente en «Conectar»');
 await loadGSI();
 return new Promise((res,rej)=>google.accounts.oauth2.initTokenClient({client_id:sources.drive.client,scope:'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file',
  callback:r=>{if(r.error)return rej(new Error('Google no dio permiso'));gToken=r.access_token;gExpires=Date.now()+(r.expires_in-60)*1000;res(gToken)},
  error_callback:()=>rej(new Error('Se cerró o bloqueó la ventana de Google. Intenta otra vez.'))}).requestAccessToken());
}
async function gfetch(path){
 const r=await fetch('https://www.googleapis.com/drive/v3/'+path,{headers:{Authorization:'Bearer '+await driveToken()}});
 if(r.status===401)gToken=null;
 if(!r.ok)throw new Error(r.status===404?'No encuentro ese archivo o carpeta en tu Drive':'Google Drive respondió con error '+r.status);
 return r;
}
async function gquery(q){
 const out=[];let page='';
 do{const j=await(await gfetch('files?'+new URLSearchParams({q,pageSize:1000,pageToken:page,fields:'nextPageToken,files(id,name,mimeType)',supportsAllDrives:true,includeItemsFromAllDrives:true}))).json();out.push(...j.files);page=j.nextPageToken||''}while(page);
 return out;
}
async function driveImport(link){
 const folder=link.match(/folders\/([\w-]+)/)?.[1]||(/^[\w-]{15,}$/.test(link.trim())?link.trim():null);
 if(link.trim()&&!folder)return toast('Ese enlace no parece de una carpeta de Drive.');
 try{
  await driveToken();toast('Leyendo tu Drive…');
  let files=[],name=null;
  if(folder){
   name=(await(await gfetch(`files/${folder}?fields=name&supportsAllDrives=true`)).json()).name;
   const pending=[folder],seen=new Set();
   while(pending.length){const id=pending.shift();if(seen.has(id))continue;seen.add(id);
    for(const f of await gquery(`'${id}' in parents and trashed=false`))f.mimeType==='application/vnd.google-apps.folder'?pending.push(f.id):files.push(f)}
  }else files=await gquery("mimeType contains 'audio/' and trashed=false");
  files=files.filter(f=>AUDIO_EXT.test(f.name)||f.mimeType.startsWith('audio/')).sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true}));
  if(!files.length)return toast('No encontré música ahí.');
  let p=null;if(name){p=lists.find(l=>l.gd===folder);if(!p){p={id:uid(),gd:folder,name,songs:[],cover:null};lists.push(p)}}
  const changed=[];
  for(const f of files){
   let s=songs.find(x=>x.gd===f.id);
   if(!s){const base=f.name.replace(/\.[^.]+$/,''),parts=base.split(' - ');
    s={id:uid(),gd:f.id,title:parts.length>1?parts.slice(1).join(' - '):base,artists:splitArtists(parts.length>1?parts[0]:''),cover:null,duration:0,format:(f.name.match(/\.([^.]+)$/)?.[1]||'').toUpperCase(),added:Date.now()+changed.length};songs.push(s);changed.push(s)}
   if(p&&!p.songs.includes(s.id))p.songs.push(s.id);
  }
  await putMany('songs',changed);if(p)await save('lists',p);
  toast(`Drive: ${changed.length} canciones nuevas.`);refresh();
 }catch(e){toast(e.message)}
}
/* de dónde sale el audio de cada canción */
async function mediaFor(s){
 if(s.nd){if(!sources.nd)throw new Error('Vuelve a conectar Navidrome en «Conectar»');return ndURL('stream',{id:s.nd})}
 if(s.gd){
  toast('Descargando de Drive…');
  let b=await(await gfetch(`files/${s.gd}?alt=media&supportsAllDrives=true`)).blob();
  if(!s.tagged){const t=await readTags(new File([b],'x'));if(t.title&&!s.edited)s.title=t.title;if(t.artist&&!s.edited)s.artists=splitArtists(t.artist);if(t.cover&&!s.cover)s.cover=t.cover;for(const k of['album','albumArtist','date','track','disc'])if(t[k]&&!s[k])s[k]=t[k];s.tagged=true;await save('songs',s)}
  if(/^AIF/.test(s.format))b=await aiffToWav(b).catch(()=>b);
  $('#toast').hidden=true;return URL.createObjectURL(b);
 }
 const b=await getBlob(s.id);
 if(!b)throw new Error('No encuentro el archivo de esta canción. Vuelve a añadirlo.');
 return URL.createObjectURL(b);
}
function renderConnect(){
 const c=sources.nd;
 $('#main').innerHTML=`<div class="head"><h2>Conectar</h2></div>
 <div class="panel"><h3>Navidrome</h3>${c?`<p>Conectado a <b>${esc(c.url)}</b> como ${esc(c.user)}.</p><div class="acts left"><button class="btn primary" data-act="nd-sync">Sincronizar</button><button class="btn danger" data-act="nd-off">Desconectar</button></div>`
 :`<label>Dirección del servidor<input type="text" id="nd-url" placeholder="http://192.168.1.10:4533" autocapitalize="off"></label><label>Usuario<input type="text" id="nd-user" autocapitalize="off" autocomplete="username"></label><label>Contraseña<input type="password" id="nd-pass" autocomplete="current-password"></label><button class="btn primary" data-act="nd-on">Conectar</button>`}</div>
 <div class="panel"><h3>Tu cuenta: música en la nube</h3><p>Guarda tu biblioteca en tu cuenta de Google y recupérala en otro dispositivo. Usa el ID de cliente del apartado Google Drive, más abajo.</p>${store.get('cloudDate')?`<p class="sub">Último guardado desde aquí: ${esc(store.get('cloudDate'))}</p>`:''}<div class="acts left"><button class="btn primary" data-more="cloudsave">Guardar en mi nube</button><button class="btn" data-more="cloudload">Recuperar de mi nube</button></div></div>
 <div class="panel"><h3>Archivo de guardado</h3><p>Lleva tus canciones, videos, playlists y temas a otro dispositivo. Al guardar puedes incluir tu cuenta y contraseñas. Las canciones de Navidrome se sincronizan desde tu servidor.</p><div class="acts left"><button class="btn primary" data-act="backup-save">Guardar todo</button><button class="btn" data-act="backup-load">Cargar archivo</button></div></div>
 <div class="panel"><h3>Apple Music (archivos locales)</h3><ol><li>En la app Música del Mac: Archivo → Biblioteca → Exportar biblioteca.</li><li>Añade aquí tu carpeta de música (normalmente Música → Music → Media).</li><li>Después elige el archivo XML para traer tus playlists y datos.</li></ol><p>Las canciones de la suscripción están protegidas y no se pueden reproducir fuera de Apple Music.</p><div class="acts left"><button class="btn primary" data-act="folder">1. Carpeta de música</button><button class="btn" data-act="apple-xml">2. Archivo XML</button></div></div>
 <div class="panel"><h3>Google Drive</h3>
  <details><summary>Cómo conseguir tu ID de cliente (una sola vez)</summary><ol><li>Entra en <a href="https://console.cloud.google.com/" target="_blank" rel="noopener">Google Cloud Console</a> y crea un proyecto.</li><li>Activa la «Google Drive API».</li><li>En «Pantalla de consentimiento», elige usuarios externos y añade tu correo como usuario de prueba.</li><li>Crea una credencial «ID de cliente de OAuth» de tipo «Aplicación web».</li><li>En «Orígenes autorizados de JavaScript» escribe <code>${esc(location.protocol==='file:'?'http://localhost:8000':location.origin)}</code></li><li>Copia el ID y pégalo aquí.</li></ol></details>
  <label>ID de cliente<input type="text" id="gd-client" value="${esc(sources.drive.client)}" placeholder="…apps.googleusercontent.com" autocapitalize="off"></label>
  <label>Enlace de una carpeta (vacío para traer toda tu música)<input type="text" id="gd-folder" placeholder="https://drive.google.com/drive/folders/…" autocapitalize="off"></label>
  <button class="btn primary" data-act="gd-go">Traer música de Drive</button></div>`;
 if(sources.drive.client)loadGSI().catch(()=>{});
}
const sourceActions={
 'backup-save':exportLibrary,'backup-load':()=>$('#backup').click(),'apple-xml':()=>$('#applexml').click(),
 'nd-on':()=>ndConnect($('#nd-url').value,$('#nd-user').value,$('#nd-pass').value).then(()=>{if(view.type==='connect')renderConnect()}),
 'nd-sync':ndSync,
 'nd-off':()=>modal(`<h3>¿Desconectar Navidrome?</h3><p>Sus canciones y playlists se quitan de NexPlay. En tu servidor no se borra nada.</p>${acts('Desconectar')}`,async()=>{
  const ids=songs.filter(s=>s.nd).map(s=>s.id);if(ids.includes(current)){stopAll();audio.removeAttribute('src');current=null}
  for(const id of ids)await del('songs',id);songs=songs.filter(s=>!s.nd);queue=queue.filter(x=>!ids.includes(x));
  for(const p of lists.filter(l=>l.nd))await del('lists',p.id);lists=lists.filter(l=>!l.nd);
  for(const p of lists){p.songs=p.songs.filter(x=>!ids.includes(x));await save('lists',p)}
  sources.nd=null;await persistSources();refresh()}),
 'gd-go':async()=>{sources.drive.client=$('#gd-client').value.trim();const link=$('#gd-folder').value;persistSources();await driveImport(link)},
 sounds:()=>{soundsOn=!soundsOn;store.set('sounds',soundsOn?'on':'off');blip([523,784]);renderSide();if(view.type==='settings')renderSettings()}
};

/* ---------- álbumes ---------- */
const albumKey=s=>s.album?(s.album+'\u0001'+(s.albumArtist||s.artists[0]||'')).toLowerCase():'';
const autoRank=s=>(s.disc||1)*10000+(s.track||9999);
const albumSongs=key=>songs.filter(s=>albumKey(s)===key).sort((a,b)=>(a.pos??1e9)-(b.pos??1e9)||autoRank(a)-autoRank(b)||a.title.localeCompare(b.title,'es',{numeric:true}));
let albumSort=store.get('albumSort')||'name',albumOrder=[];
try{albumOrder=JSON.parse(store.get('albumOrder'))||[]}catch{}
function albums(){
 const keys=[...new Set(songs.map(albumKey).filter(Boolean))];
 const list=keys.map(key=>{const l=albumSongs(key),f=l[0];return{key,songs:l,name:f.album,artist:f.albumArtist||artistsOf(f)[0],cover:l.find(s=>s.cover)?.cover,date:l.map(s=>s.date).filter(Boolean).sort()[0]||''}});
 const cmp=(a,b)=>a.localeCompare(b,'es',{numeric:true}),at=k=>{const i=albumOrder.indexOf(k);return i<0?1e9:i};
 return list.sort({name:(a,b)=>cmp(a.name,b.name),artist:(a,b)=>cmp(a.artist,b.artist)||cmp(a.date,b.date),date:(a,b)=>cmp(b.date,a.date),manual:(a,b)=>at(a.key)-at(b.key)||cmp(a.name,b.name)}[albumSort]);
}
function renderAlbums(){
 const l=albums(),manual=albumSort==='manual';
 $('#main').innerHTML=`<div class="head"><h2>Álbumes</h2><select id="asort" class="btn" aria-label="Ordenar álbumes">${[['name','Por nombre'],['artist','Por artista'],['date','Más recientes'],['manual','Orden manual']].map(([v,t])=>`<option value="${v}" ${albumSort===v?'selected':''}>${t}</option>`).join('')}</select><button class="btn" data-act="cfview">${albumView==='flow'?'Cuadrícula':'Cover Flow'}</button><button class="btn" data-act="rescan">Releer datos</button></div>`+
 (l.length&&albumView==='flow'?'<div id="flow"></div>':l.length?`<div class="grid">${l.map(a=>`<div class="albumtile" ${manual?`draggable="true" data-drag="${esc(a.key)}"`:''}><button class="tile" data-album="${esc(a.key)}">${coverHTML(a.cover,ic('list'))}<div class="title" translate="no">${esc(a.name)}</div><div class="sub" translate="no">${esc(a.artist)}${a.date?' · '+esc(a.date.slice(0,4)):''} · ${a.songs.length}</div></button>${manual?`<div class="moves"><button class="btn" data-act="amove" data-key="${esc(a.key)}" data-dir="-1" aria-label="Mover antes">◀</button><button class="btn" data-act="amove" data-key="${esc(a.key)}" data-dir="1" aria-label="Mover después">▶</button></div>`:''}</div>`).join('')}</div>`
 :'<div class="empty"><b>Aún no hay álbumes</b>Se crean solos con los datos de tus canciones. También puedes seleccionar canciones y pulsar «Poner en álbum», o usar «Releer datos».</div>');
 if($('#flow'))renderFlow();
}
function moveItem(list,from,to){if(from<0||to<0||to>=list.length||from===to)return false;list.splice(to,0,...list.splice(from,1));return true}
function moveAlbum(key,to){
 const keys=albums().map(a=>a.key);
 if(!moveItem(keys,keys.indexOf(key),typeof to==='string'?keys.indexOf(to):keys.indexOf(key)+to))return;
 albumOrder=keys;store.set('albumOrder',JSON.stringify(keys));renderAlbums();
}
const canReorder=()=>(view.type==='album'||view.type==='list')&&!query;
async function moveSong(id,to){
 const ids=visible().map(s=>s.id),from=ids.indexOf(id);
 if(!moveItem(ids,from,typeof to==='string'?ids.indexOf(to):from+to))return;
 if(view.type==='list'){const p=lists.find(x=>x.id===view.id);p.songs=ids;await save('lists',p)}
 else{const changed=ids.map((x,i)=>Object.assign(songs.find(s=>s.id===x),{pos:i}));await putMany('songs',changed)}
 renderRows();
}
async function autoOrder(){const l=albumSongs(view.key);l.forEach(s=>delete s.pos);await putMany('songs',l);renderRows();toast('Orden automático: disco y número de pista.')}
async function rescan(){
 let n=0;const pending=songs.filter(s=>!s.yt&&!s.nd&&!s.gd&&!s.edited);
 for(const [i,s] of pending.entries()){
  toast(`Releyendo ${i+1} de ${pending.length}…`);
  const b=await getBlob(s.id);if(!b)continue;
  const t=await readTags(new File([b],'x'));
  const extra=Object.fromEntries(['album','albumArtist','date','track','disc','genre'].filter(k=>t[k]&&!s[k]).map(k=>[k,t[k]]));
  if(Object.keys(extra).length){Object.assign(s,extra);await save('songs',s);n++}
 }
 toast(n?`Datos actualizados en ${n} canciones.`:'No encontré datos nuevos.');refresh();
}
function selAlbum(){
 modal(`<h3>Poner en un álbum</h3><label for="al">Nombre del álbum</label><input type="text" id="al" required><label for="aa">Artista del álbum</label><input type="text" id="aa">${acts('Guardar')}`,async()=>{
  const l=songs.filter(s=>selected.has(s.id));
  for(const s of l){s.album=$('#al').value.trim();s.albumArtist=$('#aa').value.trim()||artistsOf(l[0])[0];delete s.pos}
  await putMany('songs',l);selected.clear();refresh()});
}
const niceDate=d=>/^\d{4}-\d\d-\d\d$/.test(d||'')?d.split('-').reverse().join('/'):d||'';

/* ---------- archivo de guardado ---------- */
const MAGIC='NEXPLAY1';
async function libraryBlob(vault){
 toast('Preparando tu biblioteca…');
 const keep=songs.filter(s=>!s.nd),parts=[],index=[];
 for(const s of keep){if(s.yt||s.gd)continue;const b=await getBlob(s.id);if(b){parts.push(b);index.push({id:s.id,size:b.size,type:b.type})}}
 const ids=new Set(keep.map(s=>s.id));
 const json=new TextEncoder().encode(JSON.stringify({songs:keep,lists:lists.filter(l=>!l.nd).map(l=>({...l,songs:l.songs.filter(x=>ids.has(x))})),themes:{active:custom,mine:myThemes},albumOrder,stats,blobs:index,vault}));
 const len=new Uint8Array(4);new DataView(len.buffer).setUint32(0,json.length,true);
 return new Blob([MAGIC,len,json,...parts],{type:'application/octet-stream'});
}
async function exportLibrary(vault){
 const a=document.createElement('a');a.href=URL.createObjectURL(await libraryBlob(vault?.data?vault:undefined));
 a.download=`Mi biblioteca ${new Date().toISOString().slice(0,10)}.nexplay`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 toast('Archivo de guardado creado.');
}
/* los datos de un archivo ajeno se revisan campo por campo */
const okId=v=>typeof v==='string'&&/^\w{1,40}$/.test(v);
const okCover=v=>typeof v==='string'&&(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+\/=]+$/.test(v)||/^https:\/\/(i\.ytimg\.com|[\w-]+\.mzstatic\.com)\//.test(v))?v:null;
const str=v=>typeof v==='string'?v.slice(0,300):'';
function cleanSong(s){
 if(!s||!okId(s.id))return null;
 const o={id:s.id,title:str(s.title)||'Sin título',artists:(Array.isArray(s.artists)?s.artists:[]).map(str).filter(Boolean),cover:okCover(s.cover),duration:+s.duration||0,added:+s.added||Date.now()};
 if(Array.isArray(s.moods))o.moods=s.moods.filter(m=>Object.hasOwn(MOODS,m));
 for(const k of['format','file','album','albumArtist','date','genre'])if(s[k])o[k]=str(s[k]);
 for(const k of['track','disc'])if(+s[k])o[k]=+s[k];
 if(Number.isFinite(s.pos))o.pos=s.pos;
 if(+s.fav>0)o.fav=+s.fav;
 if(typeof s.lyrics==='string')o.lyrics=s.lyrics.slice(0,20000);
 if(/^[\w-]{11}$/.test(s.yt||''))o.yt=s.yt;
 if(/^[\w-]{10,}$/.test(s.gd||''))o.gd=s.gd;
 for(const k of['video','edited','tagged'])if(s[k])o[k]=true;
 return o;
}
async function importLibrary(file){
 try{
  const head=new Uint8Array(await file.slice(0,12).arrayBuffer());
  if(txt(head.subarray(0,8))!==MAGIC)return toast('Ese archivo no es un guardado de NexPlay.');
  const n=view32(head,8,true),data=JSON.parse(await file.slice(12,12+n).text());
  const where=new Map();let off=12+n;
  for(const b of data.blobs){where.set(b.id,[off,off+b.size,/^(audio|video)\/[\w.+-]+$/.test(b.type)?b.type:'']);off+=b.size}
  if(off>file.size)return toast('El archivo está incompleto. Cópialo otra vez.');
  navigator.storage?.persist?.();
  const map=new Map();let added=0;
  for(const [i,raw] of data.songs.entries()){
   const s=cleanSong(raw);if(!s)continue;
   const same=songs.find(x=>x.id===s.id||(s.file&&x.file===s.file)||(s.yt&&x.yt===s.yt)||(s.gd&&x.gd===s.gd));
   if(same){map.set(s.id,same.id);if(s.fav&&!same.fav){same.fav=s.fav;await save('songs',same)}continue}
   if(!s.yt&&!s.gd){const w=where.get(s.id);if(!w)continue;toast(`Cargando ${i+1} de ${data.songs.length}…`);await putBlob(s.id,file.slice(...w))}
   songs.push(s);await save('songs',s);map.set(s.id,s.id);added++;
  }
  for(const l of data.lists||[]){
   if(!okId(l.id))continue;
   let p=lists.find(x=>x.id===l.id||x.name===l.name);if(!p){p={id:l.id,name:str(l.name)||'Sin nombre',songs:[],cover:okCover(l.cover)};lists.push(p)}
   p.songs=[...new Set([...p.songs,...(l.songs||[]).map(x=>map.get(x)).filter(Boolean)])];await save('lists',p);
  }
  for(const t of(data.themes?.mine||[]).map(cleanTheme).filter(Boolean))if(!myThemes.some(x=>x.name===t.name))myThemes.push(t);
  custom=custom||cleanTheme(data.themes?.active);applyTheme();await persist();
  if(!albumOrder.length&&Array.isArray(data.albumOrder)){albumOrder=data.albumOrder.map(str);store.set('albumOrder',JSON.stringify(albumOrder))}
  mergeStats(data.stats);toast(`Listo: ${added} canciones y videos nuevos.`);refresh();return true;
 }catch{toast('No pude leer el archivo de guardado.')}
}

/* ---------- Apple Music (biblioteca local) ---------- */
function plist(node){
 if(node.tagName==='dict'){const o={},c=node.children;for(let i=0;i+1<c.length;i+=2)o[c[i].textContent]=plist(c[i+1]);return o}
 if(node.tagName==='array')return[...node.children].map(plist);
 if(node.tagName==='integer'||node.tagName==='real')return+node.textContent;
 if(node.tagName==='true'||node.tagName==='false')return node.tagName==='true';
 return node.textContent;
}
async function importAppleXML(file){
 let lib;try{lib=plist(new DOMParser().parseFromString(await file.text(),'text/xml').querySelector('plist > dict'));if(!lib.Tracks)throw 0}catch{return toast('Ese archivo no es una biblioteca exportada de Apple Music.')}
 const norm=v=>String(v||'').normalize('NFC').toLowerCase(),found=new Map(),changed=[];let missing=0;
 for(const t of Object.values(lib.Tracks)){
  let name='';try{name=decodeURIComponent((t.Location||'').split('/').pop())}catch{}
  const s=songs.find(x=>x.file&&norm(x.file)===norm(name+'|'+t.Size))||songs.find(x=>x.file&&norm(x.file.split('|')[0])===norm(name)&&name)
   ||songs.find(x=>norm(x.title)===norm(t.Name)&&norm(x.artists[0])===norm(splitArtists(t.Artist||'')[0]));
  if(!s){missing++;continue}
  found.set(t['Track ID'],s.id);
  if(!s.edited){Object.assign(s,{title:t.Name||s.title,artists:t.Artist?splitArtists(t.Artist):s.artists,album:t.Album||s.album,albumArtist:t['Album Artist']||s.albumArtist,track:t['Track Number']||s.track,disc:t['Disc Number']||s.disc,date:String(t['Release Date']||'').slice(0,10)||String(t.Year||'')||s.date});changed.push(s)}
 }
 await putMany('songs',changed);
 let made=0;
 for(const pl of lib.Playlists||[]){
  if(pl.Master||pl['Distinguished Kind']!==undefined||pl.Folder)continue;
  const ids=(pl['Playlist Items']||[]).map(i=>found.get(i['Track ID'])).filter(Boolean);if(!ids.length)continue;
  let p=lists.find(x=>x.name===pl.Name);if(!p){p={id:uid(),name:pl.Name,songs:[],cover:null};lists.push(p)}
  p.songs=[...new Set([...ids,...p.songs])];await save('lists',p);made++;
 }
 refresh();
 toast(found.size?`Apple Music: ${found.size} canciones reconocidas y ${made} ${made===1?'playlist':'playlists'}.${missing?` Faltan ${missing} archivos por añadir.`:''}`:'Primero añade la carpeta de música y después el archivo XML.');
}

/* ---------- Cover Flow (álbumes estilo iPod) ---------- */
let albumView=store.get('albumView')||'flow',cfKey=null,cfList=[],cfI=0;
function renderFlow(){
 cfList=albums();cfI=Math.max(0,cfList.findIndex(a=>a.key===cfKey));
 const art=a=>coverHTML(a.cover,ic('song'));
 $('#flow').innerHTML=`<div class="stage" id="stage">${cfList.map((a,i)=>`<button class="cf" data-cf="${i}" aria-label="${esc(a.name)}, ${esc(a.artist)}">${art(a)}<span class="mirror" aria-hidden="true">${art(a)}</span></button>`).join('')}<div id="cfback" hidden></div></div>
 <div class="cfinfo" aria-live="polite"><b id="cfname" translate="no"></b><span id="cfartist" translate="no"></span></div>
 <div class="cfnav"><button data-act="cfstep" data-dir="-1" aria-label="Álbum anterior">‹</button><input type="range" id="cfbar" min="0" max="${cfList.length-1}" value="${cfI}" aria-label="Recorrer álbumes"><button data-act="cfstep" data-dir="1" aria-label="Álbum siguiente">›</button></div>
 ${albumSort==='manual'?'<div class="cfmove"><button data-act="cfmove" data-dir="-1">◀ Mover antes</button><button data-act="cfmove" data-dir="1">Mover después ▶</button></div>':''}`;
 layout();
}
function layout(){
 const items=document.querySelectorAll('.cf');if(!items.length)return;
 const w=items[0].offsetWidth;
 items.forEach((el,i)=>{const d=i-cfI,n=Math.abs(d),side=Math.sign(d);
  el.style.transform=d?`translateX(${side*(w*.78+(n-1)*w*.27)}px) rotateY(${-side*62}deg)`:`translateZ(${w*.45}px)`;
  el.style.zIndex=100-n;el.style.visibility=n>7?'hidden':'visible';el.style.filter=d?`brightness(${Math.max(.3,.8-n*.08)})`:'none';el.tabIndex=d?-1:0});
 const a=cfList[cfI];cfKey=a.key;
 $('#cfname').textContent=a.name;$('#cfartist').textContent=a.artist+(a.date?' · '+a.date.slice(0,4):'');$('#cfbar').value=cfI;
}
function cfGo(i){
 i=Math.max(0,Math.min(cfList.length-1,i));if(i===cfI)return;
 cfI=i;closeBack();layout();blip([1500],.015);
}
function closeBack(){const b=$('#cfback');if(b){b.hidden=true;$('#stage').classList.remove('open')}}
function openBack(){
 const a=cfList[cfI],b=$('#cfback');
 b.innerHTML=`<header><div translate="no"><b>${esc(a.name)}</b><span>${esc(a.artist)}</span></div><button data-act="cfclose" aria-label="Volver">✕</button></header>
 <ol translate="no">${a.songs.map((s,i)=>`<li><button data-act="cfplay" data-id="${s.id}" class="${s.id===current?'on':''}"><i>${s.track||i+1}</i><span>${esc(s.title)}</span><i>${s.duration?fmt(s.duration):''}</i></button></li>`).join('')}</ol>
 <button class="cfmore" data-album="${esc(a.key)}">Editar y ordenar</button>`;
 b.hidden=false;$('#stage').classList.add('open');blip([520,780]);
}
let swipe=null,wheel=0,swiped=false;
$('#main').addEventListener('pointerdown',e=>{if(e.target.closest('#stage')&&!e.target.closest('#cfback')){swipe={x:e.clientX,i:cfI};swiped=false}});
window.addEventListener('pointermove',e=>{if(!swipe)return;const dx=e.clientX-swipe.x;if(Math.abs(dx)>12){swiped=true;cfGo(swipe.i-Math.round(dx/55))}});
window.addEventListener('pointerup',()=>swipe=null);window.addEventListener('pointercancel',()=>swipe=null);
$('#main').addEventListener('click',e=>{const c=e.target.closest('.cf');if(!c)return;if(swiped){swiped=false;return}const i=+c.dataset.cf;i===cfI?openBack():cfGo(i)});
$('#main').addEventListener('wheel',e=>{if(!e.target.closest('#stage')||e.target.closest('#cfback'))return;e.preventDefault();wheel+=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;const n=Math.trunc(wheel/60);if(n){wheel=0;cfGo(cfI+Math.sign(n))}},{passive:false});
$('#main').addEventListener('input',e=>{if(e.target.id==='cfbar')cfGo(+e.target.value)});
document.addEventListener('keydown',e=>{
 if(view.type!=='albums'||albumView!=='flow'||dlg.open||!cfList.length||e.target.closest('input,textarea,select'))return;
 if(e.key==='ArrowLeft'){e.preventDefault();cfGo(cfI-1)}if(e.key==='ArrowRight'){e.preventDefault();cfGo(cfI+1)}if(e.key==='Escape')closeBack();
});
window.addEventListener('resize',()=>{if(view.type==='albums'&&albumView==='flow')layout()});
const flowActions={
 cfstep:d=>cfGo(cfI+ +d.dir),cfclose:closeBack,
 cfplay:d=>{play(d.id,cfList[cfI].songs.map(s=>s.id));document.querySelectorAll('#cfback ol button').forEach(b=>b.classList.toggle('on',b.dataset.id===d.id))},
 cfmove:d=>moveAlbum(cfList[cfI].key,+d.dir),
 cfview:()=>{albumView=albumView==='flow'?'grid':'flow';store.set('albumView',albumView);renderAlbums()}
};

/* ---------- artista: su música o Wikipedia ---------- */
const wikiURL=a=>'https://'+LANG+'.wikipedia.org/w/index.php?go=Ir&search='+encodeURIComponent(a);
const wikiLink=(a,label)=>`<a class="btn" href="${esc(wikiURL(a))}" target="_blank" rel="noopener" data-wiki>${label}</a>`;
function artistMenu(name){
 if(name==='Artista desconocido')return go({type:'artist',name});
 const l=songs.filter(s=>artistsOf(s).includes(name)),n=new Set(l.map(albumKey).filter(Boolean)).size;
 modal(`<h3>${esc(name)}</h3><p class="sub">${l.length} en tu biblioteca${n?` · ${n} ${n===1?'álbum':'álbumes'}`:''}</p><div class="acts"><button class="btn" value="no">Cancelar</button>${wikiLink(name,'Ver en Wikipedia')}<button class="btn primary" value="ok">Ver su música</button></div>`,()=>go({type:'artist',name}));
}
dlg.addEventListener('click',e=>{if(e.target.closest('[data-wiki]'))setTimeout(()=>dlg.close())});
/* en la página del artista, primero sus álbumes */
const artistAlbums=name=>{const l=albums().filter(a=>a.songs.some(s=>artistsOf(s).includes(name)));
 return l.length?`<h3 class="sec">Álbumes</h3><div class="grid small" style="margin-bottom:6px">${l.map(a=>`<button class="tile" data-album="${esc(a.key)}">${coverHTML(a.cover,ic('album'))}<div class="title" translate="no">${esc(a.name)}</div><div class="sub">${esc(a.date.slice(0,4))}</div></button>`).join('')}</div><h3 class="sec">Canciones y videos</h3>`:''};
$('#now').addEventListener('click',e=>{const a=e.target.closest('[data-artist]');if(a)artistMenu(a.dataset.artist)});
$('#main').addEventListener('click',e=>{if(e.target.id==='cfartist'&&cfList[cfI])artistMenu(cfList[cfI].artist)});
/* ---------- menú lateral: logo o deslizar el dedo ---------- */
const phone=matchMedia('(max-width:760px)');
function setMenu(open){open=open&&phone.matches;document.body.classList.toggle('menu',open);$('#menubtn').setAttribute('aria-expanded',open)}
$('#menubtn').onclick=()=>setMenu(true);
$('#scrim').onclick=()=>setMenu(false);
$('#side').addEventListener('click',e=>{if(e.target.closest('[data-view],[data-list],[data-act=newlist]'))setMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')setMenu(false)});
phone.addEventListener('change',()=>setMenu(false));
let touch=null;
document.addEventListener('touchstart',e=>{
 const open=document.body.classList.contains('menu'),t=e.touches[0];
 /* no estorbar al Cover Flow, los deslizadores, el video ni las ventanas */
 touch=!phone.matches||!$('#full').hidden||dlg.open||e.touches.length>1||(!open&&e.target.closest('#stage,input,select,textarea,video,#vbox'))?null:{x:t.clientX,y:t.clientY,open};
},{passive:true});
document.addEventListener('touchmove',e=>{
 if(!touch)return;const t=e.touches[0],dx=t.clientX-touch.x,dy=t.clientY-touch.y;
 if(Math.abs(dy)>30&&Math.abs(dy)>Math.abs(dx)){touch=null;return}
 if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5){if(dx>0!==touch.open)setMenu(dx>0);touch=null}
},{passive:true});
document.addEventListener('touchend',()=>touch=null);
/* ---------- pantalla completa ---------- */
const controls=$('footer .center'),volume=$('footer .vol');
function renderFull(){
 const s=songs.find(x=>x.id===current);if(!s)return closeFull();
 let c=s.cover||(s.album?albumSongs(albumKey(s)).find(x=>x.cover)?.cover:null);
 if(s.nd&&c)c=c.replace('size=300','size=1200');
 $('#fullbg').style.backgroundImage=c?`url("${c.replace(/["\\]/g,'')}")`:'none';
 $('#fullinfo').innerHTML=`${coverHTML(c)}<h2>${esc(s.title)}</h2>${heartBtn(s,'fullfav')}<p>${artistsOf(s).map(a=>`<button class="link" data-artist="${esc(a)}">${esc(a)}</button>`).join(', ')}</p>${s.album?`<p>${esc(s.album)}${s.date?' · '+esc(s.date.slice(0,4)):''}</p>`:''}`;
}
function openFull(){
 if(!current)return;
 closeFocus();
 $('#full').hidden=false;document.body.classList.add('full');$('#fullctrl').append(controls);renderFull();
 document.documentElement.requestFullscreen?.().catch(()=>{});
}
function closeFull(){
 if($('#full').hidden)return;
 $('#full').hidden=true;document.body.classList.remove('full');$('footer').insertBefore(controls,volume);
 if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
}
$('#now').addEventListener('click',e=>{if(!e.target.closest('[data-artist],[data-more],[data-fav],[data-queue]')){lyricsOn=false;openFull();renderLyrics()}});
$('#fullclose').onclick=()=>{lyricsOn=false;syncing=null;closeFull()};
$('#fullinfo').addEventListener('click',e=>{e.stopPropagation();const a=e.target.closest('[data-artist]');if(a)artistMenu(a.dataset.artist)});
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)closeFull()});
document.addEventListener('keydown',e=>{if(dlg.open||!$('#focus').hidden||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select'))return;
 if(e.key==='Escape')closeFull();else if(e.key.toLowerCase()==='f')$('#full').hidden?openFull():closeFull()});
/* ---------- resumen mensual ---------- */
let stats={},lastTick=Date.now(),unsaved=0,heard={id:null,sec:0,counted:false},statMonth=null;
const monthKey=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
const monthName=k=>new Date(+k.slice(0,4),+k.slice(5)-1,1).toLocaleDateString(LANG,{month:'long',year:'numeric'});
const saveStats=()=>{unsaved=0;if(db)tx('blobs','readwrite',s=>s.put(stats,'stats')).catch(()=>{})};
function tick(){
 const now=Date.now(),dt=Math.min((now-lastTick)/1000,70);lastTick=now;
 const s=playing&&songs.find(x=>x.id===current);if(!s)return;
 if(heard.id!==s.id)heard={id:s.id,sec:0,counted:false};
 const m=stats[monthKey()]||={sec:0,songs:{},days:{}},e=m.songs[s.id]||={sec:0,plays:0},day=new Date().getDate();
 Object.assign(e,{t:s.title,a:artistsOf(s)});e.sec+=dt;m.sec+=dt;m.days[day]=(m.days[day]||0)+dt;heard.sec+=dt;
 if(!heard.counted&&heard.sec>=Math.min(30,(s.duration||60)/2)){heard.counted=true;e.plays++}
 if((unsaved+=dt)>=10)saveStats();
}
setInterval(tick,1000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveStats()});
window.addEventListener('pagehide',saveStats);
function summary(k){
 const m=stats[k];if(!m)return null;
 const all=Object.entries(m.songs),artists={};
 for(const[,e]of all)for(const a of e.a)artists[a]=(artists[a]||0)+e.sec;
 const best=Object.entries(m.days).sort((a,b)=>b[1]-a[1])[0];
 return{min:Math.ceil(m.sec/60),count:all.length,days:Object.keys(m.days).length,best:best?{day:best[0],min:Math.ceil(best[1]/60)}:null,
  songs:all.sort((a,b)=>b[1].sec-a[1].sec).slice(0,5).map(([id,e])=>({id,...e})),artists:Object.entries(artists).sort((a,b)=>b[1]-a[1]).slice(0,5)};
}
const mins=s=>Math.max(1,Math.round(s/60))+' min';
function renderStats(){
 const keys=Object.keys(stats).sort().reverse(),k=keys.includes(statMonth)?statMonth:keys[0];statMonth=k;
 const r=k&&summary(k);
 $('#main').innerHTML=`<div class="head"><h2>Tu mes</h2>${r?`<select id="month" class="btn" aria-label="Mes">${keys.map(x=>`<option value="${x}" ${x===k?'selected':''}>${monthName(x)}</option>`).join('')}</select><button class="btn" data-more="card">Guardar imagen</button>`:''}</div>`+
 (r?`<div class="wrap">
  <div class="big c1"><span>En ${monthName(k)} escuchaste</span><b>${r.min}</b><span>${r.min===1?'minuto':'minutos'} de música</span></div>
  <div class="big c2"><span>Canciones distintas</span><b>${r.count}</b><span>en ${r.days} ${r.days===1?'día':'días'}${r.best?` · tu mejor día fue el ${r.best.day}, con ${r.best.min} min`:''}</span></div>
  <div class="big c3"><span>Tus canciones</span><ol>${r.songs.map(s=>`<li><strong translate="no">${esc(s.t)}</strong><small><span translate="no">${esc(s.a.join(', '))}</span> · ${mins(s.sec)} · ${s.plays} ${s.plays===1?'vez':'veces'}</small></li>`).join('')}</ol></div>
  <div class="big c4"><span>Tus artistas</span><ol>${r.artists.map(([a,s])=>`<li><strong translate="no">${esc(a)}</strong><small>${mins(s)}</small></li>`).join('')}</ol></div></div>`
 :'<div class="empty"><b>Todavía no hay datos</b>Escucha música y aquí verás cuánto, qué canciones y qué artistas.</div>');
}
function shareCard(){
 const r=summary(statMonth);if(!r)return;
 const c=document.createElement('canvas');c.width=1080;c.height=1920;const g=c.getContext('2d');
 const bg=g.createLinearGradient(0,0,1080,1920);bg.addColorStop(0,'#2a86c8');bg.addColorStop(1,'#0a2a55');g.fillStyle=bg;g.fillRect(0,0,1080,1920);g.fillStyle='#fff';
 const line=(t,y,size,bold)=>{t=tr(String(t));g.font=`${bold?'bold ':''}${size}px system-ui,sans-serif`;t=String(t);while(t.length>1&&g.measureText(t).width>920)t=t.slice(0,-2)+'…';g.fillText(t,80,y)};
 line('NexPlay',150,60,true);line(monthName(statMonth),230,44);line(r.min,520,220,true);line('minutos de música',600,48);
 line('Tus canciones',760,52,true);r.songs.forEach((s,i)=>line(`${i+1}. ${s.t}`,850+i*80,44));
 line('Tus artistas',1340,52,true);r.artists.forEach(([a],i)=>line(`${i+1}. ${a}`,1430+i*80,44));
 const a=document.createElement('a');a.href=c.toDataURL('image/png');a.download=`NexPlay ${statMonth}.png`;a.click();
}
function announceMonth(){
 const d=new Date();d.setDate(0);const k=monthKey(d);
 if(!stats[k]||store.get('seenMonth')===k)return;store.set('seenMonth',k);
 modal(`<h3>Tu resumen de ${monthName(k)} está listo</h3><p>Mira cuánto escuchaste y qué fue lo que más sonó.</p>${acts('Verlo')}`,()=>{statMonth=k;go({type:'stats'})});
}
function mergeStats(other){
 for(const[k,m]of Object.entries(other||{})){
  if(!/^\d{4}-\d\d$/.test(k)||!m?.songs)continue;const t=stats[k]||={sec:0,songs:{},days:{}};
  for(const[id,e]of Object.entries(m.songs))if(okId(id)&&(!t.songs[id]||t.songs[id].sec<+e.sec))t.songs[id]={t:str(e.t),a:(Array.isArray(e.a)?e.a:[]).map(str),sec:+e.sec||0,plays:+e.plays||0};
  for(const[d,v]of Object.entries(m.days||{}))if(/^\d\d?$/.test(d))t.days[d]=Math.max(t.days[d]||0,+v||0);
  t.sec=Object.values(t.songs).reduce((n,e)=>n+e.sec,0);
 }
 saveStats();
}

/* ---------- tu música en la nube (cuenta de Google) ---------- */
const CLOUD_NAME='NexPlay biblioteca.nexplay';
const cloudFind=async()=>(await gquery(`name='${CLOUD_NAME}' and trashed=false`))[0];
async function cloudSave(){
 try{
  await driveToken();const old=await cloudFind(),blob=await libraryBlob();toast('Subiendo a tu nube… no cierres la página.');
  const r=await fetch('https://www.googleapis.com/upload/drive/v3/files'+(old?'/'+old.id:'')+'?uploadType=resumable',{method:old?'PATCH':'POST',headers:{Authorization:'Bearer '+await driveToken(),'Content-Type':'application/json'},body:JSON.stringify(old?{}:{name:CLOUD_NAME})});
  const to=r.headers.get('Location');if(!r.ok||!to)throw new Error('Google Drive no aceptó la subida');
  if(!(await fetch(to,{method:'PUT',body:blob})).ok)throw new Error('La subida se interrumpió. Revisa tu espacio e inténtalo otra vez.');
  store.set('cloudDate',new Date().toLocaleString('es'));toast('Tu música quedó guardada en la nube.');if(view.type==='connect')renderConnect();
 }catch(e){toast(e.message)}
}
async function cloudLoad(){
 try{
  await driveToken();const f=await cloudFind();if(!f)return toast('No hay ninguna biblioteca guardada en esta cuenta.');
  toast('Descargando tu biblioteca…');await importLibrary(await(await gfetch(`files/${f.id}?alt=media`)).blob());
 }catch(e){toast(e.message)}
}

/* ---------- letras ---------- */
let lyricsOn=false,syncing=null,lyricLine=-1;
const playTime=()=>isYT()?ytPlayer?.getCurrentTime?.()||0:audio.currentTime;
const seekTo=t=>isYT()?ytPlayer?.seekTo?.(t,true):(audio.currentTime=t);
function parseLRC(text){
 const out=[];
 for(const line of String(text||'').split('\n')){
  const m=line.match(/^\s*\[(\d+):(\d\d(?:\.\d+)?)\]\s*(.*)$/);
  if(m)out.push({t:+m[1]*60+ +m[2],x:m[3]});else if(!/^\s*\[[a-z]+:.*\]\s*$/i.test(line))out.push({t:null,x:line.trim()});
 }
 return out;
}
const stamp=t=>`[${String(Math.floor(t/60)).padStart(2,'0')}:${(t%60).toFixed(2).padStart(5,'0')}]`;
function renderLyrics(){
 const box=$('#lyrics'),s=songs.find(x=>x.id===current);box.hidden=!lyricsOn;$('#full').classList.toggle('lyr',lyricsOn);
 if(!lyricsOn||!s)return;lyricLine=-1;
 if(syncing&&syncing.id!==s.id)syncing=null;
 if(syncing){
  box.innerHTML=`<div class="lines" translate="no">${syncing.lines.map((l,i)=>`<p class="${i===syncing.i?'on':''}">${esc(l)}</p>`).join('')}</div><div class="lybtns"><button class="btn primary" data-more="mark">Marcar línea</button><button class="btn" data-more="restart">Desde el inicio</button><button class="btn" data-more="syncsave">Guardar</button><button class="btn" data-more="synccancel">Cancelar</button></div>`;
  box.querySelector('p.on')?.scrollIntoView({block:'center'});return;
 }
 const lines=parseLRC(s.lyrics);
 box.innerHTML=`<div class="lines" ${s.lyrics?'translate="no"':''}>${s.lyrics?lines.map(l=>l.t===null?`<p class="plain">${esc(l.x)||'&nbsp;'}</p>`:`<p data-t="${l.t}">${esc(l.x)||'♪'}</p>`).join(''):'<p class="plain">Esta canción todavía no tiene letra.</p>'}</div>
 <div class="lybtns"><button class="btn" data-more="find">Buscar en internet</button><button class="btn" data-more="write">${s.lyrics?'Editar':'Escribirla'}</button>${s.lyrics?'<button class="btn" data-more="sync">Marcar tiempos</button>':''}</div>`;
}
async function findLyrics(){
 const s=songs.find(x=>x.id===current);if(!s)return;toast('Buscando la letra…');
 const title=s.title.replace(/\s*[\(\[].*?(official|oficial|video|audio|lyric|letra|remaster).*?[\)\]]/gi,'');
 try{
  const get=async p=>await(await fetch('https://lrclib.net/api/search?'+new URLSearchParams(p))).json();
  let r=await get(s.artists[0]?{track_name:title,artist_name:s.artists[0]}:{q:title});
  if(!r.length)r=await get({q:(s.artists[0]||'')+' '+title});
  const gap=x=>(x.syncedLyrics?0:1000)+(s.duration?Math.abs(x.duration-s.duration):0);
  const best=r.filter(x=>x.syncedLyrics||x.plainLyrics).sort((a,b)=>gap(a)-gap(b))[0];
  if(!best)return toast('No encontré esta letra. Puedes escribirla tú.');
  s.lyrics=best.syncedLyrics||best.plainLyrics;await save('songs',s);$('#toast').hidden=true;renderLyrics();
 }catch{toast('No pude conectar con el buscador de letras.')}
}
function writeLyrics(){
 const s=songs.find(x=>x.id===current);if(!s)return;
 modal(`<h3>Letra de «${esc(s.title)}»</h3><label for="ly">Una línea por verso</label><textarea id="ly" rows="12">${esc(s.lyrics||'')}</textarea>${acts()}`,async()=>{s.lyrics=$('#ly').value.trim();await save('songs',s);renderLyrics()});
}
function openLyrics(){if(!current)return toast('Primero pon una canción.');lyricsOn=true;openFull();renderLyrics()}
const lyricActions={
 lyrics:()=>{lyricsOn=!lyricsOn;syncing=null;renderLyrics()},find:findLyrics,write:writeLyrics,
 sync:()=>{const s=songs.find(x=>x.id===current),lines=parseLRC(s.lyrics).map(l=>l.x).filter(Boolean);syncing={id:s.id,lines,times:[],i:0};seekTo(0);if(!playing)toggle();renderLyrics()},
 mark:()=>{if(syncing.i<syncing.lines.length){syncing.times[syncing.i++]=playTime();renderLyrics()}},
 restart:()=>{syncing.i=0;syncing.times=[];seekTo(0);renderLyrics()},
 synccancel:()=>{syncing=null;renderLyrics()},
 syncsave:async()=>{if(!syncing.i)return toast('Marca al menos una línea.');const s=songs.find(x=>x.id===syncing.id);s.lyrics=syncing.lines.map((l,i)=>i<syncing.times.length?stamp(syncing.times[i])+l:l).join('\n');syncing=null;await save('songs',s);renderLyrics();toast('Tiempos guardados.')}
};
setInterval(()=>{
 if(!lyricsOn||syncing||$('#full').hidden)return;
 const ps=[...document.querySelectorAll('#lyrics p[data-t]')],t=playTime()+.2;
 let i=-1;ps.forEach((p,k)=>{if(+p.dataset.t<=t)i=k});
 if(i===lyricLine)return;lyricLine=i;ps.forEach((p,k)=>p.classList.toggle('on',k===i));ps[i]?.scrollIntoView({block:'center',behavior:'smooth'});
},250);

/* ---------- Nex, el asistente ---------- */
const plain=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[¿?¡!.,"«»]/g,' ').replace(/\s+/g,' ').trim();
function distance(a,b){let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const c=[i];for(let j=1;j<=b.length;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));p=c}return p[b.length]}
function score(query,name){
 const n=plain(name);if(!n||!query)return 0;if(n===query)return 100;
 if(query.length>2&&n.includes(query))return 80;if(n.length>2&&(' '+query+' ').includes(' '+n+' '))return 75;
 if(query.length>3&&distance(query,n)<=Math.floor(n.length/5)+1)return 60;return 0;
}
const shuffled=l=>{const a=[...l];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function start(list,text){if(!list.length)return'No encontré nada para eso en tu biblioteca.';const ids=list.map(s=>s.id);play(ids[0],ids);return text}
function nexPlay(q){
 const music=songs.filter(s=>!s.video);
 if(!songs.length)return'Tu biblioteca está vacía. Añade música y vuelve a pedirme.';
 if(!q||/^(musica|algo|lo que sea|cualquier cosa|una cancion|mis canciones|todo)$/.test(q))return start(shuffled(music),'Va una mezcla de tu biblioteca.');
 if(/favorit/.test(q)&&favSongs().length)return start(favSongs(),'Tus favoritas.');
 if(/(mas escuchad|favorit|lo que mas)/.test(q)){const sec={};for(const m of Object.values(stats))for(const[id,e]of Object.entries(m.songs))sec[id]=(sec[id]||0)+e.sec;return start(songs.filter(s=>sec[s.id]).sort((a,b)=>sec[b.id]-sec[a.id]).slice(0,30),'Lo que más has escuchado.')}
 if(/(algo nuevo|lo nuevo|lo ultimo|recien)/.test(q))return start([...music].sort((a,b)=>b.added-a.added).slice(0,30),'Lo último que añadiste.');
 const year=q.match(/\b(19|20)\d\d\b/)?.[0];
 if(year&&/(del|de|ano)/.test(q))return start(shuffled(music.filter(s=>s.date?.startsWith(year))),`Música de ${year}.`);
 const kind=q.match(/\b(playlist|lista|album|disco|artista|cancion)\b/)?.[1];
 const name=q.replace(/^(la |el |mi |una |un )?(playlist|lista|album|disco|artista|cancion)( de | )?/,'').replace(/^(algo|musica|canciones|temas) (de |del )/,'');
 const found=[];
 const add=(type,n,value,label)=>{const v=score(name,n)||score(q,n);if(v&&(!kind||kind===type||(kind==='lista'&&type==='playlist')||(kind==='disco'&&type==='album')))found.push({v,value,label})};
 lists.forEach(p=>add('playlist',p.name,()=>p.songs.map(id=>songs.find(s=>s.id===id)).filter(Boolean),`Tu playlist «${p.name}».`));
 allArtists().forEach(a=>add('artista',a,()=>shuffled(songs.filter(s=>artistsOf(s).includes(a))),`Música de ${a}.`));
 albums().forEach(a=>add('album',a.name,()=>a.songs,`El álbum «${a.name}».`));
 songs.forEach(s=>add('cancion',s.title,()=>[s,...shuffled(music.filter(x=>x.id!==s.id))],`Suena «${s.title}».`));
 const best=found.sort((a,b)=>b.v-a.v)[0];
 return best?start(best.value(),best.label):`No encontré «${name}» en tu biblioteca.`;
}
const NEX_HELP='Puedes decirme: «pon música triste», «estoy feliz», «algo para estudiar», «pon algo de [artista]», «pon el álbum…», «pon la playlist…», «lo más escuchado», «algo nuevo», «pausa», «siguiente», «sube el volumen», «modo oscuro», «muestra la letra» o «cuánto he escuchado».';
function nex(text){
 let q=plain(text).replace(/^(oye |hey |hola |hi )?nex\b ?/,'').replace(/ ?(por favor|please)/,'');
 if(atRisk(q)||/(suicid|kill(ing)? myself|end my life|want to die|hurt(ing)? myself|self.?harm|cut(ting)? myself|don.?t want to (live|be alive))/.test(q))return RISK_REPLY;
 if(/modo (de )?concentracion|focus mode/.test(q)){openFocus();return'Modo concentración activado.'}
 if(/ecualizador|equali[sz]er/.test(q)){go({type:'eq'});return'Aquí está el ecualizador.'}
 if(/configuracion|ajustes|settings/.test(q)){go({type:'settings'});return'Aquí está la configuración.'}
 q=fromEnglish(q);
 if(atRisk(q))return RISK_REPLY;
 const mood=moodIn(q);
 if(mood){const sad=/(estoy|me siento|ando)/.test(q)&&(mood==='triste'||mood==='enojo');const r=playMood(mood);return sad?`Siento que hoy sea así. ${r} Si prefieres algo que te anime, dime «anímame».`:r}
 const vol=d=>{const v=$('#vol');v.value=Math.max(0,Math.min(100,+v.value+d));v.dispatchEvent(new Event('input'));return`Volumen al ${v.value}%.`};
 if(!q||/^(hola|ayuda|que (puedes|sabes) hacer)/.test(q))return'Soy Nex. '+NEX_HELP;
 if(/^(pausa|pausar|para|detente|deten|silencio)\b/.test(q)){if(playing)toggle();return'En pausa.'}
 if(/^(sigue|continua|reanuda|play|dale)\b/.test(q)){if(!playing)toggle();return'Seguimos.'}
 if(/(siguiente|salta|otra cancion|cambiala)/.test(q)){next();return'Va la siguiente.'}
 if(/(anterior|regresa|la de antes)/.test(q)){prev();return'Regreso.'}
 if(/(sube|mas) .*volumen|sube(le)?$|mas fuerte/.test(q))return vol(15);
 if(/(baja|menos) .*volumen|baja(le)?$|mas bajo/.test(q))return vol(-15);
 if(/(aleatorio|mezcla|shuffle)/.test(q)){const off=/(quita|desactiva|sin )/.test(q);if(shuffle===off)$('#shuffle').click();if(!off&&!playing)nexPlay('');return off?'Aleatorio desactivado.':'Aleatorio activado.'}
 if(/modo (oscuro|claro)/.test(q)){const want=q.includes('oscuro')?'dark':'light';if(document.documentElement.dataset.theme!==want)$('#theme').click();return'Listo.'}
 if(/cuanto .*(escuch|oi)|mi resumen|wrapped|tu mes/.test(q)){const r=summary(monthKey());go({type:'stats'});return r?`Este mes llevas ${r.min} minutos.`:'Este mes todavía no hay datos.'}
 if(/\bletra\b/.test(q)){if(!current)return'Primero pon una canción.';openLyrics();return'Aquí está la letra.'}
 if(/que (suena|cancion es)|quien canta/.test(q)){const s=songs.find(x=>x.id===current);return s?`«${s.title}», de ${artistsOf(s).join(', ')}.`:'No está sonando nada.'}
 return nexPlay(q.replace(/^(pon(me)?|reproduce|toca|quiero (escuchar|oir)|escuchar|busca)( |$)/,''));
}
function say(who,text){const log=$('#nexlog'),p=document.createElement('p');p.className=who;p.translate=false;p.textContent=who==='nex'?tr(text):text;log.append(p);log.scrollTop=log.scrollHeight}
function ask(text){if(!text.trim())return;say('me',text);say('nex',nex(text))}
function openNex(){$('#nex').hidden=false;if(!$('#nexlog').children.length)say('nex','Hola, soy Nex. ¿Qué quieres escuchar?');$('#nexin').focus()}
$('#nexform').onsubmit=e=>{e.preventDefault();ask($('#nexin').value);$('#nexin').value=''};
$('#nexclose').onclick=()=>$('#nex').hidden=true;
const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
if(Speech)$('#nexmic').onclick=()=>{
 const r=new Speech();r.lang=EN?'en-US':'es-ES';if(playing)audio.volume=.1;
 r.onresult=e=>ask(e.results[0][0].transcript);r.onerror=()=>say('nex','No pude oírte. Revisa el permiso del micrófono o escríbeme.');
 r.onend=()=>{audio.volume=$('#vol').value/100;$('#nexmic').classList.remove('on')};
 try{r.start();$('#nexmic').classList.add('on')}catch{}
};else $('#nexmic').hidden=true;

document.addEventListener('click',e=>{
 if(e.target.closest('[data-nex]')){setMenu(false);return openNex()}
 const k=e.target.closest('[data-more]')?.dataset.more;if(!k)return;
 if(k==='card')return shareCard();
 if(k==='cloudsave'||k==='cloudload'){sources.drive.client=$('#gd-client').value.trim();persistSources();return k==='cloudsave'?cloudSave():cloudLoad()}
 if(k==='openlyrics')return openLyrics();
 lyricActions[k]?.();
});
$('#lyrics').addEventListener('click',e=>{const p=e.target.closest('p[data-t]');if(p)seekTo(+p.dataset.t)});
$('#main').addEventListener('change',e=>{if(e.target.id==='month'){statMonth=e.target.value;renderStats()}});

/* ---------- estado de ánimo ---------- */
/* say: cómo se pide · hint: pistas en género, título o álbum */
const MOODS={
 triste:{label:'Triste',color:'#3f5f9e',say:'triste tristes tristeza llorar melancolico melancolica nostalgico nostalgica deprimente',hint:/\b(sad|triste|lagrimas?|llor\w+|cry\w*|tears?|blues|adios|goodbye|soledad|lonely|melancol\w+)\b/},
 alegre:{label:'Alegre',color:'#d99a12',say:'alegre alegres feliz felices contento contenta animame animarme animar alegrame',hint:/\b(happy|feliz|alegr\w+|sunshine|sonrisa|pop|reggae|ska)\b/},
 tranquila:{label:'Tranquila',color:'#2f8c7a',say:'tranquila tranquilo tranqui relajada relajante relajado relajarme calma suave dormir chill',hint:/\b(chill\w*|ambient|lo ?fi|acoustic|acustic\w+|classical|clasica|piano|calm\w*|sleep|dream\w*|jazz|bossa)\b/},
 energia:{label:'Con energía',color:'#c9452f',say:'energia energica energico entrenar ejercicio gym gimnasio correr motivacion motivarme',hint:/\b(rock|metal|punk|workout|power|energy|energia|drum and bass|hardstyle|phonk)\b/},
 fiesta:{label:'Fiesta',color:'#a33fa8',say:'fiesta bailar bailable perrear rumba',hint:/\b(party|fiesta|dance|baila\w*|reggaeton|salsa|cumbia|merengue|edm|house|techno|disco)\b/},
 romantica:{label:'Romántica',color:'#c43f72',say:'romantica romantico romanticas amor enamorado enamorada',hint:/\b(love|amor|corazon|heart|bolero|balada|romanc\w+|beso|kiss)\b/},
 concentrar:{label:'Concentración',color:'#4a5568',say:'concentrarme concentrar concentracion estudiar estudio trabajar leer',hint:/\b(instrumental|study|focus|soundtrack|ost|classical|clasica|lo ?fi|ambient)\b/},
 enojo:{label:'Para desahogarse',color:'#7a2e2e',say:'enojado enojada enojo molesto molesta rabia furia desahogarme',hint:/\b(metal|hardcore|rage|rabia|odio|hate|punk)\b/}
};
function moodsOf(s){
 if(Array.isArray(s.moods))return s.moods;
 const t=plain(`${s.genre||''} ${s.title} ${s.album||''}`);
 return Object.keys(MOODS).filter(k=>MOODS[k].hint.test(t));
}
const moodSongs=k=>songs.filter(s=>moodsOf(s).includes(k));
function renderMoods(){
 $('#main').innerHTML=`<div class="head"><h2>¿Cómo te sientes?</h2></div><div class="grid">${Object.entries(MOODS).map(([k,m])=>`<button class="mood" data-mood="${k}" style="background:${m.color}"><b>${m.label}</b><span>${count(moodSongs(k).length)}</span></button>`).join('')}</div>
 <p class="sub" style="white-space:normal;margin-top:16px">NexPlay adivina el ánimo por el género y el título, y puede fallar. Para corregirlo, pulsa «⋯» en una canción, o marca varias y pulsa «Ánimo».</p>`;
}
const moodChecks=on=>`<div class="chips">${Object.entries(MOODS).map(([k,m])=>`<label><input type="checkbox" class="mk" value="${k}" ${on.includes(k)?'checked':''}> ${m.label}</label>`).join('')}</div>`;
const checkedMoods=()=>[...dlg.querySelectorAll('.mk:checked')].map(c=>c.value);
function selMood(){
 modal(`<h3>Estado de ánimo</h3>${moodChecks([])}${acts('Guardar')}`,async()=>{const m=checkedMoods(),l=songs.filter(s=>selected.has(s.id));l.forEach(s=>s.moods=[...m]);await putMany('songs',l);selected.clear();refresh()});
}
function playMood(k){
 const l=shuffled(moodSongs(k));
 if(!l.length)return`Todavía no tengo canciones de «${MOODS[k].label}». Márcalas con «⋯» o seleccionando varias, y te las pongo.`;
 const ids=l.map(s=>s.id);play(ids[0],ids);return`Va música para «${MOODS[k].label}».`;
}
/* reconoce «pon algo de música triste», «estoy feliz», «para estudiar»… */
function moodIn(q){
 const rest=q.split(' ').filter(w=>!/^(pon|ponme|reproduce|toca|quiero|escuchar|oir|algo|musica|cancion|canciones|una|un|poco|de|para|mas|muy|estoy|me|siento|ando|la|que|sea|mi|hoy)$/.test(w)).join(' ');
 return Object.keys(MOODS).find(k=>MOODS[k].say.split(' ').includes(rest));
}
/* si alguien escribe que está en peligro, Nex no responde con una canción */
const atRisk=q=>/(suicid|quitarme la vida|matarme|quiero morir|me quiero morir|no quiero (vivir|seguir viviendo)|hacerme dano|cortarme|autolesion)/.test(q);
const RISK_REPLY='Siento mucho que estés pasando por esto. No tienes que llevarlo solo ni sola. Si estás en peligro ahora, llama a tu número de emergencias (911 en Costa Rica). Por favor, habla hoy con alguien de confianza y dile cómo te sientes. No te quedes a solas con esto.';

/* brillo «líquido» del tema Glass */
let lightFrame=0;
document.addEventListener('pointermove',e=>{if(lightFrame||!document.body.classList.contains('glass'))return;lightFrame=requestAnimationFrame(()=>{lightFrame=0;document.body.style.setProperty('--lx',e.clientX/innerWidth*100+'%');document.body.style.setProperty('--ly',e.clientY/innerHeight*100+'%')})});
/* ---------- mascotas ---------- */
const eyes=(x1,x2,y,r=4.2)=>[x1,x2].map(x=>`<g class="eye"><circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle class="pup" cx="${x}" cy="${y}" r="${r*.58}" fill="#1d1b22"/></g><path class="lid" d="M${x-r} ${y}q${r} ${r} ${r*2} 0" fill="none" stroke="#1d1b22" stroke-width="2" stroke-linecap="round"/>`).join('');
const PHONES='<g class="phones"><path d="M10 34C10 2 54 2 54 34" fill="none" stroke="var(--accent)" stroke-width="4"/><rect x="5" y="28" width="10" height="16" rx="5" fill="var(--accent)"/><rect x="49" y="28" width="10" height="16" rx="5" fill="var(--accent)"/></g>';
const PETS=[
 {name:'Pixel',body:'<path class="tail" d="M50 54q14 0 9-16" fill="none" stroke="#8d86a8" stroke-width="5" stroke-linecap="round"/><ellipse cx="32" cy="46" rx="21" ry="16" fill="#8d86a8"/><path d="M14 22L14 4l15 12zM50 22V4L35 16z" fill="#8d86a8"/><circle cx="32" cy="30" r="19" fill="#a29bbd"/>'+eyes(24,40,28)+'<path d="M29 36l3 3 3-3z" fill="#ef7fa0"/><path d="M26 41q3 3 6 0q3 3 6 0" fill="none" stroke="#1d1b22" stroke-width="1.6" stroke-linecap="round"/>'},
 {name:'Bongo',body:'<path class="tail" d="M50 52q12-2 11-12" fill="none" stroke="#c98d52" stroke-width="5" stroke-linecap="round"/><ellipse cx="32" cy="46" rx="21" ry="16" fill="#c98d52"/><circle cx="32" cy="30" r="19" fill="#e0a86a"/><ellipse cx="12" cy="28" rx="7" ry="14" fill="#8a5a32" transform="rotate(16 12 28)"/><ellipse cx="52" cy="28" rx="7" ry="14" fill="#8a5a32" transform="rotate(-16 52 28)"/>'+eyes(25,39,27)+'<ellipse cx="32" cy="38" rx="10" ry="8" fill="#f6dfc0"/><ellipse cx="32" cy="34" rx="4" ry="3" fill="#1d1b22"/><path d="M28 41q4 3 8 0" fill="none" stroke="#1d1b22" stroke-width="1.6" stroke-linecap="round"/>'},
 {name:'Lima',body:'<ellipse cx="32" cy="44" rx="23" ry="18" fill="#6fbf73"/><circle cx="21" cy="21" r="11" fill="#6fbf73"/><circle cx="43" cy="21" r="11" fill="#6fbf73"/><ellipse cx="32" cy="50" rx="13" ry="10" fill="#cdeeb4"/>'+eyes(21,43,21,6)+'<path d="M20 36q12 9 24 0" fill="none" stroke="#1d1b22" stroke-width="2" stroke-linecap="round"/>'}
];
let petsOn=store.get('pets')!=='off';
function renderPets(){
 $('#pets').innerHTML=PETS.map((p,i)=>`<button class="pet" data-pet="${i}" aria-label="${p.name}" title="${p.name}"><svg viewBox="0 0 64 64" overflow="visible">${p.body}${PHONES}</svg><span class="zz">z z</span></button>`).join('')+'<span id="bubble" translate="no" hidden></span>';
 $('#pets').hidden=!petsOn;document.body.classList.toggle('haspets',petsOn);
}
let bubbleTimer=0;
function petSays(i,text){const b=$('#bubble');if(!b||!petsOn)return;b.textContent=`${PETS[i].name}: ${text}`;b.hidden=false;clearTimeout(bubbleTimer);bubbleTimer=setTimeout(()=>b.hidden=true,4000)}
function petLine(){
 const s=songs.find(x=>x.id===current);
 if(!s)return EN?'What are we listening to today?':'¿Qué escuchamos hoy?';
 if(!playing)return EN?'Zzz… press play.':'Zzz… dale a reproducir.';
 const m=moodsOf(s)[0];
 const lines=EN?{triste:'This one is a bit sad. I’m right here.',alegre:'This one makes me happy!',tranquila:'So relaxing…',energia:'Let’s go!',fiesta:'Party time!',romantica:'Aww.',concentrar:'Shh, focusing.',enojo:'Let it all out!'}
  :{triste:'Esta es un poco triste. Aquí estoy.',alegre:'¡Esta me pone feliz!',tranquila:'Qué relajante…',energia:'¡Con todo!',fiesta:'¡Fiesta!',romantica:'Ay, qué bonita.',concentrar:'Shh, concentrados.',enojo:'¡Sácalo todo!'};
 return lines[m]||(EN?`I like “${s.title}”.`:`Me gusta «${s.title}».`);
}
let petSong=null;
setInterval(()=>{
 if(!petsOn)return;const s=songs.find(x=>x.id===current);$('#pets').dataset.mood=s?moodsOf(s)[0]||'':'';
 if(playing&&s&&petSong!==s.id){petSong=s.id;petSays(Math.floor(Math.random()*PETS.length),petLine())}
},800);
$('#pets').addEventListener('click',e=>{const b=e.target.closest('.pet');if(!b)return;petSays(+b.dataset.pet,petLine());b.classList.remove('jump');void b.offsetWidth;b.classList.add('jump')});
/* los ojos siguen al puntero */
let eyeFrame=0;
document.addEventListener('pointermove',e=>{if(!petsOn||eyeFrame)return;eyeFrame=requestAnimationFrame(()=>{eyeFrame=0;
 document.querySelectorAll('.pet').forEach(p=>{const r=p.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,d=Math.hypot(dx,dy)||1;p.style.setProperty('--ex',dx/d*1.6+'px');p.style.setProperty('--ey',dy/d*1.6+'px')})})});

/* ---------- idioma: español / inglés ---------- */
const LANG=store.get('lang')==='en'?'en':'es',EN=LANG==='en';
const WORDS={
'Lleva tus canciones, videos, playlists y temas a otro dispositivo. Al guardar puedes incluir tu cuenta y contraseñas. Las canciones de Navidrome se sincronizan desde tu servidor.':'Take your songs, videos, playlists and themes to another device. When saving you can include your account and passwords. Navidrome songs sync from your server.',
"Actualizaciones": "Updates", "Cerrar": "Close", "Buscar ahora": "Check now", "Recibir actualizaciones beta": "Get beta updates", "Las betas traen novedades antes, pero pueden tener fallos.": "Betas bring new things earlier, but they may have bugs.",
"Actualización disponible": "Update available", "Hay una versión nueva": "There is a new version", "Actualizar es opcional. Pero si te quedas en esta versión, perderás muchas funciones y correcciones nuevas.": "Updating is optional. But if you stay on this version, you will miss out on many new features and fixes.", "Antes de actualizar, guarda una copia de tu música.": "Before updating, save a copy of your music.", "Guardar copia": "Save a copy", "Ahora no": "Not now", "Ir a descargar": "Go to download", "No pude consultar GitHub. Inténtalo más tarde.": "I could not reach GitHub. Try again later.", "Tienes la versión": "You have version", ". La nueva es": ". The new one is",
"Instalar app": "Install app", "Instalar NexPlay": "Install NexPlay", "Cerrar sesión": "Log out", "Entendido": "Got it", "NexPlay instalado.": "NexPlay installed.", "Para instalarla, abre NexPlay desde una dirección web (https), no con doble clic.": "To install it, open NexPlay from a web address (https), not by double-clicking.", "Abre esta página en Safari.": "Open this page in Safari.", "Toca el botón Compartir.": "Tap the Share button.", "Elige «Añadir a pantalla de inicio» y toca «Añadir».": "Choose “Add to Home Screen” and tap “Add”.", "En Chrome, toca el menú ⋮.": "In Chrome, tap the ⋮ menu.", "Elige «Instalar app» o «Añadir a pantalla de inicio».": "Choose “Install app” or “Add to Home screen”.", "Confirma.": "Confirm.", "En la barra de menús, abre «Archivo».": "In the menu bar, open “File”.", "Elige «Añadir al Dock».": "Choose “Add to Dock”.", "Confirma con «Añadir».": "Confirm with “Add”.", "En Chrome o Edge, pulsa el icono de instalar de la barra de direcciones.": "In Chrome or Edge, click the install icon in the address bar.", "Si no aparece, búscalo en el menú ⋮.": "If it is not there, look in the ⋮ menu.", "▶ Ver bienvenida": "▶ Watch welcome", "Saltar": "Skip", "Crea tu cuenta": "Create your account", "Se guarda solo en este dispositivo.": "It is stored only on this device.", "Tu nombre": "Your name", "Contraseña (mínimo 4 caracteres)": "Password (at least 4 characters)", "Repite la contraseña": "Repeat the password", "Crear cuenta": "Create account", "Escribe tu nombre.": "Type your name.", "Las contraseñas no coinciden.": "The passwords do not match.", "Añade tu música": "Add your music", "Elige al menos 3 canciones para empezar.": "Choose at least 3 songs to start.", "＋ Elegir canciones": "＋ Choose songs", "Entrar a NexPlay": "Enter NexPlay", "0 de 3 canciones": "0 of 3 songs", "1 de 3 canciones": "1 of 3 songs", "2 de 3 canciones": "2 of 3 songs", "3 de 3 canciones": "3 of 3 songs", "Hola de nuevo": "Welcome back", "Contraseña": "Password", "Entrar": "Enter", "Olvidé mi contraseña": "I forgot my password", "Contraseña incorrecta.": "Wrong password.", "Toca otra vez para BORRAR la cuenta y toda la música guardada aquí": "Tap again to DELETE the account and all music saved here",
'Canciones':'Songs','Álbumes':'Albums','Videos':'Videos','Playlists':'Playlists','Artistas':'Artists','Ánimo':'Mood','Tu mes':'Your month','Temas':'Themes','Conectar y guardar':'Connect and save','Conectar':'Connect',
'Tus playlists':'Your playlists','＋ Nueva':'＋ New','Modo claro':'Light mode','Modo oscuro':'Dark mode','Sonidos sí':'Sounds on','Sonidos no':'Sounds off','Mascotas sí':'Pets on','Mascotas no':'Pets off',
'Buscar canción o artista':'Search song or artist','＋ Mi música':'＋ My music','＋ Carpeta':'＋ Folder','▶ YouTube':'▶ YouTube','＋ Añadir canciones':'＋ Add songs','Editar':'Edit','Orden automático':'Automatic order','▶ Mezclar':'▶ Shuffle play','＋ Nueva playlist':'＋ New playlist',
'Elige una canción':'Pick a song','Artista desconocido':'Unknown artist','Álbum':'Album','Sin resultados':'No results','Prueba con otra palabra.':'Try another word.','Aquí no hay canciones todavía':'No songs here yet','Pulsa «Añadir canciones» para llenar esta playlist.':'Press “Add songs” to fill this playlist.','Arrastra canciones o carpetas a esta ventana, o usa «Mi música» y «Carpeta».':'Drag songs or folders onto this window, or use “My music” and “Folder”.',
'Todavía no hay playlists':'No playlists yet','Crea una playlist o añade una carpeta de música.':'Create a playlist or add a music folder.','Aún no hay artistas':'No artists yet','Aparecerán al añadir canciones.':'They will appear when you add songs.',
'A una playlist':'To a playlist','Asignar artistas':'Set artists','Poner en álbum':'Add to album','Quitar de la playlist':'Remove from playlist','Borrar':'Delete','Cancelar':'Cancel','Guardar':'Save','Añadir':'Add','Crear':'Create','Entendido':'Got it','Quitar':'Remove','Verlo':'See it','Desconectar':'Disconnect','Asignar':'Set',
'Editar canción':'Edit song','Título':'Title','Artistas (sepáralos con comas)':'Artists (separate with commas)','Artista del álbum':'Album artist','Fecha de grabación (año, o año-mes-día)':'Recording date (year, or year-month-day)','Estado de ánimo':'Mood','Número de pista':'Track number',
'Carátula':'Cover','Subir JPG o PNG':'Upload JPG or PNG','Buscar en internet':'Search online','Buscar carátula':'Search for a cover','Buscar':'Search','¿No aparece?':'Not there?','Búscala en Google Imágenes':'Search Google Images',', descárgala y súbela.':', download it and upload it.','Buscando…':'Searching…','Sin resultados. Prueba con otras palabras.':'No results. Try other words.','No pude conectar. Revisa tu internet.':'Could not connect. Check your internet.',
'Nueva playlist':'New playlist','Editar playlist':'Edit playlist','Nombre':'Name','Borrar playlist':'Delete playlist','Las canciones siguen en tu biblioteca.':'The songs stay in your library.','Archivos nuevos':'New files','Añadir a una playlist':'Add to a playlist','Artistas, separados por comas':'Artists, separated by commas','Conservar los artistas que ya tienen':'Keep the artists they already have','Poner en un álbum':'Add to an album','Nombre del álbum':'Album name','Se quita del reproductor y de tus playlists. Tus archivos originales no se tocan.':'It is removed from the player and your playlists. Your original files are not touched.','¿Borrar esta canción?':'Delete this song?',
'Añadir desde YouTube':'Add from YouTube','Pega enlaces de videos o de una playlist (pública u oculta)':'Paste video or playlist links (public or unlisted)','Traer la playlist completa si el enlace es de una lista':'Import the whole playlist if the link is from one','YouTube necesita un servidor local':'YouTube needs a local server','YouTube bloquea su reproductor cuando la página se abre con doble clic. Abre una terminal en la carpeta del archivo y escribe:':'YouTube blocks its player when the page is opened by double click. Open a terminal in the file’s folder and type:','Después entra en':'Then go to','. Esa dirección guarda su propia biblioteca, así que úsala siempre si vas a mezclar tu música y YouTube.':'. That address keeps its own library, so always use it if you mix your music and YouTube.','Abrir en YouTube':'Open in YouTube',
'Por nombre':'By name','Por artista':'By artist','Más recientes':'Newest','Orden manual':'Manual order','Ordenar álbumes':'Sort albums','Cuadrícula':'Grid','Releer datos':'Reread tags','Aún no hay álbumes':'No albums yet','Se crean solos con los datos de tus canciones. También puedes seleccionar canciones y pulsar «Poner en álbum», o usar «Releer datos».':'They are built from your songs’ tags. You can also select songs and press “Add to album”, or use “Reread tags”.','Editar y ordenar':'Edit and sort','◀ Mover antes':'◀ Move earlier','Mover después ▶':'Move later ▶',
'Listos para usar':'Ready to use','Mis temas':'My themes','Aún no has guardado ninguno.':'You haven’t saved any yet.','Personalizar':'Customize','Importar':'Import','Exportar':'Export','Restablecer':'Reset','Principal':'Accent','Fondo':'Background','Menú':'Menu','Tarjetas':'Cards','Texto':'Text','Efecto cristal (Glass)':'Glass effect','Tipo de letra':'Font','Del sistema':'System','Clásica':'Classic','Redondeada':'Rounded','Máquina de escribir':'Typewriter','A mano':'Handwritten','Mi fuente':'My font','Subir fuente (TTF, OTF o WOFF)':'Upload font (TTF, OTF or WOFF)','Tamaño de letra':'Text size','Añadir foto de fondo':'Add background photo','Cambiar foto de fondo':'Change background photo','Quitar foto':'Remove photo','Cuánto se atenúa la foto':'How much to dim the photo','Nombre del tema':'Theme name','Guardar en mis temas':'Save to my themes','¿Borrar este tema?':'Delete this theme?',
'Claro':'Light','Vinilo':'Vinyl','Oscuro':'Dark','Glass oscuro':'Dark glass','Océano':'Ocean','Atardecer':'Sunset','Bosque':'Forest','Rosa':'Pink','Neón':'Neon','Mi tema':'My theme',
'Triste':'Sad','Alegre':'Happy','Tranquila':'Calm','Con energía':'Energetic','Fiesta':'Party','Romántica':'Romantic','Concentración':'Focus','Para desahogarse':'Let it out','¿Cómo te sientes?':'How are you feeling?','NexPlay adivina el ánimo por el género y el título, y puede fallar. Para corregirlo, pulsa «⋯» en una canción, o marca varias y pulsa «Ánimo».':'NexPlay guesses the mood from genre and title, and can be wrong. To fix it, press “⋯” on a song, or select several and press “Mood”.',
'Guardar imagen':'Save image','Todavía no hay datos':'No data yet','Escucha música y aquí verás cuánto, qué canciones y qué artistas.':'Listen to music and you’ll see how much, which songs and which artists.','Canciones distintas':'Different songs','Tus canciones':'Your songs','Tus artistas':'Your artists','Mira cuánto escuchaste y qué fue lo que más sonó.':'See how much you listened and what played most.','minutos de música':'minutes of music','minuto de música':'minute of music',
'Hola, soy Nex. ¿Qué quieres escuchar?':'Hi, I’m Nex. What do you want to hear?','Enviar':'Send','Pon algo de…':'Play something by…','Tu biblioteca está vacía. Añade música y vuelve a pedirme.':'Your library is empty. Add music and ask me again.','Va una mezcla de tu biblioteca.':'Here’s a mix from your library.','Lo que más has escuchado.':'Your most played.','Lo último que añadiste.':'Your latest additions.','No encontré nada para eso en tu biblioteca.':'I found nothing like that in your library.','En pausa.':'Paused.','Seguimos.':'Resuming.','Va la siguiente.':'Next one.','Regreso.':'Going back.','Aleatorio desactivado.':'Shuffle off.','Aleatorio activado.':'Shuffle on.','Listo.':'Done.','Primero pon una canción.':'Play a song first.','Aquí está la letra.':'Here are the lyrics.','No está sonando nada.':'Nothing is playing.','Este mes todavía no hay datos.':'No data this month yet.','No pude oírte. Revisa el permiso del micrófono o escríbeme.':'I couldn’t hear you. Check the microphone permission or type to me.',
'Soy Nex. Puedes decirme: «pon música triste», «estoy feliz», «algo para estudiar», «pon algo de [artista]», «pon el álbum…», «pon la playlist…», «lo más escuchado», «algo nuevo», «pausa», «siguiente», «sube el volumen», «modo oscuro», «muestra la letra» o «cuánto he escuchado».':'I’m Nex. Try: “play sad music”, “I’m happy”, “something to study”, “play something by [artist]”, “play the album…”, “play the playlist…”, “most played”, “something new”, “pause”, “next”, “volume up”, “dark mode”, “show lyrics” or “how much have I listened”.',
'Siento mucho que estés pasando por esto. No tienes que llevarlo solo ni sola. Si estás en peligro ahora, llama a tu número de emergencias (911 en Costa Rica). Por favor, habla hoy con alguien de confianza y dile cómo te sientes. No te quedes a solas con esto.':'I’m really sorry you’re going through this. You don’t have to carry it alone. If you are in danger now, call your emergency number (911 in Costa Rica). Please talk to someone you trust today and tell them how you feel. Don’t stay alone with this.',
'Esta canción todavía no tiene letra.':'This song has no lyrics yet.','Escribirla':'Write them','Marcar tiempos':'Sync timing','Marcar línea':'Mark line','Desde el inicio':'From the start','Una línea por verso':'One line per verse','Buscando la letra…':'Searching for lyrics…','No encontré esta letra. Puedes escribirla tú.':'I couldn’t find these lyrics. You can write them.','No pude conectar con el buscador de letras.':'Could not reach the lyrics search.','Marca al menos una línea.':'Mark at least one line.','Tiempos guardados.':'Timing saved.',
'Archivo de guardado':'Backup file','Guardar todo':'Save everything','Cargar archivo':'Load file','Tu cuenta: música en la nube':'Your account: music in the cloud','Guarda tu biblioteca en tu cuenta de Google y recupérala en otro dispositivo. Usa el ID de cliente del apartado Google Drive, más abajo.':'Save your library to your Google account and restore it on another device. It uses the client ID from the Google Drive section below.','Guardar en mi nube':'Save to my cloud','Recuperar de mi nube':'Restore from my cloud','Lleva tus canciones, videos, playlists y temas a otro dispositivo. Navidrome no se incluye: conéctalo de nuevo allá.':'Take your songs, videos, playlists and themes to another device. Navidrome is not included: connect it again there.','Apple Music (archivos locales)':'Apple Music (local files)','En la app Música del Mac: Archivo → Biblioteca → Exportar biblioteca.':'In the Mac Music app: File → Library → Export Library.','Añade aquí tu carpeta de música (normalmente Música → Music → Media).':'Add your music folder here (usually Music → Music → Media).','Después elige el archivo XML para traer tus playlists y datos.':'Then choose the XML file to bring your playlists and data.','Las canciones de la suscripción están protegidas y no se pueden reproducir fuera de Apple Music.':'Subscription songs are protected and can’t play outside Apple Music.','1. Carpeta de música':'1. Music folder','2. Archivo XML':'2. XML file',
'Sincronizar':'Sync','Dirección del servidor':'Server address','Usuario':'Username','Contraseña':'Password','¿Desconectar Navidrome?':'Disconnect Navidrome?','Sus canciones y playlists se quitan de NexPlay. En tu servidor no se borra nada.':'Its songs and playlists are removed from NexPlay. Nothing is deleted on your server.','Cómo conseguir tu ID de cliente (una sola vez)':'How to get your client ID (only once)','ID de cliente':'Client ID','Enlace de una carpeta (vacío para traer toda tu música)':'Folder link (empty to bring all your music)','Traer música de Drive':'Bring music from Drive','Conectando…':'Connecting…',
'Entra en':'Go to','y crea un proyecto.':'and create a project.','Activa la «Google Drive API».':'Enable the “Google Drive API”.','En «Pantalla de consentimiento», elige usuarios externos y añade tu correo como usuario de prueba.':'In “Consent screen”, choose external users and add your email as a test user.','Crea una credencial «ID de cliente de OAuth» de tipo «Aplicación web».':'Create an “OAuth client ID” credential of type “Web application”.','En «Orígenes autorizados de JavaScript» escribe':'In “Authorized JavaScript origins” type','Copia el ID y pégalo aquí.':'Copy the ID and paste it here.',
'Ver su música':'See their music','Ver en Wikipedia':'View on Wikipedia','Canciones y videos':'Songs and videos',
'Aleatorio':'Shuffle','Anterior':'Previous','Siguiente':'Next','Reproducir':'Play','Pausar':'Pause','Repetir':'Repeat','Posición':'Position','Volumen':'Volume','Reproducir o pausar (espacio)':'Play or pause (space)','Pantalla completa':'Full screen','Salir de pantalla completa':'Exit full screen','Letra':'Lyrics','Ver la letra':'View lyrics','Mostrar u ocultar la letra':'Show or hide lyrics','Abrir menú de NexPlay':'Open NexPlay menu','Abrir Nex':'Open Nex','Cerrar Nex':'Close Nex','Hablar con Nex':'Talk to Nex','Escribe a Nex':'Type to Nex','Cerrar video':'Close video','Subir':'Move up','Bajar':'Move down','Mes':'Month','Volver':'Back','Álbum anterior':'Previous album','Álbum siguiente':'Next album','Recorrer álbumes':'Browse albums','Reproduciendo ahora':'Now playing','Asistente Nex':'Nex assistant','Mover antes':'Move earlier','Mover después':'Move later',
'Sin repetir':'Repeat off','Repetir todo':'Repeat all','Repetir esta canción':'Repeat this song','No encontré archivos de audio.':'I found no audio files.','No encontré música en esa carpeta.':'I found no music in that folder.','Toca ▶ para empezar.':'Tap ▶ to start.','No hay conexión con YouTube.':'No connection to YouTube.','Tema guardado.':'Theme saved.','Tema importado.':'Theme imported.','Datos actualizados en':'Tags updated in','No encontré datos nuevos.':'I found no new data.','Preparando tu biblioteca…':'Preparing your library…','Archivo de guardado creado.':'Backup file created.','Subiendo a tu nube… no cierres la página.':'Uploading to your cloud… don’t close the page.','Tu música quedó guardada en la nube.':'Your music is saved in the cloud.','No hay ninguna biblioteca guardada en esta cuenta.':'There is no saved library in this account.','Descargando tu biblioteca…':'Downloading your library…','Descargando de Drive…':'Downloading from Drive…','Leyendo YouTube…':'Reading YouTube…','Leyendo tu Drive…':'Reading your Drive…','No encontré música ahí.':'I found no music there.'
,'Ecualizador':'Equalizer','Activar ecualizador':'Turn equalizer on','Plano':'Flat','Más graves':'Bass boost','Más agudos':'Treble boost','Voz':'Vocal','Electrónica':'Electronic','Acústica':'Acoustic','Funciona con tus archivos, Navidrome y Drive. No cambia el sonido de YouTube.':'Works with your files, Navidrome and Drive. It does not change YouTube audio.','En iPhone y iPad, con el ecualizador activado la música puede detenerse al bloquear la pantalla. Si pasa, desactívalo y vuelve a abrir NexPlay.':'On iPhone and iPad, music may stop when the screen locks while the equalizer is on. If it does, turn it off and reopen NexPlay.','Este navegador no permite usar el ecualizador.':'This browser cannot use the equalizer.','Configuración':'Settings','Apariencia':'Appearance','Automático':'Automatic','Reducir animaciones':'Reduce motion','Sonido y reproducción':'Sound and playback','Velocidad':'Speed','Temporizador para dormir':'Sleep timer','Apagado':'Off','Al terminar la canción':'When the song ends','Temporizador terminado: música en pausa.':'Timer finished: music paused.','Cuenta':'Account','Cambiar nombre':'Change name','Cambiar contraseña':'Change password','Contraseña actual':'Current password','Contraseña nueva (mínimo 4 caracteres)':'New password (at least 4 characters)','Repite la contraseña':'Repeat the password','Las contraseñas no coinciden.':'The passwords do not match.','Contraseña cambiada.':'Password changed.','Contraseña incorrecta.':'Wrong password.','Tu nombre':'Your name','Escribe tu nombre.':'Type your name.','Borrar cuenta':'Delete account','Borrar todo':'Delete everything','No pude borrar la cuenta. Cierra NexPlay y vuelve a intentarlo.':'I could not delete the account. Close NexPlay and try again.','Se borran tu cuenta, tu música, tus playlists y tus temas guardados en este dispositivo. No se puede deshacer. Tus archivos originales no se tocan.':'Your account, music, playlists and themes saved on this device will be deleted. This cannot be undone. Your original files are not touched.','Tus datos':'Your data','Buscar actualizaciones':'Check for updates','Ver la bienvenida':'Watch the welcome','Bienvenida':'Welcome','Modo concentración':'Focus mode','Descanso':'Break','Empezar':'Start','Saltar':'Skip','Reiniciar':'Reset','Salir':'Exit','¿En qué te vas a concentrar?':'What will you focus on?','Minutos de concentración':'Focus minutes','Minutos de descanso':'Break minutes','Pausar la música en los descansos':'Pause music during breaks','Sonido de fondo':'Background sound','Ninguno':'None','Lluvia':'Rain','Olas':'Waves','Ruido marrón':'Brown noise','Volumen del fondo':'Background volume','Música para concentrarme':'Focus music','Ajustes de la sesión':'Session settings','Toca descansar.':'Time for a break.','Volvemos a concentrarnos.':'Back to focus.','No hay canciones marcadas para concentrarte: va una mezcla.':'No songs are marked for focus: here is a mix.','Este navegador no permite generar el sonido de fondo.':'This browser cannot generate the background sound.','Modo concentración activado.':'Focus mode on.','Aquí está el ecualizador.':'Here is the equalizer.','Aquí está la configuración.':'Here are the settings.'
,'Cola':'Queue','Añadir a favoritos':'Add to favorites','Quitar de favoritos':'Remove from favorites','Tus favoritas.':'Your favorites.','Reproducir después':'Play next','A la cola':'To the queue','Añadir a la cola':'Add to queue','Ver la cola':'View queue','Vaciar cola':'Clear queue','Quitar de la cola':'Remove from queue','Sonando ahora':'Now playing','A continuación':'Up next','No hay más canciones en la cola.':'No more songs in the queue.','Al terminar, la cola vuelve a empezar.':'When it ends, the queue starts again.','La cola está vacía':'The queue is empty','Pon una canción y aquí verás lo que sigue.':'Play a song to see what comes next.','Esa canción ya está sonando.':'That song is already playing.','Sonará después.':'It will play next.','Añadida a la cola.':'Added to the queue.','Transición entre canciones':'Crossfade','Apagada':'Off','3 segundos':'3 seconds','6 segundos':'6 seconds','10 segundos':'10 seconds','La transición entre canciones no está disponible en iPhone ni iPad.':'Crossfade is not available on iPhone or iPad.'
,'Actualizando NexPlay…':'Updating NexPlay…','No pude descargar la actualización. Revisa tu internet.':'Could not download the update. Check your internet.','Actualizaciones automáticas':'Automatic updates','NexPlay se actualiza solo cuando no está sonando música.':'NexPlay updates itself when no music is playing.','Las actualizaciones automáticas necesitan abrir NexPlay desde una dirección web, no con doble clic.':'Automatic updates need NexPlay opened from a web address, not by double-clicking.','Incluir mi cuenta y mis contraseñas':'Include my account and passwords','Van cifradas con tu contraseña de NexPlay (incluye la conexión con Navidrome). Si alguien consigue el archivo y tu contraseña es corta, podría adivinarla: usa una larga.':'They are encrypted with your NexPlay password (including the Navidrome connection). If someone gets the file and your password is short, they could guess it: use a long one.','Contraseña (solo si marcas la casilla)':'Password (only if you tick the box)','Vincular cuenta':'Link account','Vincular':'Link','Este archivo trae una cuenta. Si escribes su contraseña, este dispositivo usará ese nombre, esa contraseña y sus conexiones.':'This file includes an account. If you type its password, this device will use that name, password and connections.','Contraseña del archivo':'File password','Cuenta vinculada.':'Account linked.','Vincular tu cuenta':'Link your account','Escribe la contraseña de la cuenta guardada en el archivo.':'Type the password of the account saved in the file.','Ya tengo un archivo .nexplay':'I already have a .nexplay file','Ese archivo no incluye una cuenta. Créala y luego cárgalo desde «Conectar y guardar».':'That file has no account. Create one, then load it from “Connect and save”.'
};
const PATTERNS=[
 [/^Y (\d+) más\.$/,'And $1 more.'],
 [/^Rondas completadas: (\d+)$/,'Rounds completed: $1'],[/^Quedan (\d+) min$/,'$1 min left'],[/^NexPlay ocupa (.+) MB en este dispositivo\.$/,'NexPlay uses $1 MB on this device.'],
 [/^Versión (.+)$/,'Version $1'],[/^Tienes la última versión \((.+)\)\.$/,'You have the latest version ($1).'],
 [/^1 canción$/,'1 song'],[/^1 canción añadida\.(.*)$/,'1 song added.$1'],[/^(\d+) canciones añadidas\.(.*)$/,'$1 songs added.$2'],
 [/^1 canciones$/,'1 song'],[/^Este mes llevas 1 minutos\.$/,'1 minute so far this month.'],[/^1 canciones añadidas\.(.*)$/,'1 song added.$1'],
 [/^(\d+) canciones$/,'$1 songs'],[/^(\d+) seleccionadas$/,'$1 selected'],[/^(\d+) canciones añadidas\.(.*)$/,'$1 songs added.$2'],[/^Añadiendo (\d+) de (\d+)…$/,'Adding $1 of $2…'],[/^Cargando (\d+) de (\d+)…$/,'Loading $1 of $2…'],[/^Releyendo (\d+) de (\d+)…$/,'Rereading $1 of $2…'],
 [/^Añadir a (.+)$/,'Add to $1'],[/^Añadidas a (.+)\.$/,'Added to $1.'],[/^Editar (.+)$/,'Edit $1'],[/^Seleccionar (.+)$/,'Select $1'],[/^Reproducir (.+)$/,'Play $1'],[/^¿Borrar «(.+)»\?$/,'Delete “$1”?'],[/^¿Borrar (\d+) canciones\?$/,'Delete $1 songs?'],
 [/^En (.+) escuchaste$/,'In $1 you listened to'],[/^en (\d+) días?(?: · tu mejor día fue el (\d+), con (\d+) min)?$/,(m,d,b,n)=>`over ${d} ${d==1?'day':'days'}`+(b?` · your best day was the ${b}, with ${n} min`:'')],[/^(\d+) (vez|veces)$/,(m,n)=>`${n} ${n==1?'time':'times'}`],[/^Tu resumen de (.+) está listo$/,'Your $1 recap is ready'],
 [/^Va música para «(.+)»\.$/,(m,a)=>`Here’s music for “${tr(a)}”.`],[/^Todavía no tengo canciones de «(.+)»\..*$/,(m,a)=>`I have no “${tr(a)}” songs yet. Mark them with “⋯” or by selecting several, and I’ll play them.`],[/^Siento que hoy sea así\. Va música para «(.+)»\..*$/,(m,a)=>`I’m sorry today feels that way. Here’s music for “${tr(a)}”. If you’d rather have something uplifting, say “cheer me up”.`],[/^Siento que hoy sea así\. (.+?) Si prefieres.*$/,(m,a)=>`I’m sorry today feels that way. ${tr(a)} For something uplifting, say “cheer me up”.`],
 [/^Música de (\d{4})\.$/,'Music from $1.'],[/^Música de (.+)\.$/,'Music by $1.'],[/^El álbum «(.+)»\.$/,'The album “$1”.'],[/^Tu playlist «(.+)»\.$/,'Your playlist “$1”.'],[/^Suena «(.+)»\.$/,'Playing “$1”.'],[/^«(.+)», de (.+)\.$/,'“$1”, by $2.'],[/^Volumen al (\d+)%\.$/,'Volume at $1%.'],[/^Este mes llevas (\d+) minutos\.$/,'$1 minutes so far this month.'],[/^No encontré «(.+)» en tu biblioteca\.$/,'I couldn’t find “$1” in your library.'],
 [/^Letra de «(.+)»$/,'Lyrics of “$1”'],[/^(\d+) en tu biblioteca(?: · (\d+) álbum(?:es)?)?$/,(m,n,a)=>`${n} in your library`+(a?` · ${a} ${a==1?'album':'albums'}`:'')],[/^Conectado a$/,'Connected to'],[/^como (.+)\.$/,'as $1.'],[/^Último guardado desde aquí: (.+)$/,'Last saved from here: $1'],[/^Playlist «(.+)» lista con (\d+) canciones\.$/,'Playlist “$1” ready with $2 songs.'],[/^Listo: (\d+) canciones y videos nuevos\.$/,'Done: $1 new songs and videos.'],[/^Este navegador no puede reproducir(.*)$/,'This browser can’t play$1'],[/^Datos actualizados en (\d+) canciones\.$/,'Tags updated in $1 songs.']
];
function tr(s){
 if(!EN||typeof s!=='string')return s;
 const core=s.trim();if(!core)return s;
 let out=Object.hasOwn(WORDS,core)?WORDS[core]:null;
 if(out===null)for(const[re,to]of PATTERNS)if(re.test(core)){out=core.replace(re,to);break}
 if(out===null&&core.includes(' · ')){const p=core.split(' · ').map(tr).join(' · ');if(p!==core)out=p}
 return out===null?s:s.replace(core,()=>out);
}
/* traduce lo que aparece en pantalla; lo marcado translate="no" es tuyo y no se toca */
function translateNode(n){
 if(n.nodeType===3){if(!n.parentElement?.closest('[translate=no],textarea,script,style')){const t=tr(n.data);if(t!==n.data)n.data=t}return}
 if(n.nodeType!==1||n.matches('script,style'))return;
 for(const a of['placeholder','title','aria-label']){const v=n.getAttribute(a);if(v){const t=tr(v);if(t!==v)n.setAttribute(a,t)}}
 if(!n.matches('[translate=no],textarea'))n.childNodes.forEach(translateNode);
}
if(EN){
 document.documentElement.lang='en';translateNode(document.body);
 new MutationObserver(list=>{for(const m of list){if(m.type==='childList')m.addedNodes.forEach(translateNode);else translateNode(m.target)}}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','title','aria-label']});
}
/* órdenes en inglés para Nex: se convierten a las que ya entiende */
const EN_ORDERS=[
 [/^(hi|hello|help|what can you do).*/,'ayuda'],[/^(pause|stop)\b.*/,'pausa'],[/^(resume|continue|play)$/,'sigue'],[/^(next|skip).*/,'siguiente'],[/^(previous|go back).*/,'anterior'],[/.*(volume up|louder|turn it up).*/,'sube el volumen'],[/.*(volume down|quieter|turn it down).*/,'baja el volumen'],[/.*dark mode.*/,'modo oscuro'],[/.*light mode.*/,'modo claro'],[/.*(how much|my recap|my month).*/,'cuanto he escuchado'],[/.*lyrics.*/,'muestra la letra'],[/.*(what s playing|whats playing|what song|who is singing).*/,'que suena'],[/.*shuffle.*(off|disable).*|.*(stop|no) shuffl.*/,'quita aleatorio'],[/^shuffle.*/,'aleatorio'],[/.*(cheer me up).*/,'animame'],
 [/\b(most played|my favou?rites?)\b/,'lo mas escuchado'],[/\bsomething new\b/,'algo nuevo'],[/\b(i am|i m|im|feeling|i feel)\b/,'estoy'],[/^(can you )?(please )?(play|put on|i want to hear)( |$)/,'pon '],[/\bthe (album|playlist|artist|song)\b/,'$1'],[/\bsad\b/,'triste'],[/\b(happy|cheerful)\b/,'alegre'],[/\b(calm|relaxing|relax|chill|sleep)\b/,'tranquila'],[/\b(energetic|workout|gym|running)\b/,'energia'],[/\b(party|dance|dancing)\b/,'fiesta'],[/\b(romantic|love songs?)\b/,'romantica'],[/\b(study|studying|focus|work)\b/,'estudiar'],[/\b(angry|mad)\b/,'enojo'],[/\b(something|some)\b/,'algo'],[/\b(music|songs)\b/,'musica'],[/\b(by|from)\b/,'de'],[/\b(to|for)\b/,'para'],[/\ba song\b/,'una cancion']
];
function fromEnglish(q){
 if(!EN)return q;
 let out=q.replace(/['’]/g,' ').replace(/\s+/g,' ');
 for(const[re,to]of EN_ORDERS)out=out.replace(re,to);
 /* «play some sad music» → «pon algo triste»; los nombres de artistas y canciones quedan igual */
 return out.replace(/^pon algo (\w+) musica$/,'pon $1');
}

document.addEventListener('click',e=>{
 if(e.target.closest('[data-lang]')){store.set('lang',EN?'es':'en');saveStats();location.reload()}
 if(e.target.closest('[data-pets]')){petsOn=!petsOn;store.set('pets',petsOn?'on':'off');renderPets();renderSide();if(view.type==='settings')renderSettings()}
});
renderPets();
/* ---------- instalar como app ---------- */
let installEvent=null;
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e});
window.addEventListener('appinstalled',()=>{installEvent=null;toast('NexPlay instalado.')});
if('serviceWorker'in navigator&&location.protocol!=='file:'&&isSecureContext&&document.querySelector('link[rel=manifest]'))navigator.serviceWorker.register('sw.js').catch(()=>{});
async function install(){
 if(installEvent){installEvent.prompt();await installEvent.userChoice;installEvent=null;return}
 const ua=navigator.userAgent,ios=/iPhone|iPad|iPod/.test(ua)||(/Mac/.test(ua)&&navigator.maxTouchPoints>1),android=/Android/.test(ua),safari=/Safari/.test(ua)&&!/Chrome|Chromium|CriOS|Edg|Android/.test(ua);
 const steps=location.protocol==='file:'?['Para instalarla, abre NexPlay desde una dirección web (https), no con doble clic.']
  :ios?['Abre esta página en Safari.','Toca el botón Compartir.','Elige «Añadir a pantalla de inicio» y toca «Añadir».']
  :android?['En Chrome, toca el menú ⋮.','Elige «Instalar app» o «Añadir a pantalla de inicio».','Confirma.']
  :safari?['En la barra de menús, abre «Archivo».','Elige «Añadir al Dock».','Confirma con «Añadir».']
  :['En Chrome o Edge, pulsa el icono de instalar de la barra de direcciones.','Si no aparece, búscalo en el menú ⋮.'];
 modal(`<h3>Instalar NexPlay</h3><ol style="padding-left:20px">${steps.map(s=>`<li>${s}</li>`).join('')}</ol><div class="acts"><button class="btn primary" value="no">Entendido</button></div>`);
}
/* ---------- bienvenida y cuenta local ---------- */
const gate=$('#gate'),MIN_SONGS=3;
let account=null;
const session={get:()=>{try{return sessionStorage.getItem('nexplay-open')}catch{return null}},set:v=>{try{v?sessionStorage.setItem('nexplay-open','1'):sessionStorage.removeItem('nexplay-open')}catch{}}};
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function passHash(pass,salt,alg){
 if(alg==='pbkdf2'){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:150000},key,256))}
 /* sin https no hay crypto.subtle */
 let a=2166136261,b=5381;for(let i=0;i<20000;i++)for(const c of salt+pass){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b,33)^c.charCodeAt(0)}
 return (a>>>0).toString(16)+(b>>>0).toString(16);
}
const appParts=()=>[...document.body.children].filter(el=>el!==gate&&!['toast','files'].includes(el.id)&&el.tagName!=='SCRIPT');
function screen(step,html,wide){
 /* el paso anterior se queda un momento encima para fundirse con el nuevo */
 const old=gate.querySelector('.box:not(.ghost)');
 if(old){const{offsetTop:y,offsetLeft:x,offsetWidth:w}=old;old.classList.add('ghost');old.inert=true;Object.assign(old.style,{top:y+'px',left:x+'px',width:w+'px'});
  const v=old.querySelector('video');if(v){const from=v.volume,t0=performance.now();(function down(t){v.volume=from*Math.min(1,Math.max(0,1-(t-t0)/650));if(t-t0<650&&v.isConnected)requestAnimationFrame(down)})(t0)}
  setTimeout(()=>{v?.pause();old.remove()},750)}
 const box=document.createElement('div');box.className='box'+(wide?' wide':'');box.innerHTML=html;
 gate.dataset.step=step;gate.prepend(box);
 appParts().forEach(el=>el.inert=true);
}
function closeGate(){appParts().forEach(el=>el.inert=false);gate.dataset.step='app';session.set(true);render();animateIn();gate.classList.add('out');setTimeout(()=>gate.remove(),700);announceMonth();setTimeout(checkUpdate,900)}
function lock(){session.set(false);location.reload()}
/* en teléfonos el video de bienvenida no se carga: se quedaba la pantalla sin nada */
const isPhone=()=>navigator.userAgentData?.mobile===true||/iPhone|iPod|Android.*Mobile|Windows Phone|Mobile.*Firefox/i.test(navigator.userAgent)
 ||(matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<600);
function welcome(){
 if(isPhone())return signup();
 screen('video',`<video src="bienvenida.mp4" playsinline preload="auto"></video><button class="go" data-g="play" hidden>▶ Ver bienvenida</button><button class="quiet" data-g="skip">Saltar</button>`,true);
 const v=gate.querySelector('video'),btn=gate.querySelector('[data-g=play]'),next=()=>{if(gate.dataset.step==='video')signup()};
 v.onended=next;v.onerror=next;
 v.ontimeupdate=()=>{if(v.duration&&v.duration-v.currentTime<.9)next()};
 gate.querySelector('[data-g=skip]').onclick=next;
 btn.onclick=()=>{btn.hidden=true;v.play().catch(next)};
 v.play().catch(()=>btn.hidden=false);
}
function signup(){
 screen('signup',`<h2>Crea tu cuenta</h2><p>Se guarda solo en este dispositivo.</p>
 <form><label>Tu nombre<input name="user" required maxlength="30" autocomplete="username"></label>
 <label>Contraseña (mínimo 4 caracteres)<input name="pass" type="password" required minlength="4" autocomplete="new-password"></label>
 <label>Repite la contraseña<input name="again" type="password" required autocomplete="new-password"></label>
 <p class="err" role="alert"></p><button class="go" style="width:100%">Crear cuenta</button></form>`);
 offerLink();
 const f=gate.querySelector('.box:not(.ghost) form');
 f.onsubmit=async e=>{e.preventDefault();
  const name=f.user.value.trim(),pass=f.pass.value;
  if(!name)return f.querySelector('.err').textContent='Escribe tu nombre.';
  if(pass!==f.again.value)return f.querySelector('.err').textContent='Las contraseñas no coinciden.';
  const salt=hex(crypto.getRandomValues(new Uint8Array(16))),alg=crypto.subtle?'pbkdf2':'simple';
  account={name,salt,alg,hash:await passHash(pass,salt,alg),ready:false};
  await tx('blobs','readwrite',s=>s.put(account,'account'));session.set(true);addSongsStep();
 };
}
const ownSongs=()=>new Set(songs.map(s=>s.file||s.id)).size;
function addSongsStep(){
 screen('songs',`<h2>Añade tu música</h2><p>Elige al menos 3 canciones para empezar.</p><p><b class="n"></b></p><ul translate="no"></ul>
 <button data-g="add">＋ Elegir canciones</button><button class="go" data-g="done">Entrar a NexPlay</button>`);
 gate.querySelector('[data-g=add]').onclick=()=>$('#files').click();
 gate.querySelector('[data-g=done]').onclick=async()=>{if(ownSongs()<MIN_SONGS)return;account.ready=true;await tx('blobs','readwrite',s=>s.put(account,'account'));closeGate()};
 countSongs();
}
function countSongs(){
 if(gate.dataset.step!=='songs'||!gate.isConnected)return;
 const n=ownSongs();
 gate.querySelector('.n').textContent=`${Math.min(n,MIN_SONGS)} de ${MIN_SONGS} canciones`;
 gate.querySelector('ul').innerHTML=songs.map(s=>`<li>${esc(s.title)}</li>`).join('');
 gate.querySelector('[data-g=done]').disabled=n<MIN_SONGS;
}
function login(){
 screen('login',`<h2>Hola de nuevo</h2><p translate="no">${esc(account.name)}</p>
 <form><label>Contraseña<input name="pass" type="password" required autocomplete="current-password"></label>
 <p class="err" role="alert"></p><button class="go" style="width:100%">Entrar</button></form>
 <button class="quiet" data-g="forgot">Olvidé mi contraseña</button>`);
 const f=gate.querySelector('form'),forgot=gate.querySelector('[data-g=forgot]');
 f.onsubmit=async e=>{e.preventDefault();
  if(await passHash(f.pass.value,account.salt,account.alg)!==account.hash){f.pass.value='';return f.querySelector('.err').textContent='Contraseña incorrecta.'}
  session.set(true);account.ready?closeGate():addSongsStep();
 };
 let sure=false;
 forgot.onclick=()=>{
  if(!sure){sure=true;forgot.textContent='Toca otra vez para BORRAR la cuenta y toda la música guardada aquí';return}
  wipeAccount().catch(()=>{sure=false;f.querySelector('.err').textContent='No pude borrar la cuenta. Cierra NexPlay y vuelve a intentarlo.'});
 };
}
async function startGate(){
 if(!db){gate.remove();setTimeout(checkUpdate,900);return announceMonth()}
 account=await tx('blobs','readonly',s=>s.get('account')).catch(()=>null)||null;
 if(!account)return welcome();
 if(!session.get())return login();
 account.ready?closeGate():addSongsStep();
}
/* ---------- actualizador ---------- */
/* al publicar una versión nueva: cambia estos dos valores y crea en GitHub un release con la misma etiqueta.
   Las betas llevan «beta» en la etiqueta o la casilla «Set as a pre-release» */
const VERSION='3.0.0-beta.1',BUILD_DATE='2026-12-31T20:44:02Z';
const CODENAME='Ocean';
const VERSION_NAME=VERSION.replace(/^[\d.]+/,`$& "${CODENAME}"`).replace(/-?beta[.-]?/i,' Beta ').trim();
const REPO='breadandcheese138-rgb/NexPlay-Local-Music-Player-made-in-HTML';
let newRelease=null,betaOn=store.get('nexplay-beta')==='1';
const isBeta=r=>!!r.prerelease||/beta/i.test(r.tag_name+' '+(r.name||''));
/* [mayor, menor, parche, estable, n.º de beta]: la 2.0.0 final va después de sus betas */
function versionKey(t,beta){
 /* un número pegado a una palabra («patch2») no es una versión: esas etiquetas se comparan por fecha */
 const m=String(t).match(/(?<![a-z\d.])v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/i);if(!m)return null;
 return [+m[1],+(m[2]||0),+(m[3]||0),beta?0:1,beta?+(String(t).match(/beta\D{0,2}(\d+)/i)?.[1]||0):0];
}
const compareKeys=(a,b)=>{for(let i=0;i<5;i++)if(a[i]!==b[i])return a[i]-b[i];return 0};
function isNewer(r){
 const a=versionKey(r.tag_name,isBeta(r));
 if(a)return compareKeys(a,versionKey(VERSION,/beta/i.test(VERSION)))>0;
 return Date.parse(r.published_at)>Date.parse(BUILD_DATE); /* etiquetas sin número, como «patch» */
}
async function checkUpdate(manual){
 let list;
 try{
  const res=await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`,{headers:{Accept:'application/vnd.github+json'},cache:'no-store',signal:AbortSignal.timeout?.(8000)});
  if(!res.ok)throw res.status;list=await res.json();if(!Array.isArray(list))throw 0;
 }catch{if(manual)toast('No pude consultar GitHub. Inténtalo más tarde.');return}
 const key=r=>versionKey(r.tag_name,isBeta(r))||[0,0,0,0,0];
 newRelease=list.filter(r=>!r.draft&&(betaOn||!isBeta(r))&&isNewer(r)).sort((a,b)=>compareKeys(key(b),key(a))||Date.parse(b.published_at)-Date.parse(a.published_at))[0]||null;
 renderSide();
 if(!newRelease){if(manual)toast(`Tienes la última versión (${VERSION_NAME}).`);return}
 let seen=null;try{seen=sessionStorage.getItem('nexplay-later')}catch{}
 if(manual||(seen!==newRelease.tag_name&&!dlg.open))updateDialog(newRelease);
}
function updatesPanel(){
 if(newRelease)return updateDialog(newRelease);
 modal(`<h3>Actualizaciones</h3><p>Tienes la versión <b translate="no">${VERSION_NAME}</b>.</p>${betaBox()}
 <div class="acts"><button class="btn" value="no">Cerrar</button><button type="button" class="btn primary" data-u="check">Buscar ahora</button></div>`);
 wireBeta();
 dlg.querySelector('[data-u=check]').onclick=()=>{dlg.close();checkUpdate(true)};
}
const betaBox=()=>`<label class="betabox"><input type="checkbox" data-u="beta"${betaOn?' checked':''}> <span>Recibir actualizaciones beta</span></label><p class="hint">Las betas traen novedades antes, pero pueden tener fallos.</p>`;
function wireBeta(){
 dlg.querySelector('[data-u=beta]').onchange=async e=>{
  betaOn=e.target.checked;store.set('nexplay-beta',betaOn?'1':'0');
  if(!betaOn&&newRelease&&isBeta(newRelease)){newRelease=null;dlg.close();renderSide()}
 };
}
function updateDialog(r){
 const url=String(r.html_url).startsWith('https://github.com/')?r.html_url:`https://github.com/${REPO}/releases`;
 modal(`<h3>Hay una versión nueva</h3>
 <p>Tienes la versión <b translate="no">${VERSION_NAME}</b>. La nueva es <b translate="no">${esc(r.tag_name)}</b>.</p>
 <p>Actualizar es opcional. Pero si te quedas en esta versión, perderás muchas funciones y correcciones nuevas.</p>
 <p>Antes de actualizar, guarda una copia de tu música.</p>${betaBox()}
 <div class="acts"><button type="button" class="btn" data-u="backup">Guardar copia</button><button class="btn" value="no">Ahora no</button><a class="btn primary" data-u="go" href="${esc(url)}" target="_blank" rel="noopener">Ir a descargar</a></div>`);
 wireBeta();
 dlg.querySelector('[data-u=backup]').onclick=exportLibrary;
 dlg.querySelector('[data-u=go]').onclick=()=>setTimeout(()=>dlg.close(),0);
 dlg.addEventListener('close',()=>{try{sessionStorage.setItem('nexplay-later',r.tag_name)}catch{}},{once:true});
}
/* ========== Beta 2: ecualizador, configuración y modo concentración ========== */
const readJSON=(k,d)=>{try{return{...d,...JSON.parse(store.get(k))}}catch{return{...d}}};
const audioCtx=()=>{actx||=new(window.AudioContext||window.webkitAudioContext)();actx.resume();return actx};

/* ---------- ecualizador ---------- */
const BANDS=[31,62,125,250,500,1000,2000,4000,8000,16000];
const EQ_PRESETS={plano:['Plano',[0,0,0,0,0,0,0,0,0,0]],graves:['Más graves',[7,6,4,2,0,0,0,0,0,0]],agudos:['Más agudos',[0,0,0,0,0,1,2,4,6,7]],
 rock:['Rock',[5,4,3,1,-1,-1,1,3,4,4]],pop:['Pop',[-1,1,3,4,3,1,0,-1,-1,-1]],voz:['Voz',[-3,-2,-1,1,4,4,3,2,0,-1]],
 clasica:['Clásica',[4,3,2,1,-1,-1,0,2,3,4]],electronica:['Electrónica',[5,4,2,0,-2,1,0,2,4,5]],acustica:['Acústica',[4,3,2,1,1,1,2,3,2,1]]};
let eq=readJSON('nexplay-eq',{on:false,preset:'plano',g:EQ_PRESETS.plano[1]}),graph=null;
if(!Array.isArray(eq.g)||eq.g.length!==10)eq.g=EQ_PRESETS.plano[1];
eq.g=eq.g.map(v=>Math.max(-12,Math.min(12,+v||0)));
const saveEQ=()=>store.set('nexplay-eq',JSON.stringify(eq));
/* solo se crea si activas el ecualizador: una vez creado, el audio pasa por él hasta recargar */
function buildGraph(){
 if(graph)return true;
 try{
  const c=audioCtx(),src=c.createMediaElementSource(audio),pre=c.createGain();
  const filters=BANDS.map((f,i)=>{const b=c.createBiquadFilter();b.type=i===0?'lowshelf':i===9?'highshelf':'peaking';b.frequency.value=f;b.Q.value=1.1;return b});
  [src,pre,...filters,c.destination].reduce((a,b)=>(a.connect(b),b));
  graph={pre,filters};return true;
 }catch{toast('Este navegador no permite usar el ecualizador.');return false}
}
function applyEQ(){
 if(!graph)return;
 graph.filters.forEach((f,i)=>f.gain.value=eq.on?eq.g[i]:0);
 /* se baja un poco el total para que subir bandas no distorsione */
 graph.pre.gain.value=eq.on?10**(-Math.max(0,...eq.g)*.6/20):1;
}
function prepareAudio(s){
 if(!eq.on&&!graph)return;
 if(s.nd)audio.crossOrigin='anonymous';else audio.removeAttribute('crossorigin');
 if(buildGraph()){applyEQ();actx.resume()}
}
audio.addEventListener('play',()=>{if(graph)actx.resume()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&graph&&playing)actx.resume()});
async function switchEQ(on){
 eq.on=on;saveEQ();
 if(on){
  const s=songs.find(x=>x.id===current);
  if(s?.nd&&audio.src&&!audio.crossOrigin){const t=audio.currentTime,was=playing;await play(current);audio.currentTime=t;if(!was)audio.pause()}
  else if(buildGraph())actx.resume();
 }
 applyEQ();
}
function renderEQ(){
 const name=v=>v>=1000?v/1000+'k':v;
 $('#main').innerHTML=`<div class="head"><h2>Ecualizador</h2></div>
 <div class="panel eqpanel"><label class="switch"><input type="checkbox" id="eq-on"${eq.on?' checked':''}> <span>Activar ecualizador</span></label>
 <div class="chips">${Object.entries(EQ_PRESETS).map(([k,[t]])=>`<button class="btn${eq.preset===k?' primary':''}" data-eqp="${k}">${t}</button>`).join('')}</div>
 <div class="eq${eq.on?'':' dim'}">${BANDS.map((f,i)=>`<div class="band"><output translate="no">${eq.g[i]>0?'+':''}${eq.g[i]}</output><div class="slot"><input type="range" min="-12" max="12" step="1" value="${eq.g[i]}" data-band="${i}" aria-label="${f} Hz"></div><span translate="no">${name(f)}</span></div>`).join('')}</div>
 <p class="note">Funciona con tus archivos, Navidrome y Drive. No cambia el sonido de YouTube.</p>
 <p class="note">En iPhone y iPad, con el ecualizador activado la música puede detenerse al bloquear la pantalla. Si pasa, desactívalo y vuelve a abrir NexPlay.</p></div>`;
}

/* ---------- reproducción: velocidad y temporizador para dormir ---------- */
let rate=+store.get('nexplay-rate')||1,sleep={at:0,song:false,timer:0};
function applyRate(){audio.defaultPlaybackRate=audio.playbackRate=rate;ytPlayer?.setPlaybackRate?.(rate)}
applyRate();
function setSleep(v){
 clearTimeout(sleep.timer);sleep={at:0,song:v==='song',timer:0};
 if(+v){sleep.at=Date.now()+v*60000;sleep.timer=setTimeout(sleepNow,v*60000)}
}
function sleepNow(){if(playing)toggle();setSleep('0');toast('Temporizador terminado: música en pausa.');if(view.type==='settings')renderSettings()}
/* el navegador puede retrasar el temporizador con la pantalla apagada: se revisa también con la música */
audio.addEventListener('timeupdate',()=>{if(sleep.at&&Date.now()>=sleep.at)sleepNow()});

/* ---------- configuración ---------- */
let calm=store.get('nexplay-calm')==='1';
document.body.classList.toggle('calm',calm);
function renderSettings(){
 const themeNow=custom?'':store.get('theme')||'auto',left=sleep.at?Math.ceil((sleep.at-Date.now())/60000):0;
 const opt=(v,t,cur)=>`<option value="${v}"${String(cur)===String(v)?' selected':''}>${t}</option>`;
 $('#main').innerHTML=`<div class="head"><h2>Configuración</h2></div><div class="settings">
 <div class="panel"><h3>Apariencia</h3>
  <div class="chips">${[['light','Claro'],['dark','Oscuro'],['auto','Automático']].map(([v,t])=>`<button class="btn${themeNow===v?' primary':''}" data-cfg="mode" data-v="${v}">${t}</button>`).join('')}</div>
  <div class="acts left"><button class="btn" data-view="themes">Temas</button><button class="btn" data-lang translate="no">${EN?'Español':'English'}</button><button class="btn" data-pets>${petsOn?'Mascotas sí':'Mascotas no'}</button></div>
  <label class="switch"><input type="checkbox" data-cfg="calm"${calm?' checked':''}> <span>Reducir animaciones</span></label></div>
 <div class="panel"><h3>Sonido y reproducción</h3>
  <div class="acts left"><button class="btn" data-view="eq">Ecualizador</button><button class="btn" data-act="sounds">${soundsOn?'Sonidos sí':'Sonidos no'}</button></div>
  <label>Velocidad<select data-cfg="rate">${[.75,.9,1,1.1,1.25,1.5].map(v=>opt(v,v+'×',rate)).join('')}</select></label>
  ${fadeSetting()}
  <label>Temporizador para dormir<select data-cfg="sleep">${opt('0','Apagado',sleep.at?'x':sleep.song?'song':'0')}${[15,30,45,60].map(v=>opt(v,v+' min','')).join('')}${opt('song','Al terminar la canción',sleep.song?'song':'')}${sleep.at?`<option value="x" selected>Quedan ${left} min</option>`:''}</select></label></div>
 ${account?`<div class="panel"><h3>Cuenta</h3><p translate="no">${esc(account.name)}</p>
  <div class="acts left"><button class="btn" data-cfg="name">Cambiar nombre</button><button class="btn" data-cfg="pass">Cambiar contraseña</button><button class="btn" data-act="lock">Cerrar sesión</button><button class="btn danger" data-act="delaccount">Borrar cuenta</button></div></div>`:''}
 <div class="panel"><h3>Tus datos</h3><p class="note" id="usage"></p>
  <div class="acts left"><button class="btn primary" data-act="backup-save">Guardar todo</button><button class="btn" data-act="backup-load">Cargar archivo</button><button class="btn" data-view="connect">Conectar y guardar</button></div></div>
 <div class="panel"><h3>NexPlay</h3><p translate="no">${VERSION_NAME}</p>
  <label class="switch"><input type="checkbox" data-cfg="beta"${betaOn?' checked':''}> <span>Recibir actualizaciones beta</span></label><p class="note">Las betas traen novedades antes, pero pueden tener fallos.</p>
  ${autoSetting()}
  <div class="acts left"><button class="btn" data-cfg="check">Buscar actualizaciones</button>${isPhone()?'':'<button class="btn" data-cfg="welcome">Ver la bienvenida</button>'}${standalone()?'':'<button class="btn" data-act="install">Instalar app</button>'}</div></div></div>`;
 navigator.storage?.estimate?.().then(({usage})=>{const el=$('#usage');if(el&&usage!=null)el.textContent=`NexPlay ocupa ${(usage/1048576).toFixed(1)} MB en este dispositivo.`});
}
const saveAccount=()=>tx('blobs','readwrite',s=>s.put(account,'account'));
/* diálogo que solo se cierra si onOk devuelve true */
function checkedDialog(html,onOk){
 modal(html);
 dlg.querySelector('form').onsubmit=async e=>{
  if(e.submitter?.value==='no')return;
  e.preventDefault();
  const error=await onOk();
  if(error)dlg.querySelector('.err').textContent=error;else dlg.close();
 };
}
function nameDialog(){
 checkedDialog(`<h3>Cambiar nombre</h3><label for="nn">Tu nombre</label><input type="text" id="nn" maxlength="30" required value="${esc(account.name)}"><p class="err" role="alert"></p>${acts('Guardar')}`,async()=>{
  const n=$('#nn').value.trim();if(!n)return'Escribe tu nombre.';
  account.name=n;await saveAccount();renderSettings();
 });
}
function passDialog(){
 checkedDialog(`<h3>Cambiar contraseña</h3><label for="p0">Contraseña actual</label><input type="password" id="p0" required autocomplete="current-password"><label for="p1">Contraseña nueva (mínimo 4 caracteres)</label><input type="password" id="p1" required minlength="4" autocomplete="new-password"><label for="p2">Repite la contraseña</label><input type="password" id="p2" required autocomplete="new-password"><p class="err" role="alert"></p>${acts('Guardar')}`,async()=>{
  if(await passHash($('#p0').value,account.salt,account.alg)!==account.hash)return'Contraseña incorrecta.';
  if($('#p1').value!==$('#p2').value)return'Las contraseñas no coinciden.';
  const salt=hex(crypto.getRandomValues(new Uint8Array(16))),alg=crypto.subtle?'pbkdf2':'simple';
  Object.assign(account,{salt,alg,hash:await passHash($('#p1').value,salt,alg)});await saveAccount();toast('Contraseña cambiada.');
 });
}
function replayWelcome(){
 if(playing)toggle();
 modal(`<h3>Bienvenida</h3><video class="replay" src="bienvenida.mp4" controls autoplay playsinline></video><div class="acts"><button class="btn" value="no">Cerrar</button></div>`);
 const v=dlg.querySelector('video');dlg.addEventListener('close',()=>v.pause(),{once:true});
}

/* borrar la cuenta: se vacían los almacenes (borrar la base fallaba con otra pestaña abierta) */
const channel=window.BroadcastChannel?new BroadcastChannel('nexplay'):null;
/* sin db ya no se vuelve a guardar nada de lo que quedaba en memoria */
function forget(){db=null;session.set(false);location.reload()}
if(channel)channel.onmessage=e=>{if(e.data==='wiped')forget()};
async function wipeAccount(){
 const names=['songs','lists','blobs'];
 await new Promise((res,rej)=>{const t=db.transaction(names,'readwrite');names.forEach(n=>t.objectStore(n).clear());t.oncomplete=res;t.onerror=t.onabort=()=>rej(t.error)});
 try{['albumOrder','cloudDate','seenMonth','nexplay-focus','nexplay-goal'].forEach(k=>localStorage.removeItem(k))}catch{}
 channel?.postMessage('wiped');forget();
}
function deleteAccountDialog(){
 checkedDialog(`<h3>Borrar cuenta</h3><p>Se borran tu cuenta, tu música, tus playlists y tus temas guardados en este dispositivo. No se puede deshacer. Tus archivos originales no se tocan.</p><label for="dp">Contraseña</label><input type="password" id="dp" required autocomplete="current-password"><p class="err" role="alert"></p><div class="acts"><button type="button" class="btn" id="dbk">Guardar copia</button><button class="btn" value="no" formnovalidate>Cancelar</button><button class="btn danger" value="del">Borrar todo</button></div>`,async()=>{
  if(await passHash($('#dp').value,account.salt,account.alg)!==account.hash){$('#dp').value='';return'Contraseña incorrecta.'}
  try{await wipeAccount()}catch{return'No pude borrar la cuenta. Cierra NexPlay y vuelve a intentarlo.'}
 });
 $('#dbk').onclick=exportLibrary;
}

$('#main').addEventListener('click',e=>{
 const p=e.target.closest('[data-eqp]');
 if(p){eq.preset=p.dataset.eqp;eq.g=[...EQ_PRESETS[eq.preset][1]];switchEQ(true).then(()=>{if(view.type==='eq')renderEQ()});return}
 const b=e.target.closest('button[data-cfg]');if(!b)return;
 const k=b.dataset.cfg;
 if(k==='mode'){custom=null;const v=b.dataset.v;if(v==='auto'){try{localStorage.removeItem('theme')}catch{}}else store.set('theme',v);applyTheme();persist();renderSide();renderSettings()}
 if(k==='name')nameDialog();
 if(k==='pass')passDialog();
 if(k==='check')lookForUpdate().then(found=>found?applyUpdate(true):checkUpdate(true));
 if(k==='welcome')replayWelcome();
});
$('#main').addEventListener('input',e=>{
 const i=e.target.dataset.band;if(i===undefined)return;
 eq.g[i]=+e.target.value;eq.preset='';saveEQ();applyEQ();
 e.target.closest('.band').querySelector('output').textContent=(eq.g[i]>0?'+':'')+eq.g[i];
 document.querySelectorAll('[data-eqp]').forEach(b=>b.classList.remove('primary'));
});
$('#main').addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='eq-on')switchEQ(el.checked).then(()=>{if(view.type==='eq')renderEQ()});
 else if(el.dataset.band!==undefined){if(!eq.on)switchEQ(true).then(()=>{if(view.type==='eq')renderEQ()})}
 else if(el.dataset.cfg==='calm'){calm=el.checked;store.set('nexplay-calm',calm?'1':'0');document.body.classList.toggle('calm',calm)}
 else if(el.dataset.cfg==='rate'){rate=+el.value;store.set('nexplay-rate',rate);applyRate()}
 else if(el.dataset.cfg==='sleep'){if(el.value!=='x'){setSleep(el.value);renderSettings()}}
 else if(el.dataset.cfg==='beta'){betaOn=el.checked;store.set('nexplay-beta',betaOn?'1':'0');if(!betaOn&&newRelease&&isBeta(newRelease)){newRelease=null;renderSide()}}
});

/* ---------- modo concentración ---------- */
const focusBox=$('#focus');
let fc=readJSON('nexplay-focus',{work:25,rest:5,pause:false,noise:'none',level:30});
const saveFocus=()=>store.set('nexplay-focus',JSON.stringify(fc));
const minutes=(v,d)=>Math.max(1,Math.min(180,Math.round(+v)||d));
let pomo={phase:'work',left:0,end:0,rounds:0},clockTimer=0,noise=null,resumeAfterRest=false;
const phaseSec=()=>(pomo.phase==='work'?minutes(fc.work,25):minutes(fc.rest,5))*60;
pomo.left=phaseSec();
function paintFocus(){
 if(pomo.end){pomo.left=Math.max(0,Math.ceil((pomo.end-Date.now())/1000));if(!pomo.left)return nextPhase(true)}
 $('#f-clock').textContent=new Date().toLocaleTimeString(LANG,{hour:'2-digit',minute:'2-digit'});
 $('#f-time').textContent=String(Math.floor(pomo.left/60)).padStart(2,'0')+':'+String(pomo.left%60).padStart(2,'0');
 $('#f-phase').textContent=pomo.phase==='work'?'Concentración':'Descanso';
 $('#f-rounds').textContent=`Rondas completadas: ${pomo.rounds}`;
 $('#f-go').textContent=pomo.end?'Pausar':'Empezar';
 const s=songs.find(x=>x.id===current);$('#f-song').textContent=s?`${s.title} · ${artistsOf(s).join(', ')}`:'';
 $('#f-ring').style.setProperty('--p',1-pomo.left/phaseSec());
}
function chime(){
 if(!soundsOn)return;
 try{const c=audioCtx();[523,659,784].forEach((f,i)=>{const o=c.createOscillator(),g=c.createGain(),t=c.currentTime+i*.18;o.frequency.value=f;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.12,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.9);o.connect(g).connect(c.destination);o.start(t);o.stop(t+1)})}catch{}
}
function nextPhase(done){
 const running=!!pomo.end;
 if(done&&pomo.phase==='work')pomo.rounds++;
 pomo.phase=pomo.phase==='work'?'rest':'work';pomo.left=phaseSec();pomo.end=running?Date.now()+pomo.left*1000:0;
 if(done){chime();toast(pomo.phase==='rest'?'Toca descansar.':'Volvemos a concentrarnos.')}
 if(fc.pause&&pomo.phase==='rest'&&playing){resumeAfterRest=true;toggle()}
 else if(pomo.phase==='work'&&resumeAfterRest){resumeAfterRest=false;if(!playing)toggle()}
 paintFocus();
}
/* sonidos de fondo generados aquí mismo: no necesitan internet */
function stopNoise(){noise?.nodes.forEach(n=>{try{n.stop()}catch{}});noise?.out.disconnect();noise=null}
function startNoise(){
 stopNoise();if(fc.noise==='none')return;
 try{
  const c=audioCtx(),len=c.sampleRate*6,buf=c.createBuffer(1,len,c.sampleRate),d=buf.getChannelData(0);
  let last=0;for(let i=0;i<len;i++){const w=Math.random()*2-1;if(fc.noise==='rain')d[i]=w*.25+(Math.random()<.0008?w*.7:0);else{last=(last+.02*w)/1.02;d[i]=last*3.5}}
  const src=c.createBufferSource();src.buffer=buf;src.loop=true;
  const filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=fc.noise==='rain'?5000:fc.noise==='waves'?900:500;
  const swell=c.createGain(),out=c.createGain();out.gain.value=fc.level/100;
  src.connect(filter).connect(swell).connect(out).connect(c.destination);src.start();
  const nodes=[src];
  if(fc.noise==='waves'){swell.gain.value=.6;const lfo=c.createOscillator(),depth=c.createGain();lfo.frequency.value=.11;depth.gain.value=.4;lfo.connect(depth).connect(swell.gain);lfo.start();nodes.push(lfo)}
  noise={out,nodes};
 }catch{toast('Este navegador no permite generar el sonido de fondo.')}
}
function openFocus(){
 if(!focusBox.hidden)return;
 closeFull();setMenu(false);$('#nex').hidden=true;
 focusBox.hidden=false;document.body.classList.add('focus');$('#f-ctrl').append(controls);
 $('#f-work').value=fc.work;$('#f-rest').value=fc.rest;$('#f-pause').checked=fc.pause;$('#f-noise').value=fc.noise;$('#f-level').value=fc.level;$('#f-goal').value=store.get('nexplay-goal')||'';
 [...document.body.children].forEach(el=>{if(!['focus','toast','dlg','ytbox','vbox'].includes(el.id)&&el.tagName!=='SCRIPT')el.inert=true});
 startNoise();paintFocus();clockTimer=setInterval(paintFocus,500);
}
function closeFocus(){
 if(focusBox.hidden)return;
 if(pomo.end){pomo.left=Math.max(1,Math.ceil((pomo.end-Date.now())/1000));pomo.end=0}
 clearInterval(clockTimer);stopNoise();resumeAfterRest=false;
 focusBox.hidden=true;document.body.classList.remove('focus');$('footer').insertBefore(controls,volume);
 [...document.body.children].forEach(el=>el.inert=false);
}
$('#f-exit').onclick=closeFocus;
$('#f-go').onclick=()=>{if(pomo.end){pomo.left=Math.max(1,Math.ceil((pomo.end-Date.now())/1000));pomo.end=0}else{pomo.end=Date.now()+pomo.left*1000;if(graph||soundsOn)audioCtx()}paintFocus()};
$('#f-skip').onclick=()=>nextPhase(false);
$('#f-reset').onclick=()=>{pomo={phase:'work',left:0,end:0,rounds:0};pomo.left=phaseSec();paintFocus()};
$('#f-music').onclick=()=>{
 const list=moodSongs('concentrar'),pick=list.length?list:songs.filter(s=>!s.video);
 if(!pick.length)return toast('Tu biblioteca está vacía. Añade música y vuelve a pedirme.');
 const ids=shuffled(pick).map(s=>s.id);play(ids[0],ids);
 if(!list.length)toast('No hay canciones marcadas para concentrarte: va una mezcla.');
};
focusBox.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='f-work'||el.id==='f-rest'){const k=el.id.slice(2);fc[k]=el.value=minutes(el.value,k==='work'?25:5);if(!pomo.end&&(pomo.phase==='work')===(k==='work'))pomo.left=phaseSec();paintFocus()}
 else if(el.id==='f-pause')fc.pause=el.checked;
 else if(el.id==='f-noise'){fc.noise=el.value;startNoise()}
 else if(el.id==='f-goal')store.set('nexplay-goal',el.value);
 saveFocus();
});
$('#f-level').oninput=e=>{fc.level=+e.target.value;if(noise)noise.out.gain.value=fc.level/100;saveFocus()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dlg.open)closeFocus()});
document.addEventListener('click',e=>{if(e.target.closest('[data-focus]')){setMenu(false);openFocus()}});

/* ========== 2.1.0: favoritos, cola de reproducción y transición suave ========== */

/* ---------- favoritos ---------- */
const heartBtn=(s,cls='btn')=>`<button class="${cls} fav${s.fav?' on':''}" data-fav="${s.id}" aria-pressed="${!!s.fav}" aria-label="${s.fav?'Quitar de favoritos':'Añadir a favoritos'}" title="${s.fav?'Quitar de favoritos':'Añadir a favoritos'}">${ic(s.fav?'heartfull':'heart')}</button>`;
const favSongs=()=>songs.filter(s=>s.fav).sort((a,b)=>b.fav-a.fav);
async function toggleFav(id){
 const s=songs.find(x=>x.id===id);if(!s)return;
 if(s.fav)delete s.fav;else s.fav=Date.now();
 renderRows();renderNow();await save('songs',s);
}

/* ---------- cola de reproducción ---------- */
let unshuffled=null;
function setQueue(ids,first){
 queue=[...new Set(ids)];
 unshuffled=shuffle?[...queue]:null;
 if(shuffle)queue=[first,...shuffled(queue.filter(x=>x!==first))];
}
function setShuffle(){
 if(shuffle){unshuffled=[...queue];if(queue.includes(current))queue=[current,...shuffled(queue.filter(x=>x!==current))];else queue=shuffled(queue)}
 else if(unshuffled){const now=new Set(queue);queue=[...unshuffled.filter(x=>now.has(x)),...queue.filter(x=>!unshuffled.includes(x))];unshuffled=null}
 if(view.type==='queue')renderQueue();
}
function enqueue(ids,asNext){
 if(!current){if(ids.length)play(ids[0],ids);return}
 ids=ids.filter(x=>x!==current);if(!ids.length)return toast('Esa canción ya está sonando.');
 queue=queue.filter(x=>!ids.includes(x));
 let i=queue.indexOf(current);if(i<0){queue.unshift(current);i=0}
 asNext?queue.splice(i+1,0,...ids):queue.push(...ids);
 toast(asNext?'Sonará después.':'Añadida a la cola.');
 if(view.type==='queue')renderQueue();
}
const upcoming=()=>queue.slice(queue.indexOf(current)+1).map(id=>songs.find(s=>s.id===id)).filter(Boolean);
function renderQueue(){
 const now=songs.find(s=>s.id===current),l=upcoming(),shown=l.slice(0,100);
 const row=(s,i)=>`<div class="qrow${s.id===current?' playing':''}">${coverHTML(s.cover,s.yt?'▶':ic('song'))}<button class="qname" data-q="play" data-id="${s.id}" translate="no"><span class="title">${esc(s.title)}</span><span class="sub">${esc(artistsOf(s).join(', '))}</span></button>${s.id===current?'':`<button class="btn" data-q="up" data-id="${s.id}" aria-label="Subir"${i?'':' disabled'}>▲</button><button class="btn" data-q="down" data-id="${s.id}" aria-label="Bajar"${i<l.length-1?'':' disabled'}>▼</button><button class="btn" data-q="out" data-id="${s.id}" aria-label="Quitar de la cola">✕</button>`}</div>`;
 $('#main').innerHTML=`<div class="head"><h2>Cola</h2>${l.length?'<button class="btn" data-q="clear">Vaciar cola</button>':''}</div>`+
 (now?`<h3 class="sec">Sonando ahora</h3>${row(now,0)}<h3 class="sec">A continuación</h3>${shown.length?shown.map(row).join(''):'<p class="note">No hay más canciones en la cola.</p>'}${l.length>100?`<p class="note">Y ${l.length-100} más.</p>`:''}${repeat===1&&queue.length>1?'<p class="note">Al terminar, la cola vuelve a empezar.</p>':''}`
 :'<div class="empty"><b>La cola está vacía</b>Pon una canción y aquí verás lo que sigue.</div>');
}
$('#main').addEventListener('click',e=>{
 const b=e.target.closest('[data-q]');if(!b)return;
 const{q,id}=b.dataset,i=queue.indexOf(id),first=queue.indexOf(current)+1;
 if(q==='play')return id===current?toggle():play(id);
 if(q==='clear')queue=current?queue.slice(0,first):[];
 if(q==='out')queue.splice(i,1);
 if(q==='up'&&i>first)moveItem(queue,i,i-1);
 if(q==='down')moveItem(queue,i,i+1);
 renderQueue();
});
/* fase de captura: la pantalla completa frena sus clics antes de que lleguen al documento */
document.addEventListener('click',e=>{
 const f=e.target.closest('[data-fav]');if(f){toggleFav(f.dataset.fav);return}
 if(e.target.closest('[data-queue]'))go({type:'queue'});
},true);

/* ---------- transición suave ---------- */
let fadeSec=+store.get('nexplay-fade')||0,fade=null,handover=false,ghost=null,ghostWired=false;
/* en iPhone y iPad el volumen de un audio no se puede cambiar desde la página */
const canFade=(()=>{const a=new Audio();a.volume=.5;return a.volume===.5})();
const userVolume=()=>$('#vol').value/100;
function nextId(){
 const i=queue.indexOf(current);if(i<0||queue.length<2)return null;
 return i===queue.length-1?(repeat===1?queue[0]:null):queue[i+1];
}
function endFade(){
 if(!fade||handover)return;
 clearInterval(fade.timer);URL.revokeObjectURL(fade.old);ghost.pause();ghost.removeAttribute('src');ghost.load();
 audio.volume=userVolume();fade=null;
}
/* un segundo reproductor, preparado unos segundos antes, termina la canción que sale */
function prepareGhost(){
 if(ghost?.dataset.from===audio.src)return;
 ghost||=new Audio();ghost.preload='auto';ghost.dataset.from=audio.src;
 if(audio.crossOrigin)ghost.crossOrigin=audio.crossOrigin;else ghost.removeAttribute('crossorigin');
 if(graph&&!ghostWired){actx.createMediaElementSource(ghost).connect(graph.pre);ghostWired=true}
 ghost.src=audio.src;
}
async function crossfade(seconds){
 const from=audio.src;
 ghost.currentTime=audio.currentTime;ghost.volume=audio.volume;ghost.playbackRate=rate;
 try{await ghost.play()}catch{return}
 if(audio.src!==from||audio.paused){ghost.pause();return}
 /* la dirección del archivo que sale se libera al terminar la mezcla, no al cambiar de canción */
 const old=url;url=null;
 fade={old,start:Date.now(),timer:0};
 handover=true;audio.volume=0;next(true);handover=false;
 fade.timer=setInterval(()=>{
  const k=Math.min(1,(Date.now()-fade.start)/(seconds*1000)),v=userVolume();
  audio.volume=v*Math.sin(k*Math.PI/2);ghost.volume=v*Math.cos(k*Math.PI/2);
  if(k>=1)endFade();
 },50);
}
let starting=false;
audio.addEventListener('timeupdate',async()=>{
 if(!fadeSec||!canFade||fade||starting||audio.paused||repeat===2||sleep.song)return;
 const d=audio.duration,left=(d-audio.currentTime)/rate,s=songs.find(x=>x.id===current),n=songs.find(x=>x.id===nextId());
 /* no se mezclan videos ni canciones muy cortas */
 if(!isFinite(d)||d<fadeSec*3||!s||!n||s.video||s.yt||n.video||n.yt||left>fadeSec+4||left<1)return;
 prepareGhost();
 if(left<=fadeSec&&ghost.readyState>=2){starting=true;await crossfade(left);starting=false}
});
function fadeSetting(){
 return canFade?`<label>Transición entre canciones<select data-cfg="fade">${[[0,'Apagada'],[3,'3 segundos'],[6,'6 segundos'],[10,'10 segundos']].map(([v,t])=>`<option value="${v}"${fadeSec===v?' selected':''}>${t}</option>`).join('')}</select></label>`
 :'<p class="note">La transición entre canciones no está disponible en iPhone ni iPad.</p>';
}
$('#main').addEventListener('change',e=>{if(e.target.dataset.cfg==='fade'){fadeSec=+e.target.value;store.set('nexplay-fade',fadeSec);if(!fadeSec)endFade()}});

/* ========== 2.2.0: actualizaciones automáticas y cuenta dentro del archivo .nexplay ========== */

/* ---------- actualizaciones automáticas ----------
   Solo cuando NexPlay está publicado en una web: se mira el app.js del servidor y, si es más nuevo, se recarga.
   Abierto con doble clic no puede cambiar sus propios archivos: ahí sigue el aviso de releases. */
const hosted=location.protocol.startsWith('http');
let autoUp=store.get('nexplay-auto')!=='0',pending=null,lastLook=0;
async function lookForUpdate(){
 if(!hosted)return false;
 lastLook=Date.now();
 try{
  const text=await(await fetch('app.js?v='+lastLook,{cache:'no-store'})).text();
  const m=text.match(/^const VERSION='([^']+)',BUILD_DATE='([^']+)';/m);if(!m)return false;
  const[,version,date]=m,d=compareKeys(versionKey(version,/beta/i.test(version)),versionKey(VERSION,/beta/i.test(VERSION)));
  if(/beta/i.test(version)&&!betaOn&&!/beta/i.test(VERSION)){pending=null;return false}
  pending=d>0||(d===0&&Date.parse(date)>Date.parse(BUILD_DATE))?{version,date}:null;
 }catch{return false}
 if(pending){renderSide();applyUpdate()}
 return !!pending;
}
/* nunca se recarga en medio de algo: música, ventanas, concentración, primer uso o escribiendo */
const busy=()=>playing||dlg.open||!$('#focus').hidden||!$('#nex').hidden||!!document.querySelector('#gate:not(.out) form, #gate[data-step=songs]:not(.out)')
 ||!!document.activeElement?.matches('input:not([type=checkbox]):not([type=range]),textarea');
async function applyUpdate(force){
 if(!pending||(!force&&(!autoUp||busy())))return;
 let tried=null;try{tried=sessionStorage.getItem('nexplay-tried')}catch{}
 if(!force&&tried===pending.date)return; /* si al recargar sigue igual, no se insiste */
 try{sessionStorage.setItem('nexplay-tried',pending.date)}catch{}
 try{await Promise.all(['./','index.html','styles.css','app.js','sw.js','manifest.webmanifest'].map(f=>fetch(f,{cache:'reload'})));
  await(await navigator.serviceWorker?.getRegistration())?.update()}catch{if(force)toast('No pude descargar la actualización. Revisa tu internet.');return}
 toast('Actualizando NexPlay…');saveStats();setTimeout(()=>location.reload(),900);
}
setTimeout(lookForUpdate,4000);
setInterval(()=>{if(pending)applyUpdate();else if(Date.now()-lastLook>30*60000)lookForUpdate()},20000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-lastLook>60000)lookForUpdate()});
function autoSetting(){
 return hosted?`<label class="switch"><input type="checkbox" data-cfg="auto"${autoUp?' checked':''}> <span>Actualizaciones automáticas</span></label><p class="note">NexPlay se actualiza solo cuando no está sonando música.</p>`
 :'<p class="note">Las actualizaciones automáticas necesitan abrir NexPlay desde una dirección web, no con doble clic.</p>';
}
$('#main').addEventListener('change',e=>{if(e.target.dataset.cfg==='auto'){autoUp=e.target.checked;store.set('nexplay-auto',autoUp?'1':'0');if(autoUp)applyUpdate()}});

/* ---------- cuenta y contraseñas dentro del .nexplay (cifradas con tu contraseña) ---------- */
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0));
async function vaultKey(pass,salt){
 const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function sealVault(pass){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const secret={name:account.name,nd:sources.nd,drive:sources.drive};
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await vaultKey(pass,salt),new TextEncoder().encode(JSON.stringify(secret)));
 return{v:1,salt:b64(salt),iv:b64(iv),data:b64(data)};
}
async function openVault(vault,pass){
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(vault.iv)},await vaultKey(pass,unb64(vault.salt)),unb64(vault.data));
 return JSON.parse(new TextDecoder().decode(data));
}
async function readVault(file){
 try{
  const head=new Uint8Array(await file.slice(0,12).arrayBuffer());if(txt(head.subarray(0,8))!==MAGIC)return null;
  const v=JSON.parse(await file.slice(12,12+view32(head,8,true)).text()).vault;
  return v&&v.v===1&&[v.salt,v.iv,v.data].every(x=>typeof x==='string')?v:null;
 }catch{return null}
}
/* deja en este dispositivo la cuenta y las conexiones que venían en el archivo */
async function adopt(secret,pass){
 const salt=hex(crypto.getRandomValues(new Uint8Array(16))),alg='pbkdf2';
 account={name:str(secret.name).slice(0,30)||'NexPlay',salt,alg,hash:await passHash(pass,salt,alg),ready:true};
 await saveAccount();
 const n=secret.nd;
 if(!sources.nd&&n&&/^https?:\/\//i.test(n.url)&&[n.user,n.salt,n.token].every(x=>typeof x==='string'))sources.nd={url:n.url,user:n.user,salt:n.salt,token:n.token};
 if(!sources.drive.client&&typeof secret.drive?.client==='string')sources.drive.client=secret.drive.client;
 await persistSources();
}
function saveDialog(){
 if(!account||!crypto.subtle)return exportLibrary();
 checkedDialog(`<h3>Guardar todo</h3><label class="betabox"><input type="checkbox" id="vk"> <span>Incluir mi cuenta y mis contraseñas</span></label>
 <p class="hint">Van cifradas con tu contraseña de NexPlay (incluye la conexión con Navidrome). Si alguien consigue el archivo y tu contraseña es corta, podría adivinarla: usa una larga.</p>
 <label for="vp">Contraseña (solo si marcas la casilla)</label><input type="password" id="vp" autocomplete="current-password"><p class="err" role="alert"></p>${acts('Guardar')}`,async()=>{
  if(!$('#vk').checked){exportLibrary();return}
  const pass=$('#vp').value;
  if(await passHash(pass,account.salt,account.alg)!==account.hash)return'Contraseña incorrecta.';
  exportLibrary(await sealVault(pass));
 });
}
sourceActions['backup-save']=saveDialog;
async function loadBackup(file){
 const vault=await readVault(file);
 if(!await importLibrary(file)||!vault||!crypto.subtle)return;
 checkedDialog(`<h3>Vincular cuenta</h3><p>Este archivo trae una cuenta. Si escribes su contraseña, este dispositivo usará ese nombre, esa contraseña y sus conexiones.</p><label for="vp">Contraseña del archivo</label><input type="password" id="vp" required autocomplete="current-password"><p class="err" role="alert"></p>${acts('Vincular')}`,async()=>{
  const pass=$('#vp').value;let secret;
  try{secret=await openVault(vault,pass)}catch{return'Contraseña incorrecta.'}
  await adopt(secret,pass);toast('Cuenta vinculada.');if(sources.nd)ndSync();refresh();
 });
}
/* en un dispositivo nuevo: entrar directo con el archivo, sin crear otra cuenta */
function linkStep(file,vault){
 screen('link',`<h2>Vincular tu cuenta</h2><p>Escribe la contraseña de la cuenta guardada en el archivo.</p>
 <form><label>Contraseña<input name="pass" type="password" required autocomplete="current-password"></label>
 <p class="err" role="alert"></p><button class="go" style="width:100%">Entrar</button></form><button class="quiet" data-g="back">Volver</button>`);
 const f=gate.querySelector('.box:not(.ghost) form'),err=f.querySelector('.err');
 gate.querySelector('.box:not(.ghost) [data-g=back]').onclick=signup;
 f.onsubmit=async e=>{e.preventDefault();
  const pass=f.pass.value,go=f.querySelector('.go');let secret;
  go.disabled=true;err.textContent='';
  try{secret=await openVault(vault,pass)}catch{go.disabled=false;f.pass.value='';return err.textContent='Contraseña incorrecta.'}
  if(!await importLibrary(file)){go.disabled=false;return err.textContent='No pude leer el archivo de guardado.'}
  await adopt(secret,pass);closeGate();if(sources.nd)ndSync();
 };
}
function offerLink(){
 if(!crypto.subtle)return;
 const box=gate.querySelector('.box:not(.ghost)');
 box.insertAdjacentHTML('beforeend','<button class="quiet" data-g="link">Ya tengo un archivo .nexplay</button><input type="file" accept=".nexplay" hidden><p class="err" role="alert"></p>');
 const input=box.querySelector('input[type=file]'),err=box.lastElementChild;
 box.querySelector('[data-g=link]').onclick=()=>input.click();
 input.onchange=async()=>{
  const file=input.files[0];input.value='';if(!file)return;
  const vault=await readVault(file);
  if(vault)linkStep(file,vault);else err.textContent='Ese archivo no incluye una cuenta. Créala y luego cárgalo desde «Conectar y guardar».';
 };
}

/* ---------- eventos ---------- */
function setTheme(t){document.documentElement.dataset.theme=t;store.set('theme',t)}
function animateIn(){const m=$('#main');m.querySelectorAll('.row,.tile').forEach((el,i)=>el.style.setProperty('--i',Math.min(i,12)));m.classList.add('enter');clearTimeout(m._a);m._a=setTimeout(()=>m.classList.remove('enter'),900)}
function go(v){closeFull();closeFocus();view=v;query='';selected.clear();render();$('#main').scrollTop=0;animateIn()}
document.addEventListener('click',e=>{
 if(e.target.closest('dialog,footer'))return;
 const t=e.target.closest('[data-mood],[data-album],[data-view],[data-list],[data-artist],[data-act]');if(!t)return;
 const d=t.dataset,id=t.closest('.row')?.dataset.id;
 if(d.mood)return go({type:'mood',mood:d.mood});
 if(d.album!==undefined)return go({type:'album',key:d.album});
 if(d.view)return go({type:d.view});
 if(d.list)return go({type:'list',id:d.list});
 if(d.artist!==undefined)return artistMenu(d.artist);
 ({add:()=>$('#files').click(),folder:()=>$('#folder').click(),youtube:youtubeDialog,newlist:()=>listDialog(),editlist:()=>listDialog(lists.find(x=>x.id===view.id)),addto:pickSongs,
  theme:()=>{const t=document.documentElement.dataset.theme==='dark'?'light':'dark';custom=null;setTheme(t);applyTheme();persist();render()},
  playsong:()=>play(id,visible().map(s=>s.id)),edit:()=>editSong(id),
  'sel-list':selToList,'sel-next':()=>{enqueue([...selected],true);selected.clear();renderRows()},'sel-queue':()=>{enqueue([...selected],false);selected.clear();renderRows()},'sel-artist':selArtist,'sel-album':selAlbum,'sel-mood':selMood,moodplay:()=>toast(playMood(view.mood)),autoorder:autoOrder,rescan,move:()=>moveSong(id,+d.dir),amove:()=>moveAlbum(d.key,+d.dir),'sel-del':()=>confirmDelete([...selected]),'sel-clear':()=>{selected.clear();renderRows()},
  'sel-out':async()=>{const p=lists.find(x=>x.id===view.id);p.songs=p.songs.filter(x=>!selected.has(x));selected.clear();await save('lists',p);render()}
 })[d.act]?.();
 flowActions[d.act]?.(d);
 if(d.act==='install')install();
 if(d.act==='update')pending?applyUpdate(true):updatesPanel();
 if(d.act==='lock')lock();
 if(d.act==='delaccount')deleteAccountDialog();
 sourceActions[d.act]?.();
 themeActions[d.act]?.(d.act==='th-preset'?+d.i:d.i);
});
$('#main').addEventListener('change',e=>{const id=e.target.closest('.row')?.dataset.id;if(id){e.target.checked?selected.add(id):selected.delete(id);renderRows()}});
$('#main').addEventListener('input',e=>{if(e.target.id==='search'){query=e.target.value;selected.clear();renderRows()}});
$('#folder').onchange=async e=>{
 const groups=new Map();
 for(const f of e.target.files){const root=f.webkitRelativePath.split('/')[0]||'Mi carpeta';if(!f.name.startsWith('.'))(groups.get(root)||groups.set(root,[]).get(root)).push(f)}
 e.target.value='';await addFolders([...groups].map(([name,files])=>({name,files})));
};
$('#vclose').onclick=()=>{audio.pause();$('#vbox').classList.add('off')};
audio.addEventListener('play',()=>{if(songs.find(s=>s.id===current)?.video)$('#vbox').classList.remove('off')});
pick('#backup',f=>loadBackup(f));pick('#applexml',importAppleXML);
$('#main').addEventListener('change',e=>{if(e.target.id==='asort'){albumSort=e.target.value;store.set('albumSort',albumSort);renderAlbums()}});
/* arrastrar para acomodar */
let dragged=null;
$('#main').addEventListener('dragstart',e=>{const el=e.target.closest?.('[data-drag]');if(el){dragged=el.dataset.drag;e.dataTransfer.setData('text/plain',dragged)}});
$('#main').addEventListener('dragover',e=>{if(dragged!==null&&e.target.closest('[data-drag]'))e.preventDefault()});
$('#main').addEventListener('drop',e=>{const el=e.target.closest('[data-drag]');if(dragged===null||!el)return;e.preventDefault();e.stopPropagation();const from=dragged;dragged=null;view.type==='albums'?moveAlbum(from,el.dataset.drag):moveSong(from,el.dataset.drag)});
$('#main').addEventListener('dragend',()=>dragged=null);
$('#files').onchange=async e=>{const f=[...e.target.files];e.target.value='';await addFiles(f);countSongs()};
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();document.body.classList.add('drag')}});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drag')});
document.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('drag'); if(dlg.open||(gate.isConnected&&gate.dataset.step!=='songs'))return;
 const items=[...e.dataTransfer.items].filter(i=>i.kind==='file').map(i=>({entry:i.webkitGetAsEntry?.(),file:i.getAsFile()}));
 if(items.some(i=>i.entry?.isDirectory))dropped(items.map(i=>i.entry).filter(Boolean),items.filter(i=>!i.entry?.isDirectory).map(i=>i.file).filter(Boolean));
 else if(e.dataTransfer.files.length)addFiles(e.dataTransfer.files).then(countSongs)});
document.addEventListener('keydown',e=>{if(e.code==='Space'&&!gate.isConnected&&!dlg.open&&!e.target.closest('input,textarea,select,button,video')){e.preventDefault();toggle()}});

(async()=>{
 setTheme(store.get('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
 db=await openDB();
 if(db){songs=(await tx('songs','readonly',s=>s.getAll())).sort((a,b)=>a.added-b.added);lists=await tx('lists','readonly',s=>s.getAll())}
 else toast('Este navegador no permite guardar: la biblioteca se perderá al cerrar.');
 const saved=db&&await tx('blobs','readonly',s=>s.get('themes')).catch(()=>null);
 if(saved){custom=saved.active||null;myThemes=saved.mine||[];applyTheme()}
 sources=(db&&await tx('blobs','readonly',s=>s.get('sources')).catch(()=>null))||sources;
 stats=(db&&await tx('blobs','readonly',s=>s.get('stats')).catch(()=>null))||{};
 refresh();await startGate();
})();
