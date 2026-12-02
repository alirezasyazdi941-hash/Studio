const SHELL='ps-shell-v1', CDN='ps-cdn-v1';
const ASSETS=['./','index.html','app.js','zip.js','build.js','manifest.json','icon.svg'];
const BASE=new URL('./',self.location).pathname, RUN=BASE+'run/';
self.addEventListener('install',e=>e.waitUntil(caches.open(SHELL).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open('pocketstudio',1);
 r.onupgradeneeded=()=>{r.result.createObjectStore('projects',{keyPath:'id'});r.result.createObjectStore('files',{keyPath:['pid','path']})};
 r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
async function getFile(pid,path){const db=await idb();return new Promise(res=>{const r=db.transaction('files').objectStore('files').get([pid,path]);
 r.onsuccess=()=>{db.close();res(r.result)};r.onerror=()=>{db.close();res(null)}})}
const MIME={html:'text/html',htm:'text/html',js:'text/javascript',mjs:'text/javascript',cjs:'text/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',ico:'image/x-icon',wasm:'application/wasm',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',mp3:'audio/mpeg',mp4:'video/mp4',webmanifest:'application/manifest+json',txt:'text/plain',md:'text/plain',xml:'application/xml',pdf:'application/pdf'};
const HOOK=`<script>(()=>{const s=(l,a)=>{try{parent.postMessage({ps:1,l,t:a.map(x=>{if(x instanceof Error)return x.stack||x.message;if(typeof x==='object')try{return JSON.stringify(x)}catch{}return String(x)}).join(' ')},location.origin)}catch{}};
for(const l of['log','info','warn','error','debug']){const o=console[l];console[l]=(...a)=>{s(l,a);o.apply(console,a)}}
addEventListener('error',e=>s('error',[e.message?e.message+' ('+(e.filename||'').split('/').pop()+':'+e.lineno+')':'بارگذاری ناموفق: '+(e.target.src||e.target.href)]),true);
addEventListener('unhandledrejection',e=>s('error',[e.reason]))})()<\/script>`;
async function serve(pid,path){
 try{path=decodeURIComponent(path)}catch{}
 if(!path||path.endsWith('/'))path+='index.html';
 let f=await getFile(pid,path)||await getFile(pid,path+'/index.html');
 if(!f&&!/\.[a-z0-9]+$/i.test(path))f=await getFile(pid,'index.html');
 if(!f)return new Response('404: '+path,{status:404});
 const ext=f.path.split('.').pop().toLowerCase(), type=MIME[ext]||'application/octet-stream';
 let body=f.data;
 if(type==='text/html'){let h=new TextDecoder().decode(body);
  const root=RUN+encodeURIComponent(pid)+'/';
  h=h.replace(/(\s(?:src|href)=["'])\/(?!\/)/g,'$1'+root);
  h=/<head[^>]*>/i.test(h)?h.replace(/<head[^>]*>/i,m=>m+HOOK):HOOK+h;body=h}
 return new Response(body,{headers:{'Content-Type':type+(/text|json|svg|xml/.test(type)?';charset=utf-8':''),'Cache-Control':'no-store'}})}
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const u=new URL(e.request.url);
 if(u.origin!==location.origin){
  if(/(^|\.)(esm\.sh|cdn\.jsdelivr\.net|unpkg\.com)$/.test(u.hostname))
   e.respondWith(caches.open(CDN).then(async c=>await c.match(e.request)||fetch(e.request).then(r=>{if(r.ok)c.put(e.request,r.clone());return r})));
  return}
 if(u.pathname.startsWith(RUN)){const rest=u.pathname.slice(RUN.length),i=rest.indexOf('/');
  e.respondWith(serve(decodeURIComponent(rest.slice(0,i)),rest.slice(i+1)));return}
 e.respondWith((async()=>{
  const c=e.clientId&&await self.clients.get(e.clientId);
  if(c){const p=new URL(c.url).pathname;
   if(p.startsWith(RUN)){const pid=decodeURIComponent(p.slice(RUN.length).split('/')[0]);
    return serve(pid,u.pathname.startsWith(BASE)?u.pathname.slice(BASE.length):u.pathname.slice(1))}}
  try{const r=await fetch(e.request);if(r.ok&&u.pathname.startsWith(BASE)){const s=await caches.open(SHELL);s.put(e.request,r.clone())}return r}
  catch{return await caches.match(e.request,{ignoreSearch:true})||Response.error()}
 })())});
