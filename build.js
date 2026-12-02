// Decides how to run a project; bundles Vite/React/TS sources with esbuild-wasm
const V='0.24.2', CDN=`https://cdn.jsdelivr.net/npm/esbuild-wasm@${V}/`;
const dec=new TextDecoder(), enc=s=>new TextEncoder().encode(s).buffer;
let es;
async function esbuild(){if(!es)es=(async()=>{const m=await import(CDN+'esm/browser.min.js');await m.initialize({wasmURL:CDN+'esbuild.wasm'});return m})().catch(e=>{es=null;throw e});return es}
const norm=p=>{const o=[];for(const s of p.split('/')){if(s==='..')o.pop();else if(s&&s!=='.')o.push(s)}return o.join('/')};
const EXT=['','.tsx','.ts','.jsx','.js','.mjs','.json','/index.tsx','/index.ts','/index.jsx','/index.js'];
export async function plan(files){
 const map=new Map(files.map(f=>[f.path,f.data])),text=p=>map.has(p)?dec.decode(map.get(p)):'';
 let pkg={};try{pkg=JSON.parse(text('package.json')||'{}')}catch(e){throw Error('package.json خراب است: '+e.message)}
 const dist=files.map(f=>f.path).filter(p=>/^(dist|build|out)\/(.*\/)?index\.html$/.test(p)).sort((a,b)=>a.length-b.length)[0];
 if(dist){const root=dist.slice(0,-10);return{kind:'خروجی آماده '+root,out:files.filter(f=>f.path.startsWith(root)).map(f=>({path:f.path.slice(root.length),data:f.data}))}}
 const deps={...pkg.dependencies,...pkg.devDependencies};
 if(deps['@angular/core'])throw Error('سورس Angular در مرورگر آیفون بیلد نمی‌شود. روی کامپیوتر یا GitHub Actions دستور ng build را بزنید و پوشه dist را وارد کنید.');
 if(files.some(f=>/\.(vue|svelte|astro)$/.test(f.path)))throw Error('سورس Vue/Svelte/Astro هنوز پشتیبانی نمی‌شود؛ پوشه dist را وارد کنید.');
 const htmls=files.map(f=>f.path).filter(p=>/\.html?$/i.test(p)).sort((a,b)=>(b.endsWith('index.html')-a.endsWith('index.html'))||a.split('/').length-b.split('/').length);
 let html=htmls[0]?text(htmls[0]):'';
 const re=/<script\b[^>]*\bsrc=["']([^"']+\.(?:tsx?|jsx))["'][^>]*>\s*<\/script>/i, m=html.match(re);
 let entry=m&&norm(m[1].replace(/^\//,''));
 const bare=Object.keys(pkg.dependencies||{}).length&&html.match(/<script[^>]+src=["']\/?(src\/[^"']+)["']/i);
 if(!entry&&bare)entry=bare[1];
 if(!entry){const c=['src/main.tsx','src/main.jsx','src/index.tsx','src/index.jsx','main.tsx','App.tsx','App.jsx','src/main.ts'].find(p=>map.has(p));
  if(c&&(!html||!/<script/i.test(html)))entry=c}
 if(!entry){if(htmls[0])return{kind:'HTML ایستا',open:htmls[0]};
  if(pkg.dependencies?.express||map.has('server.js'))throw Error('پروژه سروری (Node) در Safari اجرا نمی‌شود.');
  const js=['index.js','script.js','main.js'].find(p=>map.has(p));
  if(js)return{kind:'JavaScript',out:[...files,{path:'index.html',data:enc(`<!doctype html><meta charset="utf-8"><body><script type="module" src="${js}"></script>`)}]};
  throw Error('فایل HTML یا نقطه ورود (src/main.tsx) پیدا نشد.')}
 const ver=n=>{const v=deps[n];return v&&/^[\^~]?\d/.test(v)?'@'+v.replace(/^[\^~]/,''):''};
 const url=spec=>{const a=spec.split('/'),n=a.splice(0,spec[0]==='@'?2:1).join('/'),sub=a.length?'/'+a.join('/'):'';
  const pins=['react','react-dom'].filter(x=>x!==n&&ver(x)).map(x=>x+ver(x));
  return`https://esm.sh/${n}${ver(n)}${sub}${pins.length?'?deps='+pins.join(','):''}`};
 const find=p=>{for(const e of EXT)if(map.has(p+e))return p+e;if(/\.js$/.test(p))for(const e of['.ts','.tsx'])if(map.has(p.slice(0,-3)+e))return p.slice(0,-3)+e};
 let tw=false;
 const plugin={name:'idb',setup(b){
  b.onResolve({filter:/.*/},a=>{
   if(a.kind==='entry-point')return{path:a.path,namespace:'v'};
   if(/^(https?:|data:)/.test(a.path))return{external:true};
   if(a.namespace==='remote')return{path:new URL(a.path,a.importer).href,namespace:'remote'};
   const[p0,q]=a.path.split('?');let p;
   if(p0.startsWith('.'))p=norm(a.importer.split('/').slice(0,-1).join('/')+'/'+p0);
   else if(p0.startsWith('/'))p=norm(p0);else if(p0.startsWith('@/'))p='src/'+p0.slice(2);
   else if(p0==='tailwindcss'&&a.kind==='import-rule'){tw=true;return{path:p0,namespace:'empty'}}
   else if(p0.endsWith('.css'))return{path:'https://cdn.jsdelivr.net/npm/'+p0,namespace:'remote'};
   else if(a.kind==='url-token')return{external:true};
   else return{path:url(p0),external:true};
   const f=find(p)||(p0.startsWith('/')&&find('public/'+p));
   if(!f)return a.kind==='url-token'?{external:true}:{errors:[{text:'پیدا نشد: '+a.path+' (از '+a.importer+')'}]};
   return{path:f,namespace:'v',suffix:q?'?'+q:''}});
  b.onLoad({filter:/.*/,namespace:'empty'},()=>({contents:'',loader:'css'}));
  b.onLoad({filter:/.*/,namespace:'remote'},async a=>{const r=await fetch(a.path);if(!r.ok)return{errors:[{text:'دانلود نشد: '+a.path}]};return{contents:await r.text(),loader:'css'}});
  b.onLoad({filter:/.*/,namespace:'v'},a=>{if(!map.has(a.path))return{errors:[{text:'نقطه ورود پیدا نشد: '+a.path}]};
   const data=new Uint8Array(map.get(a.path));
   if(a.suffix==='?raw')return{contents:data,loader:'text'};
   if(a.suffix==='?url')return{contents:data,loader:'dataurl'};
   const x=a.path.split('.').pop().toLowerCase();
   if(x==='css'){let c=dec.decode(data);if(/@tailwind\s|@import\s+["']tailwindcss/.test(c)){tw=true;c=c.replace(/@tailwind\s+\w+;|@import\s+["']tailwindcss["'];?/g,'')}return{contents:c,loader:a.path.endsWith('.module.css')?'local-css':'css'}}
   const l={ts:'ts',tsx:'tsx',js:'jsx',jsx:'jsx',mjs:'js',json:'json',txt:'text',md:'text'}[x]||'dataurl';
   return{contents:data,loader:l}})}};
 const e=await esbuild();
 const r=await e.build({entryPoints:[entry],bundle:true,write:false,outdir:'out',format:'esm',jsx:'automatic',plugins:[plugin],logLevel:'silent',
  tsconfigRaw:{compilerOptions:{experimentalDecorators:true}},
  define:{'import.meta.env':'{"MODE":"development","DEV":true,"PROD":false,"BASE_URL":"./"}','process.env.NODE_ENV':'"development"'}});
 const js=r.outputFiles.find(f=>f.path.endsWith('.js')),css=r.outputFiles.find(f=>f.path.endsWith('.css'))?.text||'';
 if(!html)html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>';
 html=html.replace(re,'').replace(/<script[^>]+src=["']\/?src\/[^"']+["'][^>]*>\s*<\/script>/gi,'');
 const style=tw?`<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script><style type="text/tailwindcss">@import "tailwindcss";\n${css}</style>`:'<link rel="stylesheet" href="./__bundle.css">';
 const tag='<script type="module" src="./__bundle.js"></script>';
 html=html.includes('</head>')?html.replace('</head>',()=>style+'</head>'):style+html;
 html=html.includes('</body>')?html.replace('</body>',()=>tag+'</body>'):html+tag;
 const pub=files.filter(f=>f.path.startsWith('public/')).map(f=>({path:f.path.slice(7),data:f.data}));
 return{kind:'بیلد '+entry,out:[...files.filter(f=>!f.path.startsWith('src/')),...pub,{path:'index.html',data:enc(html)},{path:'__bundle.js',data:js.contents.slice().buffer},{path:'__bundle.css',data:enc(css)}]}}
