// Dependency-free ZIP reader/writer
const dec=new TextDecoder(), enc=new TextEncoder();
async function inflate(u8){return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())}
export async function unzip(buf){
 const u=new Uint8Array(buf),v=new DataView(buf);let e=u.length-22;
 while(e>=0&&v.getUint32(e,true)!==0x06054b50)e--;
 if(e<0)throw Error('فایل ZIP معتبر نیست');
 const n=v.getUint16(e+10,true);let p=v.getUint32(e+16,true);
 if(n===0xffff||p===0xffffffff)throw Error('ZIP64 پشتیبانی نمی‌شود');
 const out=[];let total=0;
 for(let i=0;i<n;i++){
  const flag=v.getUint16(p+8,true),method=v.getUint16(p+10,true),size=v.getUint32(p+20,true),usize=v.getUint32(p+24,true),
   nl=v.getUint16(p+28,true),xl=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),off=v.getUint32(p+42,true);
  const name=dec.decode(u.subarray(p+46,p+46+nl)).replace(/\\/g,'/');p+=46+nl+xl+cl;
  if(name.endsWith('/')||/(^|\/)(node_modules|\.git|__MACOSX)\/|\.DS_Store$/.test(name)||name.split('/').includes('..'))continue;
  if(flag&1)throw Error('ZIP رمزدار پشتیبانی نمی‌شود');
  if((total+=usize)>200e6)throw Error('حجم بازشده بیش از ۲۰۰ مگابایت است');
  const s=off+30+v.getUint16(off+26,true)+v.getUint16(off+28,true),raw=u.subarray(s,s+size);
  if(method!==0&&method!==8)throw Error('روش فشرده‌سازی ناشناخته: '+name);
  out.push({path:name.replace(/^\/+/,''),data:(method?await inflate(raw):raw.slice()).buffer})}
 const first=out[0]?.path.split('/')[0]+'/';
 if(out.length&&out.every(f=>f.path.startsWith(first)))out.forEach(f=>f.path=f.path.slice(first.length));
 return out}
const T=new Uint32Array(256).map((_,i)=>{for(let k=0;k<8;k++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i});
const crc=u=>{let c=~0;for(const b of u)c=T[(c^b)&255]^(c>>>8);return ~c>>>0};
export function zip(files){
 const parts=[],cen=[];let off=0;
 const head=(len,fields)=>{const b=new Uint8Array(len),v=new DataView(b.buffer);for(const[o,s,x]of fields)s===2?v.setUint16(o,x,true):v.setUint32(o,x,true);return b};
 for(const f of files){const n=enc.encode(f.path),d=new Uint8Array(f.data),c=crc(d),l=d.length;
  parts.push(head(30,[[0,4,0x04034b50],[4,2,20],[6,2,0x800],[12,2,33],[14,4,c],[18,4,l],[22,4,l],[26,2,n.length]]),n,d);
  cen.push(head(46,[[0,4,0x02014b50],[4,2,20],[6,2,20],[8,2,0x800],[14,2,33],[16,4,c],[20,4,l],[24,4,l],[28,2,n.length],[42,4,off]]),n);
  off+=30+n.length+l}
 const size=cen.reduce((a,b)=>a+b.length,0);
 return new Blob([...parts,...cen,head(22,[[0,4,0x06054b50],[8,2,files.length],[10,2,files.length],[12,4,size],[16,4,off]])],{type:'application/zip'})}
