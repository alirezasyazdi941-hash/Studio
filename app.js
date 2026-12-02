import{unzip,zip}from'./zip.js';import{plan}from'./build.js';
const $=s=>document.querySelector(s),dec=new TextDecoder(),enc=s=>new TextEncoder().encode(s).buffer;
let db,project=null,file=null,timer,dirty=false;
const open=()=>new Promise((res,rej)=>{const r=indexedDB.open('pocketstudio',1);
 r.onupgradeneeded=()=>{r.result.createObjectStore('projects',{keyPath:'id'});r.result.createObjectStore('files',{keyPath:['pid','path']})};
 r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const tx=(store,mode,fn)=>new Promise((res,rej)=>{const t=db.transaction(store,mode),r=fn(t.objectStore(store));t.oncomplete=()=>res(r?.result);t.onerror=t.onabort=()=>rej(t.error)});
const range=pid=>IDBKeyRange.bound([pid,''],[pid,[]]);
const files=pid=>tx('files','readonly',s=>s.getAll(range(pid)));
const put=(pid,list)=>tx('files','readwrite',s=>{for(const f of list)s.put({pid,path:f.path,data:f.data})});
const wipe=pid=>tx('files','readwrite',s=>{s.delete(range(pid))});
const el=(tag,text,on,cls)=>{const e=document.createElement(tag);e.textContent=text;if(on)e.onclick=on;if(cls)e.className=cls;return e};
const toast=m=>{$('#toast').textContent=m;$('#toast').hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>$('#toast').hidden=true,3500)};
const fail=e=>{console.error(e);toast(e?.name==='QuotaExceededError'?'فضای ذخیره‌سازی پر است':e.message||String(e))};
const safe=fn=>async(...a)=>{try{await fn(...a)}catch(e){fail(e)}};
function view(v){for(const s of document.querySelectorAll('.view'))s.hidden=s.id!==v;$('#tabs').hidden=!project;$('#back').hidden=!project;
 for(const b of $('#tabs').children)b.classList.toggle('on',b.dataset.v===v);if(!project)$('#title').textContent='Pocket Studio'}
async function create(name,list){if(!list.length)throw Error('فایلی برای وارد کردن نیست');const p={id:crypto.randomUUID(),name,updated:Date.now()};
 await put(p.id,list);await tx('projects','readwrite',s=>s.put(p));await openProject(p)}
async function home(){await save();project=file=null;$('#frame').src='about:blank';view('home');
 const all=(await tx('projects','readonly',s=>s.getAll())).sort((a,b)=>b.updated-a.updated),ul=$('#projects');ul.replaceChildren();
 if(!all.length)ul.append(el('li','هنوز پروژه‌ای ندارید. یک ZIP وارد کنید یا پروژه جدید بسازید.',null,'empty'));
 for(const p of all){const li=document.createElement('li');li.append(el('button',p.name,safe(()=>openProject(p)),'grow'),
  el('button','حذف',safe(async()=>{if(!confirm('حذف «'+p.name+'»؟'))return;await wipe(p.id);await wipe(p.id+'~build');await tx('projects','readwrite',s=>s.delete(p.id));await home()}),'danger'));ul.append(li)}}
async function openProject(p){await save();project=p;file=null;$('#title').textContent=p.name;$('#code').value='';$('#logs').replaceChildren();await tree();view('files')}
async function tree(){const list=await files(project.id),ul=$('#tree');ul.replaceChildren();
 for(const f of list){const li=document.createElement('li');li.append(el('button',f.path,safe(()=>edit(f.path)),'grow path'),
  el('button','⋯',safe(async()=>{const n=prompt('نام جدید (خالی = حذف فایل)',f.path);if(n===null||n===f.path)return;
   if(!n&&!confirm('حذف '+f.path+'؟'))return;if(n&&list.some(x=>x.path===n))throw Error('این نام وجود دارد');
   await save();if(n)await put(project.id,[{path:n,data:(await tx('files','readonly',s=>s.get([project.id,f.path]))).data}]);
   await tx('files','readwrite',s=>s.delete([project.id,f.path]));if(file===f.path)file=null;await tree()})));ul.append(li)}}
async function edit(path){await save();const f=await tx('files','readonly',s=>s.get([project.id,path]));
 const u=new Uint8Array(f.data);if(u.subarray(0,4000).includes(0))return toast('فایل باینری قابل ویرایش نیست');
 if(u.length>1.5e6)return toast('فایل برای ویرایش خیلی بزرگ است');
 file=path;$('#code').value=dec.decode(u);$('#fname').textContent=path;$('#fmt').hidden=!path.endsWith('.json');view('editor');lines()}
async function save(){clearTimeout(timer);if(!dirty||!project||!file)return;dirty=false;
 await put(project.id,[{path:file,data:enc($('#code').value)}]);project.updated=Date.now();await tx('projects','readwrite',s=>s.put(project))}
function lines(){const n=$('#code').value.split('\n').length;$('#gutter').textContent=Array.from({length:n},(_,i)=>i+1).join('\n');$('#gutter').scrollTop=$('#code').scrollTop}
function changed(){dirty=true;lines();clearTimeout(timer);timer=setTimeout(safe(save),500)}
function log(l,t){const d=el('div',t,null,l);$('#logs').append(d);if($('#logs').children.length>500)$('#logs').firstChild.remove();if(l==='error')$('#tabs [data-v=console]').classList.add('err')}
async function run(){await save();$('#frame').src='about:blank';$('#logs').replaceChildren();$('#tabs [data-v=console]').classList.remove('err');view('preview');$('#kind').textContent='در حال آماده‌سازی…';
 try{if(!navigator.serviceWorker?.controller)throw Error('سرویس ورکر فعال نیست؛ صفحه را دوباره بارگذاری کنید (آدرس باید HTTPS باشد).');
  const list=await files(project.id),r=await plan(list);let pid=project.id,path=r.open;
  if(r.out){pid+='~build';await wipe(pid);await put(pid,r.out);path='index.html'}
  $('#frame').src='run/'+encodeURIComponent(pid)+'/'+path.split('/').map(encodeURIComponent).join('/');$('#kind').textContent=r.kind}
 catch(e){$('#kind').textContent='خطا';log('error',e.errors?e.errors.map(x=>x.text+(x.location?' — '+x.location.file+':'+x.location.line:'')).join('\n'):e.message);view('console')}}
const page=b=>`<!doctype html>\n<html lang="fa" dir="rtl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<link rel="stylesheet" href="style.css">\n</head>\n<body>\n${b}\n<script src="script.js"></script>\n</body>\n</html>`;
const TPL={html:{'index.html':page('<h1>سلام</h1>'),'style.css':'body{font-family:system-ui;padding:24px}','script.js':"console.log('آماده')"},
 react:{'package.json':'{"dependencies":{"react":"18.3.1","react-dom":"18.3.1"}}','index.html':'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
 'src/main.tsx':"import {useState} from 'react'\nimport {createRoot} from 'react-dom/client'\n\nfunction App(){\n  const [n,setN]=useState(0)\n  return <button onClick={()=>setN(n+1)}>کلیک: {n}</button>\n}\ncreateRoot(document.getElementById('root')!).render(<App/>)\n"}};
const asFiles=o=>Object.entries(o).map(([path,s])=>({path,data:enc(s)}));
$('#import').onchange=safe(async e=>{const picked=[...e.target.files];e.target.value='';if(!picked.length)return;let list=[];
 for(const f of picked){const b=await f.arrayBuffer();if(/\.zip$/i.test(f.name))list.push(...await unzip(b));else list.push({path:f.name,data:b})}
 if(project){await save();const old=new Set((await files(project.id)).map(f=>f.path));if(list.some(f=>old.has(f.path))&&!confirm('فایل‌های همنام جایگزین شوند؟'))return;
  await put(project.id,list);file=null;await tree();view('files')}else await create(picked[0].name.replace(/\.[^.]+$/,''),list);toast(list.length+' فایل وارد شد')});
for(const b of document.querySelectorAll('[data-tpl]'))b.onclick=safe(async()=>{const n=prompt('نام پروژه','پروژه من');if(n)await create(n,asFiles(TPL[b.dataset.tpl]))});
$('#paste').onclick=()=>{$('#dlg').returnValue='';$('#dlg').showModal()};
$('#dlg').onclose=safe(async()=>{const s=$('#pasted').value;if($('#dlg').returnValue!=='ok'||!s.trim())return;$('#pasted').value='';
 const name=/^[\[{]/.test(s.trim())?'data.json':'index.html';await create('کد جدید',[{path:name,data:enc(s)}])});
$('#newfile').onclick=safe(async()=>{const n=prompt('مسیر فایل، مثل src/app.js');if(!n)return;if((await files(project.id)).some(f=>f.path===n))throw Error('این فایل وجود دارد');await put(project.id,[{path:n,data:new ArrayBuffer(0)}]);await tree();await edit(n)});
$('#export').onclick=safe(async()=>{await save();const f=new File([zip(await files(project.id))],project.name+'.zip',{type:'application/zip'});
 if(navigator.canShare?.({files:[f]}))return navigator.share({files:[f]}).catch(e=>{if(e.name!=='AbortError')throw e});
 const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9000)});
$('#fmt').onclick=safe(async()=>{$('#code').value=JSON.stringify(JSON.parse($('#code').value),null,2);changed()});
$('#code').oninput=changed;$('#code').onscroll=()=>$('#gutter').scrollTop=$('#code').scrollTop;
for(const k of ['⇥','<','>','/','{','}','(',')','[',']','=','"',"'",';',':','`','$']){const b=el('button',k);b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{const c=$('#code');c.setRangeText(k==='⇥'?'  ':k,c.selectionStart,c.selectionEnd,'end');changed()};$('#keys').append(b)}
for(const b of $('#tabs').children)b.onclick=safe(async()=>{const v=b.dataset.v;if(v==='preview')return run();if(v==='editor'&&!file)return toast('اول یک فایل انتخاب کنید');await save();if(v==='files')await tree();view(v)});
$('#back').onclick=safe(home);$('#rerun').onclick=safe(run);
addEventListener('message',e=>{if(e.origin===location.origin&&e.source===$('#frame').contentWindow&&e.data?.ps)log(e.data.l,e.data.t)});
addEventListener('pagehide',()=>save());document.addEventListener('visibilitychange',()=>{if(document.hidden)save()});
(async()=>{db=await open();await home();if('serviceWorker'in navigator){await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready}
 navigator.storage?.persist?.()})().catch(fail);
