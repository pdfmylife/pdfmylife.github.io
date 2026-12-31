// All PDF processing. Everything runs on the device.
import * as pdfjs from '../lib/pdf.min.js';
import {canvas,free,toBytes,loadImage,toCanvas,busyText} from './util.js';
import {t} from './i18n.js';
import {faceFile,parseFile,isExt,extBytes} from './fonts.js';
const base=new URL('../',import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc=base+'lib/pdf.worker.min.js';
export {pdfjs};

const script=src=>new Promise((res,rej)=>{ const s=document.createElement('script'); s.src=base+src; s.onload=res; s.onerror=()=>rej(new Error(src)); document.head.append(s); });
let libP; export const lib=()=>libP||=(async()=>{ await script('lib/pdf-lib.min.js'); await script('lib/fontkit.umd.min.js'); return window.PDFLib; })().catch(e=>{ libP=null; throw e; });

export function open(bytes,password,extra){
  const task=pdfjs.getDocument({data:bytes.slice(),password,fontExtraProperties:!!extra,cMapUrl:base+'lib/cmaps/',cMapPacked:true,standardFontDataUrl:base+'lib/standard_fonts/',wasmUrl:base+'lib/wasm/',iccUrl:base+'lib/iccs/',verbosity:0});
  return task.promise.then(pdf=>({pdf,task,close:()=>task.destroy()}));
}
/** Real font name for the n-th text item of a page */
export async function fontName(bytes,page,n){ return withPdf(bytes,async pdf=>{ const p=await pdf.getPage(page+1),it=(await p.getTextContent()).items[n]; await p.getOperatorList(); return new Promise(r=>{ setTimeout(()=>r(''),1500); p.commonObjs.get(it.fontName,f=>r(f?.name||'')); }); },true); }
export async function withPdf(bytes,fn,extra){ const d=await open(bytes,undefined,extra); try{ return await fn(d.pdf); } finally{ d.close(); } }
export async function renderPage(page,scale,maxArea=12e6){
  let vp=page.getViewport({scale}); const a=vp.width*vp.height; if(a>maxArea) vp=page.getViewport({scale:scale*Math.sqrt(maxArea/a)});
  const c=canvas(vp.width,vp.height); await page.render({canvas:c,viewport:vp,background:'#fff'}).promise; return c;
}
export async function load(bytes,opt={}){ const L=await lib(); return L.PDFDocument.load(bytes,{updateMetadata:false,...opt}); }
export async function save(doc,opt={}){ return new Uint8Array(await doc.save({addDefaultPage:false,updateFieldAppearances:false,...opt})); }
export async function decrypt(bytes,password){ return save(await load(bytes,{password})); }

export const fontFile=faceFile;
const fcache={};
export const fontBytes=n=>fcache[n]||=isExt(n)?extBytes(n):fetch(base+'fonts/'+n+'.ttf').then(r=>{ if(!r.ok) throw new Error('font '+n); return r.arrayBuffer(); }).catch(e=>{ delete fcache[n]; throw e; });
export const embed=async(doc,n)=>{ const b=await fontBytes(n); try{ return await doc.embedFont(b,{subset:true,features:{liga:false,kern:false,clig:false,calt:false}}); }catch(e){ console.warn(n,e); return doc.embedFont(b,{subset:false}); } };
export async function fonts(doc){ doc.registerFontkit(window.fontkit); const m={}; return async n=>m[n]||=await embed(doc,n); }
const hex=(L,c)=>L.rgb(parseInt(c.slice(1,3),16)/255,parseInt(c.slice(3,5),16)/255,parseInt(c.slice(5,7),16)/255);

// Text line. Scripts missing from the built-in fonts (or written right to left) are drawn by the system as a picture
const RTL=/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/,sets=new WeakMap();
export const covered=(font,s)=>{ let c=sets.get(font); if(!c) sets.set(font,c=new Set(font.getCharacterSet())); return !RTL.test(s)&&[...s].every(x=>c.has(x.codePointAt(0))); };
export async function drawLine(doc,page,s,o,file){ if(covered(o.font,s)) return page.drawText(s,o); const [f,m]=parseFile(file),css=`${m.includes('i')?'italic ':''}${m.includes('b')?700:400} ${o.size*4}px ${f},system-ui,sans-serif`; let c=canvas(1,1),g=c.getContext('2d'); g.font=css; const w=g.measureText(s).width+o.size; c=canvas(w,o.size*7); g=c.getContext('2d'); g.font=css; g.direction='ltr'; const {red,green,blue}=o.color; g.fillStyle=`rgb(${red*255},${green*255},${blue*255})`; g.fillText(s,0,o.size*5); const im=await doc.embedPng(await toBytes(c,'image/png')),h=o.size*7/4,W=c.width/4; free(c); const a=o.rotate?.angle||0,d=o.size*.5; page.drawImage(im,{x:o.x+d*Math.sin(a),y:o.y-d*Math.cos(a),width:W,height:h,opacity:o.opacity??1,...(o.rotate?{rotate:o.rotate}:{})}); }
export const lineWidth=(font,s,size,file)=>{ if(covered(font,s)) return font.widthOfTextAtSize(s,size); const g=canvas(1,1).getContext('2d'); const [fm,m]=parseFile(file); g.font=`${m.includes('b')?700:400} ${size}px ${fm},system-ui,sans-serif`; return g.measureText(s).width; };

// Visible-page space, y up, origin at the bottom left of the page as displayed -> PDF user space
function toUser(tr,H){ const [a,b,c,d,e,f]=tr,D=a*d-b*c; const A=d/D,B=-b/D,C=-c/D,E=a/D,X=(c*f-d*e)/D,Y=(b*e-a*f)/D; return [A,B,-C,-E,C*H+X,E*H+Y]; }
export async function inPage(L,page,info,fn){ page.pushOperators(L.pushGraphicsState(),L.concatTransformationMatrix(...toUser(info.tr,info.h))); await fn(); page.pushOperators(L.popGraphicsState()); }

// Remove objects nothing refers to, so that deleted content does not stay in the file
function gc(L,doc){
  const x=doc.context,seen=new Set(),st=[x.trailerInfo.Root,x.trailerInfo.Info,x.trailerInfo.ID].filter(Boolean);
  while(st.length){ const o=st.pop();
    if(o instanceof L.PDFRef){ if(!seen.has(o)){ seen.add(o); const v=x.lookup(o); if(v) st.push(v); } }
    else if(o instanceof L.PDFDict) for(const [,v] of o.entries()) st.push(v);
    else if(o instanceof L.PDFArray) st.push(...o.asArray());
    else if(o?.dict instanceof L.PDFDict) st.push(o.dict); }
  for(const [r] of x.enumerateIndirectObjects()) if(!seen.has(r)) x.delete(r);
}
export function setPages(L,doc,pages){
  const N=L.PDFName.of,x=doc.context,root=doc.catalog.get(N('Pages')),tree=x.lookup(root),old=doc.getPages();
  const dropped=old.filter(p=>!pages.includes(p));
  for(const p of pages) if(old.includes(p)) for(const k of ['Resources','MediaBox','CropBox','Rotate']){ const v=p.node.getInheritableAttribute(N(k)); if(v&&!p.node.get(N(k))) p.node.set(N(k),v); }
  for(const p of pages) p.node.set(N('Parent'),root);
  tree.set(N('Kids'),x.obj(pages.map(p=>p.ref))); tree.set(N('Count'),x.obj(pages.length));
  for(const k of ['Resources','MediaBox','CropBox','Rotate']) tree.delete(N(k));
  for(const p of dropped) x.assign(p.ref,L.PDFNull);
  if(dropped.length){ doc.catalog.delete(N('StructTreeRoot')); doc.catalog.delete(N('MarkInfo')); }
}
export async function finish(L,doc){ await doc.flush(); gc(L,doc); return save(doc); }

export const ASC=.98,LH=1.24;
export const lhOf=o=>o.lh||LH;
export const NOTES=['note','link','field','box'];
/** Position of every line and, for justified text, of every word */
export function layout(o,meas){ const L=o.text.split('\n'); return L.map((s,i)=>{ const w=s?meas(s):0,free=o.w-w; if(o.al==='j'&&o.ww&&free>.5&&!(o.brk||[]).includes(i)&&i<L.length-1){ const W=s.split(/ +/).filter(Boolean); if(W.length>1){ const ws=W.map(meas),gap=(o.w-ws.reduce((a,b)=>a+b,0))/(W.length-1); let x=0; return {i,x:0,w:o.w,parts:W.map((q,n)=>{ const r={s:q,x}; x+=ws[n]+gap; return r; })}; } } const x=o.al==='c'?free/2:o.al==='r'?free:0; return {i,x,w,parts:s?[{s,x}]:[]}; }); }
export const textLines=o=>o.text.split('\n');
export function pathOf(o){
  const w=o.w,h=o.h,n=v=>+v.toFixed(2);
  switch(o.t){
    case 'ink': { const p=o.pts.map(([x,y])=>[n(x*w),n(y*h)]); if(p.length<2) return `M${p[0][0]} ${p[0][1]} L${p[0][0]+.1} ${p[0][1]}`;
      let d=`M${p[0][0]} ${p[0][1]}`; for(let i=1;i<p.length-1;i++) d+=` Q${p[i][0]} ${p[i][1]} ${n((p[i][0]+p[i+1][0])/2)} ${n((p[i][1]+p[i+1][1])/2)}`; const e=p[p.length-1]; return d+` L${e[0]} ${e[1]}`; }
    case 'rect': case 'link': case 'field': return `M0 0 L${n(w)} 0 L${n(w)} ${n(h)} L0 ${n(h)} Z`;
    case 'oval': { const k=.5523,a=w/2,b=h/2; return `M0 ${n(b)} C0 ${n(b-b*k)} ${n(a-a*k)} 0 ${n(a)} 0 C${n(a+a*k)} 0 ${n(w)} ${n(b-b*k)} ${n(w)} ${n(b)} C${n(w)} ${n(b+b*k)} ${n(a+a*k)} ${n(h)} ${n(a)} ${n(h)} C${n(a-a*k)} ${n(h)} 0 ${n(b+b*k)} 0 ${n(b)} Z`; }
    case 'line': case 'arrow': { const x1=o.fx?w:0,y1=o.fy?h:0,x2=w-x1,y2=h-y1; let d=`M${n(x1)} ${n(y1)} L${n(x2)} ${n(y2)}`;
      if(o.t==='arrow'){ const a=Math.atan2(y2-y1,x2-x1),s=Math.max(8,o.sw*4); for(const q of [2.6,-2.6]) d+=` M${n(x2)} ${n(y2)} L${n(x2+Math.cos(a+q)*s)} ${n(y2+Math.sin(a+q)*s)}`; } return d; }
    case 'path': { const p=o.pts.map(([x,y])=>[x*w,y*h]); if(!o.cloud) return 'M'+p.map(q=>n(q[0])+' '+n(q[1])).join(' L')+(o.closed?' Z':''); let d='',a=0; for(let i=0;i<p.length;i++) a+=p[i][0]*p[(i+1)%p.length][1]-p[(i+1)%p.length][0]*p[i][1]; const sg=a<0?-1:1; d=`M${n(p[0][0])} ${n(p[0][1])}`; for(let i=0;i<p.length;i++){ const [x1,y1]=p[i],[x2,y2]=p[(i+1)%p.length],L=Math.hypot(x2-x1,y2-y1),k=Math.max(1,Math.round(L/14)),dx=(x2-x1)/k,dy=(y2-y1)/k; for(let j=0;j<k;j++){ const X=x1+dx*j,Y=y1+dy*j,ox=dy*.62*sg,oy=-dx*.62*sg; d+=` C${n(X+ox)} ${n(Y+oy)} ${n(X+dx+ox)} ${n(Y+dy+oy)} ${n(X+dx)} ${n(Y+dy)}`; } } return d+' Z'; }
    case 'check': return `M${n(w*.1)} ${n(h*.55)} L${n(w*.4)} ${n(h*.85)} L${n(w*.92)} ${n(h*.14)}`;
    case 'cross': return `M${n(w*.14)} ${n(h*.14)} L${n(w*.86)} ${n(h*.86)} M${n(w*.86)} ${n(h*.14)} L${n(w*.14)} ${n(h*.86)}`;
  }
}
export const framePath=o=>{ const p=o.size*.35; return `M${-p} ${-p*.3} L${(o.w+p).toFixed(2)} ${-p*.3} L${(o.w+p).toFixed(2)} ${(o.h+p*.3).toFixed(2)} L${-p} ${(o.h+p*.3).toFixed(2)} Z`; };
async function drawObj(L,doc,page,H,o,font,img){
  if(o.t==='patch'){ page.drawImage(await img(o.src),{x:o.x,y:H-o.y-o.h,width:o.w,height:o.h}); return; }
  if(o.cover){ const c=o.cover; if(c.src) page.drawImage(await img(c.src),{x:c.x,y:H-c.y-c.h,width:c.w,height:c.h}); else page.drawRectangle({x:c.x,y:H-c.y-c.h,width:c.w,height:c.h,color:hex(L,c.color)}); }
  const r=-(o.r||0)*Math.PI/180,cs=Math.cos(r),sn=Math.sin(r);
  page.pushOperators(L.pushGraphicsState(),L.concatTransformationMatrix(1,0,0,1,o.x+o.w/2,H-o.y-o.h/2),L.concatTransformationMatrix(cs,sn,-sn,cs,0,0),L.concatTransformationMatrix(1,0,0,1,-o.w/2,-o.h/2),L.setLineJoin(1));
  if(o.t==='text'){ const fn=fontFile(o.f,o.b,o.i),f=await font(fn),z=o.size,lh=lhOf(o),R=(x,y,w,h,c)=>page.drawRectangle({x,y:o.h-y-h,width:w,height:h,color:hex(L,c),opacity:o.op??1});
    for(const l of layout(o,s=>lineWidth(f,s,z,fn))){ const y=(l.i*lh+ASC)*z; if(o.hl&&l.w) R(l.x-z*.08,y-z*.93,l.w+z*.16,z*1.2,o.hl); for(const q of l.parts) await drawLine(doc,page,q.s,{x:q.x,y:o.h-y,size:z,font:f,color:hex(L,o.color),opacity:o.op??1},fn); if(l.w){ if(o.u) R(l.x,y+z*.1,l.w,z*.065,o.color); if(o.k) R(l.x,y-z*.31,l.w,z*.065,o.color); } } if(o.frame) page.drawSvgPath(framePath(o),{x:0,y:o.h,borderColor:hex(L,o.color),borderWidth:o.size*.12}); }
  else if(o.t==='image') page.drawImage(await img(o.src),{x:0,y:0,width:o.w,height:o.h,opacity:o.op??1});
  else page.drawSvgPath(pathOf(o),{x:0,y:o.h,...(o.fill?{color:hex(L,o.fill),opacity:o.fop??o.op??1}:{}),...(o.sw?{borderColor:hex(L,o.color),borderWidth:o.sw,borderOpacity:o.op??1,borderLineCap:L.LineCapStyle.Round}:{}),...(o.mul?{blendMode:L.BlendMode.Multiply}:{})});
  page.pushOperators(L.popGraphicsState());
}
/** objs: [{p, ...}]; infos: per page {w,h,tr}; assets: key -> {bytes,type} */
export async function bake(bytes,objs,infos,assets){
  objs=objs.map(({hid,...o})=>o); const own=objs.filter(o=>o.t==='elem'||o.t==='tsize'||o.t==='order'||o.under); if(own.length){ const {change}=await import('./content.js'); for(const p of [...new Set(own.map(o=>o.p))]) bytes=await change(bytes,p,p,own,infos[p],assets); objs=objs.filter(o=>!own.includes(o)); if(!objs.length) return bytes; }
  const L=await lib(),doc=await load(bytes),font=await fonts(doc),pages=doc.getPages(),im={};
  const img=async k=>im[k]||=await (assets[k].type==='image/png'?doc.embedPng(assets[k].bytes):doc.embedJpg(assets[k].bytes));
  for(const p of [...new Set(objs.map(o=>o.p))]) await inPage(L,pages[p],infos[p],async()=>{ for(const o of objs) if(o.p===p&&!NOTES.includes(o.t)) await drawObj(L,doc,pages[p],infos[p].h,o,font,img); });
  const an=objs.filter(o=>NOTES.includes(o.t)); if(an.length) await (await import('./more.js')).annotate(L,doc,an,infos,font);
  let out=await save(doc);
  const red=[...new Set(objs.filter(o=>o.redact).map(o=>o.p))]; if(red.length) out=await rasterize(out,red,{hide:p=>objs.filter(o=>o.p===p).flatMap(hides)});
  return out;
}
/** Places an object closes: text under them must not be offered, copied or kept */
export const hides=o=>o.under||o.hid?[]:[(o.redact||o.t==='patch'||o.t==='image'||o.t==='rect'&&o.fill&&!o.mul&&(o.fop??o.op??1)>.99)&&{x:o.x,y:o.y,w:o.w,h:o.h},o.cover].filter(Boolean);
let mctx; /** Text pieces without the words that touch any of the boxes; positions inside a piece are measured, so there is a margin */
export function unhide(items,boxes){
  if(!boxes.length) return items; mctx||=canvas(1,1).getContext('2d'); const out=[];
  for(const i of items){ const s=i.str??i.s,z=i.size,near=boxes.filter(b=>i.a?i.x-Math.max(i.w,z)<b.x+b.w&&i.x+Math.max(i.w,z)>b.x&&i.base-Math.max(i.w,z)<b.y+b.h&&i.base+Math.max(i.w,z)>b.y:i.x<b.x+b.w+1&&i.x+i.w>b.x-1&&i.base-z*.85<b.y+b.h&&i.base+z*.2>b.y);
    if(!near.length){ out.push(i); continue; } if(i.a||i.rtl) continue;
    mctx.font=`${i.b?'bold ':''}20px ${i.css||'sans-serif'}`; const k=i.w/(mctx.measureText(s).width||1),m=Math.max(z*.35,i.w*.02); let run=null; const end=()=>{ if(run) out.push(run); run=null; };
    for(const q of s.matchAll(/\S+/g)){ const x=i.x+mctx.measureText(s.slice(0,q.index)).width*k,w=mctx.measureText(q[0]).width*k; if(near.some(b=>x-m<b.x+b.w&&x+w+m>b.x)){ end(); continue; } if(run){ run.s+=' '+q[0]; run.w=x+w-run.x; } else run={...i,x,w,s:q[0],cs:true}; if('str' in i) run.str=run.s; } end(); }
  return out;
}
/** Words of a page that can be seen in its picture c: what is closed by a frame, a cover or a picture is left out */
async function seen(pg,v,c,boxes){
  const {pageItems,visible,pictures}=await import('./resize.js'),k=c.width/v.width,words=[]; mctx||=canvas(1,1).getContext('2d');
  const pics=(await pictures(pg,v)).filter(b=>(b.x1-b.x0)*(b.y1-b.y0)<v.width*v.height*.5).map(b=>({x:b.x0,y:b.y0,w:b.x1-b.x0,h:b.y1-b.y0}));
  for(const i of unhide((await pageItems(pg,v)).filter(i=>!i.a&&!i.rtl),[...boxes,...pics])){ mctx.font=`${i.b?'bold ':''}20px sans-serif`; const q=i.w/(mctx.measureText(i.s).width||1); for(const m of i.s.matchAll(/\S+/g)) words.push({...i,s:m[0],x:i.x+mctx.measureText(i.s.slice(0,m.index)).width*q,w:mctx.measureText(m[0]).width*q}); }
  return visible(words,c,k);
}
// A field keeps its value apart from the page: fields of replaced pages go too
function dropFields(L,doc,pages){
  const N=L.PDFName.of,x=doc.context,af=doc.catalog.lookup(N('AcroForm')); if(!(af instanceof L.PDFDict)) return; const dead=new Set();
  for(const p of pages){ dead.add(p.ref); const a=p.node.lookup(N('Annots')); if(a instanceof L.PDFArray) for(const r of a.asArray()) dead.add(r); }
  const walk=ar=>{ if(!(ar instanceof L.PDFArray)) return; for(let n=ar.size()-1;n>=0;n--){ const r=ar.get(n),d=x.lookup(r); if(!(d instanceof L.PDFDict)){ ar.remove(n); continue; } const kids=d.lookup(N('Kids')); if(kids instanceof L.PDFArray){ const had=kids.size(); walk(kids); if(had&&!kids.size()) ar.remove(n); } else if(dead.has(r)||dead.has(d.get(N('P')))) ar.remove(n); } };
  walk(af.lookup(N('Fields'))); af.delete(N('XFA')); if(af.lookup(N('CO'))) af.delete(N('CO'));
}
/** Replace pages with pictures of themselves; with hide(page) -> boxes the rest of the text stays searchable */
export async function rasterize(bytes,idx,{dpi=200,q=.88,progress,hide}={}){
  const L=await lib(),doc=await load(bytes),pages=doc.getPages().slice(),gone=[]; let font;
  await withPdf(bytes,async pdf=>{ let n=0; for(const i of idx){ progress?.(++n,idx.length); const pg=await pdf.getPage(i+1),v=pg.getViewport({scale:1}),c=await renderPage(pg,dpi/72),im=await doc.embedJpg(await toBytes(c,'image/jpeg',q)),ws=hide?await seen(pg,v,c,hide(i)):[]; free(c);
    const tmp=await L.PDFDocument.create(); tmp.addPage([v.width,v.height]); const [np]=await doc.copyPages(tmp,[0]); np.drawImage(im,{x:0,y:0,width:v.width,height:v.height}); if(ws.length){ const f=await (await (font||=fonts(doc)))('sans'); for(const w of ws){ if(!covered(f,w.s)) continue; const n=f.widthOfTextAtSize(w.s,w.size)||1; np.pushOperators(L.setCharacterSqueeze(Math.min(300,Math.max(30,w.w/n*100)))); np.drawText(w.s+' ',{x:w.x,y:v.height-w.base,size:w.size,font:f,renderMode:L.TextRenderingMode.Invisible}); } } gone.push(pages[i]); pages[i]=np; pg.cleanup(); } });
  if(hide) dropFields(L,doc,gone); setPages(L,doc,pages); return finish(L,doc);
}
/** list: [{i,rot,dup}|{blank:[w,h],rot}|{src:Uint8Array,i,rot}] */
export async function arrange(bytes,list){
  const L=await lib(),doc=await load(bytes),old=doc.getPages(),out=[],srcs=new Map(),used=new Set();
  for(const it of list){ let p;
    if(it.blank){ const d=await L.PDFDocument.create(); d.addPage(it.blank); [p]=await doc.copyPages(d,[0]); }
    else if(it.src){ if(!srcs.has(it.src)) srcs.set(it.src,await load(it.src)); [p]=await doc.copyPages(srcs.get(it.src),[it.i]); }
    else if(used.has(it.i)) [p]=await doc.copyPages(doc,[it.i]);
    else { used.add(it.i); p=old[it.i]; }
    if(it.rot) p.setRotation(L.degrees((((p.getRotation().angle+it.rot)%360)+360)%360));
    out.push(p); }
  setPages(L,doc,out); return finish(L,doc);
}
export async function extract(bytes,idx){ const L=await lib(),s=await load(bytes),d=await L.PDFDocument.create(); (await d.copyPages(s,idx)).forEach(p=>d.addPage(p)); return save(d); }
export async function merge(all){ const L=await lib(),d=await L.PDFDocument.create(); for(const b of all){ const s=await load(b); (await d.copyPages(s,s.getPageIndices())).forEach(p=>d.addPage(p)); } return save(d); }
export async function blank(){ const L=await lib(),d=await L.PDFDocument.create(); d.addPage([595.28,841.89]); return save(d); }
/** Pictures (canvas or File) to PDF; each is fitted into A4 in its own orientation */
export async function images(items,{margin=0,q=.85}={}){
  const L=await lib(),d=await L.PDFDocument.create();
  for(const it of items){ let c=it; if(!(it instanceof HTMLCanvasElement)) c=toCanvas(await loadImage(it),2600);
    const im=await d.embedJpg(await toBytes(c,'image/jpeg',q)),land=c.width>c.height,W=land?841.89:595.28,H=land?595.28:841.89,k=Math.min((W-2*margin)/c.width,(H-2*margin)/c.height),w=c.width*k,h=c.height*k; if(c!==it) free(c);
    const near=Math.min(w/W,h/H)>.6, p=d.addPage(near?[w+2*margin,h+2*margin]:[W,H]); p.drawImage(im,{x:near?margin:(W-w)/2,y:near?margin:(H-h)/2,width:w,height:h}); }
  return save(d);
}
export async function infosOf(pdf){ const r=[]; for(let i=1;i<=pdf.numPages;i++){ const p=await pdf.getPage(i),v=p.getViewport({scale:1}); r.push({w:v.width,h:v.height,tr:v.transform}); } return r; }
export async function stampAll(bytes,kind,text){
  const infos=await withPdf(bytes,infosOf),L=await lib(),doc=await load(bytes),font=await (await fonts(doc))(kind==='water'?'sans-b':'sans'),pages=doc.getPages();
  for(let i=0;i<pages.length;i++){ const f=infos[i]; await inPage(L,pages[i],f,async()=>{
    if(kind==='water'){ const a=Math.atan2(f.h,f.w),size=Math.min(120,Math.hypot(f.w,f.h)*.7/lineWidth(font,text,1,'sans-b')),w=lineWidth(font,text,size,'sans-b'),y=-size*.35;
      await drawLine(doc,pages[i],text,{x:f.w/2-w/2*Math.cos(a)-y*Math.sin(a),y:f.h/2-w/2*Math.sin(a)+y*Math.cos(a),size,font,rotate:L.radians(a),color:L.rgb(.5,.5,.55),opacity:.22},'sans-b'); }
    else { const s=`${i+1} / ${pages.length}`,z=10; pages[i].drawText(s,{x:(f.w-font.widthOfTextAtSize(s,z))/2,y:18,size:z,font,color:L.rgb(.3,.3,.33)}); } }); }
  return save(doc);
}
export async function protect(bytes,pw){ const d=await load(bytes); d.encrypt({userPassword:pw,ownerPassword:pw,permissions:{printing:'highResolution',modifying:true,copying:true,annotating:true,fillingForms:true,contentAccessibility:true,documentAssembly:true}}); return save(d); }
export async function compressImages(bytes,{max=1500,q=.6}={}){
  const L=await lib(),doc=await load(bytes),N=L.PDFName.of,x=doc.context;
  for(const [ref,o] of x.enumerateIndirectObjects()){
    if(!(o instanceof L.PDFRawStream)) continue; const d=o.dict; if(d.lookup(N('Subtype'))!==N('Image')||d.get(N('Decode'))||d.get(N('ImageMask'))) continue;
    let f=d.lookup(N('Filter')); if(f instanceof L.PDFArray) f=f.size()===1?f.lookup(0):null; if(f!==N('DCTDecode')) continue;
    let cs=d.lookup(N('ColorSpace')); if(cs instanceof L.PDFArray&&cs.lookup(0)===N('ICCBased')) cs=cs.lookup(1).dict.lookup(N('N')).asNumber()===3?N('DeviceRGB'):null; if(cs!==N('DeviceRGB')) continue;
    try{ const b=await createImageBitmap(new Blob([o.contents],{type:'image/jpeg'}),{imageOrientation:'none'}).catch(()=>createImageBitmap(new Blob([o.contents],{type:'image/jpeg'})));
      if(b.width!==d.lookup(N('Width')).asNumber()) continue; const c=toCanvas(b,max); b.close(); const j=await toBytes(c,'image/jpeg',q),w=c.width,h=c.height; free(c);
      if(j.length<o.contents.length*.9){ d.set(N('Width'),x.obj(w)); d.set(N('Height'),x.obj(h)); d.set(N('ColorSpace'),N('DeviceRGB')); d.set(N('BitsPerComponent'),x.obj(8)); d.set(N('Filter'),N('DCTDecode')); d.delete(N('DecodeParms')); x.assign(ref,L.PDFRawStream.of(d,j)); } }catch(e){ console.warn('image skipped',e); } }
  return finish(L,doc);
}
export async function pageTexts(pdf){ const r=[]; for(let i=1;i<=pdf.numPages;i++){ const c=await (await pdf.getPage(i)).getTextContent(); r.push(c.items.map(x=>x.str+(x.hasEOL?'\n':'')).join('')); } return r; }
export async function formFields(bytes){
  const L=await lib(),doc=await load(bytes); return doc.getForm().getFields().map(f=>{ const b={name:f.getName(),ro:f.isReadOnly()};
    try{ if(f instanceof L.PDFTextField) return {...b,k:'text',v:f.getText()||'',multi:f.isMultiline()}; if(f instanceof L.PDFCheckBox) return {...b,k:'check',v:f.isChecked()};
      if(f instanceof L.PDFDropdown||f instanceof L.PDFOptionList) return {...b,k:'list',v:f.getSelected()[0]||'',opts:f.getOptions()}; if(f instanceof L.PDFRadioGroup) return {...b,k:'list',v:f.getSelected()||'',opts:f.getOptions()}; }catch(e){ console.warn(e); } return null; }).filter(f=>f&&!f.ro);
}
export async function fillForm(bytes,vals,flat){
  const L=await lib(),doc=await load(bytes),form=doc.getForm(),font=await (await fonts(doc))('sans');
  for(const n in vals){ const f=form.getField(n),v=vals[n]; if(f instanceof L.PDFTextField){ const m=f.getMaxLength?.(); f.setText(m!=null?v.slice(0,m):v); } else if(f instanceof L.PDFCheckBox) v?f.check():f.uncheck(); else if(v) f.select(v); }
  form.updateFieldAppearances(font); if(flat) form.flatten({updateFieldAppearances:false}); return save(doc);
}
export async function setProps(bytes,title,author){ const d=await load(bytes); d.setTitle(title); d.setAuthor(author); return save(d); }
export async function getProps(bytes){ const d=await load(bytes); return {title:d.getTitle()||'',author:d.getAuthor()||''}; }

/** Wipes the ruled lines of tables: recognition takes them for letters or drops whole rows */
function unrule(c){
  const g=c.getContext('2d',{willReadFrequently:true}),W=c.width,H=c.height,im=g.getImageData(0,0,W,H),d=im.data,n=W*H,ink=new Uint8Array(n),line=new Uint8Array(n),M=Math.max(W,H),min=Math.round(M*.03),thick=Math.max(3,Math.round(M*.0025));
  for(let i=0;i<n;i++) ink[i]=d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11<215?1:0;
  const pass=(A,B,sa,sb)=>{ line.fill(0); for(let a=0;a<A;a++) for(let b=0;b<B;){ if(!ink[a*sa+b*sb]){ b++; continue; } let e=b; while(e<B&&ink[a*sa+e*sb]) e++; if(e-b>=min) for(let q=b;q<e;q++) line[a*sa+q*sb]=1; b=e; }
    for(let b=0;b<B;b++) for(let a=0;a<A;){ if(!line[a*sa+b*sb]){ a++; continue; } let e=a; while(e<A&&line[e*sa+b*sb]) e++; if(e-a<=thick) for(let q=a;q<e;q++){ const i=(q*sa+b*sb)*4; d[i]=d[i+1]=d[i+2]=255; } a=e; } };
  pass(H,W,W,1); pass(W,H,1,W); g.putImageData(im,0,0);
}
export async function ocr(bytes,langs,only){
  busyText(t('ocrLoad')); if(!window.Tesseract) await script('lib/tesseract.min.js');
  const w=await window.Tesseract.createWorker(langs,1,{workerPath:base+'lib/tesseract.worker.min.js',corePath:base+'ocr',langPath:base+'ocr',workerBlobURL:false,cacheMethod:'none',gzip:true});
  let words=0; try{
    const L=await lib(),doc=await load(bytes),font=await (await fonts(doc))('sans'),pages=doc.getPages();
    await withPdf(bytes,async pdf=>{ for(let i=0;i<pages.length;i++){ if(only!=null&&i!==only) continue; busyText(t('ocrP',{a:i+1,b:pages.length}));
      const pg=await pdf.getPage(i+1),v=pg.getViewport({scale:1}); if((await pg.getTextContent()).items.some(x=>x.str.trim())) continue;
      const c=await renderPage(pg,3600/Math.max(v.width,v.height)); unrule(c); const k=c.width/v.width,{data}=await w.recognize(c,{},{blocks:true,text:false}); free(c);
      const ws=(data.blocks||[]).flatMap(b=>b.paragraphs).flatMap(p=>p.lines).flatMap(l=>l.words.map((x,n)=>({x:/ukr|rus/.test(langs)&&(/^N[¢°º]\.?$/.test(x.text)||/^([МM][еeоo]|N[eеoо9])$/.test(x.text)&&/^\d/.test(l.words[n+1]?.text||''))?{...x,text:'№'}:x,l}))).filter(({x})=>x.confidence>30&&x.text.trim()); words+=ws.length;
      await inPage(L,pages[i],{w:v.width,h:v.height,tr:v.transform},()=>{ const lz=new Map(); for(const {x,l} of ws){ const z=(x.bbox.x1-x.bbox.x0)/k/(font.widthOfTextAtSize(x.text,1)||1); lz.has(l)?lz.get(l).push(z):lz.set(l,[z]); } for(const a of lz.values()) a.sort((p,q)=>p-q); for(const {x,l} of ws){ const W=(x.bbox.x1-x.bbox.x0)/k,a=lz.get(l),size=Math.max(1,a[a.length>>1]); pages[i].pushOperators(L.setCharacterSqueeze(Math.min(300,Math.max(30,W/(font.widthOfTextAtSize(x.text,size)||1)*100)))); const y=v.height-(l.baseline?(l.baseline.y0+l.baseline.y1)/2:x.bbox.y1)/k; pages[i].drawText(x.text+' ',{x:x.bbox.x0/k,y,size,font,renderMode:L.TextRenderingMode.Invisible}); } }); pg.cleanup(); } });
    return {bytes:words?await save(doc):bytes,words};
  } finally{ await w.terminate(); }
}
