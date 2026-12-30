import icons from './icons.js';
import {t} from './i18n.js';
export const $=(s,r=document)=>r.querySelector(s);
export const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
export const icon=n=>{ const s=document.createElement('span'); s.className='ic'; s.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]||''}</svg>`; return s; };
export function el(tag,props,...kids){
  const [name,...cls]=tag.split('.'); const e=document.createElement(name||'div'); if(cls.length) e.className=cls.join(' ');
  for(const k in props||{}){ const v=props[k]; if(v==null||v===false) continue;
    if(k.startsWith('on')) e.addEventListener(k.slice(2),v); else if(k==='style') e.style.cssText=v; else if(k in e&&k!=='list') e[k]=v; else e.setAttribute(k,v); }
  e.append(...kids.flat().filter(x=>x!=null&&x!==false)); return e;
}
export const btn=(ic,label,fn,cls='')=>el('button'+(cls?'.'+cls:''),{type:'button','aria-label':label,onclick:fn},icon(ic));
export const tbtn=(ic,label,fn,cls='')=>el('button.tb'+(cls?'.'+cls:''),{type:'button',onclick:fn},icon(ic),el('span',{},label));
export const row=(ic,a,b,fn)=>el('button.row',{type:'button',onclick:fn},el('i.badge',{},icon(ic)),el('span.rt',{},el('b',{},a),b?el('small',{},b):null));
export const fmtSize=n=>n<1024*1024?Math.max(1,Math.round(n/1024))+' KB':(n/1048576).toFixed(1)+' MB';
export const safeName=s=>(s||'document').replace(/[\\/:*?"<>|\x00-\x1f]+/g,' ').trim().slice(0,120)||'document';

export function sheet(title,build,{onclose,full}={}){
  return new Promise(res=>{
    $('.toast')?.remove(); let done=false; const close=v=>{ if(done) return; done=true; wrap.classList.remove('in'); setTimeout(()=>wrap.remove(),240); onclose?.(v); res(v); };
    const body=el('div.sbody'); const box=el('div.sheet'+(full?'.full':''),{role:'dialog','aria-modal':'true','aria-label':title||''},el('div.shead',{},el('h2',{},title||''),btn('x',t('close'),()=>close(),'xbtn')),body);
    const wrap=el('div.wrap',{onclick:e=>{ if(e.target===wrap&&!full) close(); }},box);
    body.append(...[build(close,body)].flat().filter(Boolean)); // the click that follows the opening tap must not reach the new window
    wrap.style.pointerEvents='none'; setTimeout(()=>wrap.style.pointerEvents='',280); document.body.append(wrap); wrap.offsetHeight; wrap.classList.add('in');
  });
}
export const confirmSheet=(title,text,yes,{danger=true}={})=>sheet(title,close=>[text?el('p.note',{},text):null,el('button.big'+(danger?'.danger':''),{onclick:()=>close(true)},yes),el('button.big.plain',{onclick:()=>close(false)},t('cancel'))]);
export const ask=(title,{value='',ph='',type='text',note,ok,multi}={})=>sheet(title,close=>{
  const f=multi?el('textarea',{value,placeholder:ph,rows:4}):el('input',{value,placeholder:ph,type,autocomplete:'off'}); const go=()=>close(f.value);
  if(!multi) f.addEventListener('keydown',e=>{ if(e.key==='Enter') go(); }); setTimeout(()=>{ f.focus(); if(!multi) f.select(); },60);
  return [note?el('p.note',{},note):null,f,el('button.big',{onclick:go},ok||t('ok'))]; });
let tt; export function toast(m,ms=2800){ $('.toast')?.remove(); clearTimeout(tt); const e=el('div.toast',{role:'status'},m); document.body.append(e); tt=setTimeout(()=>e.remove(),ms); }
let bz=0,be; export function busyText(m){ if(be) be.lastChild.textContent=m; }
export async function busy(m,fn){
  if(!bz++){ be=el('div.busy',{},el('div.spin'),el('p',{role:'status'},m)); document.body.append(be); } else busyText(m);
  await new Promise(r=>setTimeout(r,30));
  try{ return await fn(); }catch(e){ console.error(e); if(e?.name!=='Quiet') toast(e?.name==='QuotaExceededError'?t('noSpace'):t('err',{e:e?.message||e}),5000); return undefined; }
  finally{ if(!--bz){ be.remove(); be=null; } }
}
export const quiet=()=>{ const e=new Error('cancelled'); e.name='Quiet'; return e; };
export const pick=(accept,{multiple,capture}={})=>new Promise(res=>{ const f=el('input',{type:'file',accept,multiple:!!multiple,style:'position:fixed;left:-99px;opacity:0'}); if(capture) f.setAttribute('capture',capture);
  f.addEventListener('change',()=>{ res([...f.files]); f.remove(); }); f.addEventListener('cancel',()=>{ res([]); f.remove(); }); document.body.append(f); f.click(); });

let dbp; const db=()=>dbp||=new Promise((res,rej)=>{ const go=n=>{ const r=indexedDB.open('ipdf',1); let ok=false; if(n) setTimeout(()=>{ if(!ok) go(n-1); },3000); r.onupgradeneeded=()=>{ for(const s of ['docs','files','prev','sigs','drafts']) r.result.createObjectStore(s); }; r.onsuccess=()=>{ ok=true; res(r.result); }; r.onerror=()=>{ ok=true; dbp=null; rej(r.error); }; }; go(2); });
const tx=async(s,m,f)=>{ const d=await db(); return new Promise((res,rej)=>{ const x=d.transaction(s,m); const q=f(x.objectStore(s)); x.oncomplete=()=>res(q?.result); x.onabort=x.onerror=()=>rej(x.error||q?.error); }); };
export const store={ get:(s,k)=>tx(s,'readonly',o=>o.get(k)), all:s=>tx(s,'readonly',o=>o.getAll()), put:(s,k,v)=>tx(s,'readwrite',o=>o.put(v,k)), del:(s,k)=>tx(s,'readwrite',o=>o.delete(k)) };

export const canvas=(w,h)=>{ const c=document.createElement('canvas'); c.width=Math.max(1,Math.round(w)); c.height=Math.max(1,Math.round(h)); return c; };
export const free=c=>{ c.width=c.height=0; };
export const toBytes=(c,type='image/jpeg',q=.85)=>new Promise((res,rej)=>c.toBlob(b=>b?b.arrayBuffer().then(a=>res(new Uint8Array(a)),rej):rej(new Error('canvas')),type,q));
export async function loadImage(blob){ const u=URL.createObjectURL(blob); try{ const i=new Image(); i.src=u; await i.decode(); return i; } finally{ setTimeout(()=>URL.revokeObjectURL(u),2000); } }
export function toCanvas(img,max){ const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,k=Math.min(1,max/Math.max(w,h)); const c=canvas(w*k,h*k); c.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0,c.width,c.height); return c; }
// Paper and ink colours of a piece of a picture
export function colorsAt(c,k,r){ const h={}; let d; try{ const t=canvas(r.w*k,r.h*k),g=t.getContext('2d'); g.drawImage(c,-r.x*k,-r.y*k); d=g.getImageData(0,0,t.width,t.height).data; free(t); }catch{ return {bg:'#ffffff',fg:'#111111'}; }
    for(let i=0;i<d.length;i+=4){ const q=(d[i]>>3)<<10|(d[i+1]>>3)<<5|d[i+2]>>3; const e=h[q]||=[0,0,0,0]; e[0]++; e[1]+=d[i]; e[2]+=d[i+1]; e[3]+=d[i+2]; }
    const l=Object.values(h).map(e=>({n:e[0],c:[e[1]/e[0],e[2]/e[0],e[3]/e[0]]})).sort((a,b)=>b.n-a.n); if(!l.length) return {bg:'#ffffff',fg:'#111111'}; const b=l[0].c,dist=q=>Math.hypot(q[0]-b[0],q[1]-b[1],q[2]-b[2]); // letters have coloured and pale edges: take the mean of the pixels farthest from the paper
  let m=0; for(const e of l) if(e.n>1||l.length<8) m=Math.max(m,dist(e.c)); let f=null; const far=l.filter(e=>dist(e.c)>=m*.72),n=far.reduce((s,e)=>s+e.n,0); if(n) f=[0,1,2].map(i=>far.reduce((s,e)=>s+e.c[i]*e.n,0)/n); if(f&&Math.max(...f)-Math.min(...f)<32&&Math.max(...f)<105&&dist([17,17,17])>150) f=[17,17,17]; const hx=q=>'#'+q.map(v=>Math.round(v).toString(16).padStart(2,'0')).join(''); return {bg:hx(b),fg:f&&dist(f)>50?hx(f):'#111111'}; }
