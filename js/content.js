// Pictures, lines and fills that are already in the file: find them under the finger, move, resize, recolour, replace, delete.
// The page's own drawing commands are changed, so quality and the order of layers stay as they were
import * as ops from './ops.js';
import {operators,mul,inv,f,inPlace} from './scale.js';
const PAINT=new Set(['f','F','f*','B','B*','b','b*','S','s']),FILL=/^(f|F|f\*|B|B\*|b|b\*)$/,STROKE=/^(B|B\*|b|b\*|S|s)$/;
const box=P=>{ let a=1e9,b=1e9,c=-1e9,d=-1e9; for(const [x,y] of P){ if(x<a) a=x; if(x>c) c=x; if(y<b) b=y; if(y>d) d=y; } return [a,b,c,d]; };
const cross=(a,b)=>!a?b:!b?a:[Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])];
const holds=(a,b,e=.5)=>!a||b[0]>=a[0]-e&&b[1]>=a[1]-e&&b[2]<=a[2]+e&&b[3]<=a[3]+e;
const pt=(m,x,y)=>[x*m[0]+y*m[2]+m[4],x*m[1]+y*m[3]+m[5]];
const h2=v=>Math.round(Math.max(0,Math.min(1,v))*255).toString(16).padStart(2,'0');
const colour=a=>{ if(!a.length||!a.every(isFinite)) return '#808080'; const [c,m,y,k]=a; return '#'+(a.length===1?[c,c,c]:a.length===3?a:a.length===4?[(1-c)*(1-k),(1-m)*(1-k),(1-y)*(1-k)]:[.5,.5,.5]).map(h2).join(''); };
const rgb=c=>[1,3,5].map(i=>f(parseInt(c.slice(i,i+2),16)/255)).join(' ');
/** Old place of an element -> new one, in page space */
export const moved=o=>{ const c=o.o0,r=(o.r||0)*Math.PI/180,cs=Math.cos(r),sn=Math.sin(r); return mul(mul(mul([1,0,0,1,-c.x-c.w/2,-c.y-c.h/2],[o.w/c.w,0,0,o.h/c.h,0,0]),[cs,sn,-sn,cs,0,0]),[1,0,0,1,o.x+o.w/2,o.y+o.h/2]); };

const RES={Tf:'Font',gs:'ExtGState',cs:'ColorSpace',CS:'ColorSpace',scn:'Pattern',SCN:'Pattern',Do:'XObject',sh:'Shading',BDC:'Properties',DP:'Properties'};
const KEEP=new Set(['Tf','Tc','Tw','Tz','TL','Ts','Tr','g','G','rg','RG','k','K','cs','CS','sc','SC','scn','SCN','w','J','j','M','d','gs','ri','i']);
/** Goes through a page and gives every picture, drawing and piece of text a key, in the order of drawing.
    list: is filled with what was found; edits: key -> [objects]; order: {moved: Set, after: Map key -> [keys], first: [keys]} */
function walk(L,doc,page,base,{list,edits,pics,order}={}){
  const N=L.PDFName.of,x=doc.context; let n=0,tn=0,names=0,cap=null;
  const dec=s=>s instanceof L.PDFRawStream?L.decodePDFRawStream(s).decode():s.getUnencodedContents?.()||s.getContents(),str=b=>{ let r=''; for(let i=0;i<b.length;i+=8192) r+=String.fromCharCode.apply(null,b.subarray(i,i+8192)); return r; },raw=s=>{ const b=new Uint8Array(s.length); for(let i=0;i<s.length;i++) b[i]=s.charCodeAt(i); return b; };
  const clean=k=>k.replace(/#([0-9a-f]{2})/gi,(m,h)=>String.fromCharCode(parseInt(h,16)));
  // resources of the stream being written; commands taken from another stream bring theirs along
  const own=res=>{ let d=null; const seen=new Map(),put=(ref,cat='XObject')=>{ if(!d) d=(res||x.obj({})).clone(x); if(!seen.has(cat)){ const c=d.lookup(N(cat)); d.set(N(cat),c instanceof L.PDFDict?c.clone(x):x.obj({})); seen.set(cat,new Map()); } const m=seen.get(cat); if(m.has(ref)) return m.get(ref); const k='Ed'+(++names)+'x'; d.lookup(N(cat)).set(N(k),ref); m.set(ref,'/'+k); return '/'+k; };
    return {put,bring(src,from){ if(from===res||!src) return src; let out='',pos=0; for(const o of operators(src)){ const cat=RES[o.op],i=!cat?-1:o.op==='Tf'||o.op==='gs'||o.op==='Do'||o.op==='sh'||/^cs$/i.test(o.op)?0:o.args.length-1,nm=o.args[i]; if(nm?.[0]!=='/') continue; const v=from?.lookup(N(cat)),ref=v instanceof L.PDFDict&&v.get(N(clean(nm.slice(1)))); if(!ref) continue; const q=src.slice(o.from,o.to),at=q.lastIndexOf(nm); out+=src.slice(pos,o.from)+q.slice(0,at)+put(ref,cat)+q.slice(at+nm.length); pos=o.to; } return out+src.slice(pos); },get res(){ return d; }}; };
  const run=(src,res,ctm,clip,deep,g0,pre)=>{
    let out='',pos=0,hit=false,S={ctm,clip,g:{...g0},fc:'#000000',sc:'#000000',sw:1},subs=[],start=-1,W='',late=[],bt=null; const st=[],my=own(res),xo=res?.lookup(N('XObject'));
    const cut=(o,s)=>{ if(cap) return; out+=src.slice(pos,o.from)+s; pos=o.to; hit=true; },gs=(k,v)=>{ S.g[k]=v?{s:v,res}:null; };
    const draw=e=>{ const D=S.ctm[0]*S.ctm[3]-S.ctm[1]*S.ctm[2]; if(!D) return ''; const m=a=>a.map(f).join(' '),c=e.clip; return ` q ${m(mul(e.S,inv(S.ctm)))} cm ${c?`${f(c[0])} ${f(c[1])} ${f(c[2]-c[0])} ${f(c[3]-c[1])} re W n `:''}${m(e.ctm)} cm ${Object.values(e.g).filter(Boolean).map(v=>my.bring(v.s,v.res)).join(' ')} ${e.pic?my.put(e.pic)+' Do':my.bring(e.body,e.res)} Q `; };
    /** What the present clip would hide waits until the clip ends */
    const emit=l=>{ let r=''; for(const e of l) if(holds(S.clip,e.nb,1)||!st.length&&!deep) r+=draw(e); else late.push(e); return r; };
    const make=(E,b,body)=>(E||[null]).filter(o=>!o?.gone&&!o?.hid).map(o=>{ const s=o?moved(o):[1,0,0,1,0,0],nb=box([[b[0],b[1]],[b[2],b[1]],[b[0],b[3]],[b[2],b[3]]].map(p=>pt(s,...p))),g={...S.g},k=Math.sqrt(Math.abs(S.ctm[0]*S.ctm[3]-S.ctm[1]*S.ctm[2]))||1; if(o?.fill&&o.fill!==o.o0.fill) g.fill={s:rgb(o.fill)+' rg',res}; if(o?.sw&&o.color!==o.o0.color) g.stroke={s:rgb(o.color)+' RG',res}; if(o?.sw&&o.sw!==o.o0.sw) g.w={s:f(o.sw/k)+' w',res};
      return {S:s,ctm:S.ctm,g,clip:holds(S.clip,b)?null:S.clip,pic:o?.src&&pics?.[o.src],body,res,nb}; });
    const mv=key=>order?.moved.has(key),follow=key=>order?.after.get(key)?.flatMap(k=>order.cap.get(k)||[]);
    /** One element: where = its commands, stay = what must remain of them; returns nothing when the element was not touched */
    const item=(key,where,b,body,stay='')=>{ if(cap){ if(mv(key)) cap.set(key,make(edits?.get(key),b,body)); return; } const E=edits?.get(key),F=follow(key); if(!E&&!F&&!mv(key)) return; cut(where,(mv(key)?stay:E?stay+emit(make(E,b,body)):src.slice(where.from,where.to))+(F?emit(F):'')); };
    if(pre&&!cap) out=emit(pre()),hit=!!out;
    for(const o of operators(src)){ const a=o.args.map(Number),k=o.op,s=()=>src.slice(o.from,o.to),add=(P,re)=>{ if(re||k==='m'||!subs.length) subs.push({from:o.from,to:o.to,pts:[],line:true,re}); const q=subs[subs.length-1]; q.to=o.to; for(let i=0;i<P.length;i+=2) q.pts.push(pt(S.ctm,P[i],P[i+1])); if(start<0) start=o.from; return q; };
      if(bt){ if(KEEP.has(k)) bt.keep+=s()+' '; if(k==='Tm'&&a.length===6){ bt.tm=a; bt.fresh=true; } else if(k==='Td'||k==='TD'){ if(k==='TD') bt.tl=-a[1]; bt.tm=mul([1,0,0,1,a[0],a[1]],bt.tm); bt.fresh=true; } else if(k==='TL') bt.tl=a[0]; else if(k==='T*'||k==="'"||k==='"'){ bt.tm=mul([1,0,0,1,0,-bt.tl],bt.tm); bt.fresh=true; } if(/^(Tj|TJ|'|")$/.test(k)&&bt.fresh){ bt.at.push(pt(S.ctm,bt.tm[4],bt.tm[5])); bt.fresh=false; } }
      switch(k){
        case 'BT': bt={from:o.from,at:[],keep:'',tm:[1,0,0,1,0,0],tl:S.tl||0,fresh:true,S:{...S,g:{...S.g}}}; break;
        case 'ET': { const q=bt; bt=null; if(!q?.at.length) break; const key='t'+tn++; S.tl=q.tl; if(list){ list.push({n:key,k:'text',at:q.at,clip:S.clip}); break; } const now=S,b=order?.boxes?.get(key)||edits?.get(key)?.map(e=>[e.o0.x,e.o0.y,e.o0.x+e.o0.w,e.o0.y+e.o0.h])[0]||box(q.at); S={...S,g:q.S.g}; const w={from:q.from,to:o.to},body=src.slice(q.from,o.to); if(cap||edits?.has(key)||mv(key)||order?.after.has(key)) item(key,w,b,body,q.keep); S={...S,g:now.g}; break; }
        case 'q': st.push({...S,g:{...S.g}}); break;
        case 'Q': if(st.length) S=st.pop(); if(late.length){ const l=late; late=[]; const r=emit(l); if(r) cut(o,'Q'+r); } break;
        case 'cm': if(a.length===6&&a.every(isFinite)) S.ctm=mul(a,S.ctm); break;
        case 'g': case 'rg': case 'k': S.fc=colour(a); gs('fs'); gs('fill',s()); break;
        case 'G': case 'RG': case 'K': S.sc=colour(a); gs('ss'); gs('stroke',s()); break;
        case 'cs': gs('fs',s()); gs('fill'); S.fc='#000000'; break; case 'CS': gs('ss',s()); gs('stroke'); S.sc='#000000'; break;
        case 'sc': case 'scn': S.fc=colour(a); gs('fill',s()); break; case 'SC': case 'SCN': S.sc=colour(a); gs('stroke',s()); break;
        case 'w': S.sw=a[0]; gs('w',s()); break; case 'J': case 'j': case 'M': case 'd': case 'Tf': case 'Tc': case 'Tw': case 'Tz': case 'TL': case 'Ts': case 'Tr': if(k==='TL') S.tl=a[0]; gs(k,s()); break; case 'gs': gs('gs',(S.g.gs?.res===res?S.g.gs.s:'')+' '+s()); break;
        case 'm': case 'l': add(a); break; case 'c': case 'v': case 'y': add(a).line=false; break; case 'h': if(subs.length) subs[subs.length-1].to=o.to; break;
        case 're': add([a[0],a[1],a[0]+a[2],a[1],a[0]+a[2],a[1]+a[3],a[0],a[1]+a[3]],true); break;
        case 'W': case 'W*': W=k; break;
        case 'Do': case 'EI': {
          const ref=k==='Do'&&xo instanceof L.PDFDict&&o.args[0]?xo.get(N(clean(o.args[0].slice(1)))):null,q=ref&&x.lookup(ref),ty=q?.dict?.lookup(N('Subtype'));
          if(k==='Do'&&ty===N('Form')){ if(deep>6) break; const num=key=>q.dict.lookup(N(key))?.asArray?.().map(v=>x.lookup(v).asNumber()),M=mul(num('Matrix')||[1,0,0,1,0,0],S.ctm),B=num('BBox'),c=B?cross(S.clip,box([[B[0],B[1]],[B[2],B[1]],[B[0],B[3]],[B[2],B[3]]].map(p=>pt(M,...p)))):S.clip,r=run(str(dec(q)),q.dict.lookup(N('Resources'))||res,M,c,deep+1,S.g); if(r){ let nm=s(); if(r.src!=null){ const z=x.flateStream(raw(r.src)); for(const [key,v] of q.dict.entries()) if(!['Length','Filter','DecodeParms'].includes(key.decodeText())) z.dict.set(key,v); if(r.res) z.dict.set(N('Resources'),r.res); nm=my.put(x.register(z))+' Do'; } cut(o,nm+emit(r.late)); } break; }
          if(k==='Do'&&ty!==N('Image')) break; const key=n++ +'',b0=box([[0,0],[1,0],[0,1],[1,1]].map(p=>pt(S.ctm,...p))),b=cross(S.clip,b0); if(list){ if(b[2]-b[0]>1&&b[3]-b[1]>1) list.push({n:key,k:'image',b,ref}); break; } item(key,o,b,s()); break; }
        default: if(k!=='n'&&!PAINT.has(k)) break; {
          const all=subs,w=W,from=start; subs=[]; start=-1; W=''; if(!all.length) break; const B=all.map(q=>box(q.pts));
          if(PAINT.has(k)){ const id=n++,sk=Math.sqrt(Math.abs(S.ctm[0]*S.ctm[3]-S.ctm[1]*S.ctm[2])),sw=STROKE.test(k)?Math.max(.1,S.sw*sk):0,F=FILL.test(k),nest=()=>all.length<400&&B.some((p,i)=>B.some((q,j)=>i!==j&&holds(p,q,.01)));
            const parts=all.length>1&&all.every(q=>q.line&&q.pts.length<=(F?5:2)||q.re)&&!nest(),grow=b=>[b[0]-sw/2,b[1]-sw/2,b[2]+sw/2,b[3]+sw/2],push=(key,b,P)=>{ const c=cross(S.clip,grow(b)); if(c[2]-c[0]>0&&c[3]-c[1]>0) list.push({n:key,k:'path',b:c,P,F,sw,fill:F?S.fc:null,color:S.sc}); };
            const bb=()=>B.reduce((a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]);
            if(list) parts?all.forEach((q,i)=>push(id+'.'+i,B[i],[q.pts])):push(id+'',bb(),all.map(q=>q.pts));
            else if(edits||order){ const o2={from,to:o.to},path=src.slice(from,all[all.length-1].to),tail=w?` ${path} ${w} n `:'';
              if(!parts){ if(w&&(edits?.has(id+'')||mv(id+''))&&!cap){ const E=edits?.get(id+''),F=follow(id+''); cut(o2,(mv(id+'')?'':emit(make(E,cross(S.clip,grow(bb())),path+' '+k)))+tail+(F?emit(F):'')); } else item(id+'',o2,cross(S.clip,grow(bb())),path+' '+k); }
              else { const K=all.map((q,i)=>id+'.'+i),body=q=>src.slice(q.from,q.to)+' '+k,bx=i=>cross(S.clip,grow(B[i])); if(cap) K.forEach((key,i)=>mv(key)&&cap.set(key,make(edits?.get(key),bx(i),body(all[i])))); else { const own=key=>edits?.has(key)||mv(key); if(K.some(key=>own(key)||order?.after.has(key))){ const keep=all.filter((q,i)=>!own(K[i])).map(q=>src.slice(q.from,q.to)).join(' '); cut(o2,(keep?` ${keep} ${k} `:'')+K.map((key,i)=>edits?.has(key)&&!mv(key)?emit(make(edits.get(key),bx(i),body(all[i]))):'').join('')+tail+K.map(key=>{ const F=follow(key); return F?emit(F):''; }).join('')); } } } } }
          if(w) S.clip=cross(S.clip,box(B.flatMap(b=>[[b[0],b[1]],[b[2],b[3]]]))); } } }
    if(!hit&&!late.length) return null; if(hit) out+=src.slice(pos); if(!deep){ while(st.length){ S=st.pop(); out+=' Q '; hit=true; } for(const e of late) out+=draw(e); late=[]; } return {src:hit?out:null,res:my.res,late}; };
  const co=page.node.lookup(N('Contents')),parts=co instanceof L.PDFArray?co.asArray().map(r=>x.lookup(r)):co?[co]:[],R=page.node.getInheritableAttribute(N('Resources')),go=()=>run(parts.map(s=>str(dec(s))).join('\n'),R&&x.lookup(R),base,null,0,{},()=>(order?.first||[]).flatMap(k=>order.cap.get(k)||[]));
  // what changes its place is read first and written on the second way
  if(order){ cap=order.cap=new Map(order.extra); if(order.moved.size) go(); cap=null; n=tn=0; }
  const r=go(); if(r?.src!=null&&!list){ page.node.set(N('Contents'),x.register(x.flateStream(raw(r.src)))); if(r.res) page.node.set(N('Resources'),r.res); }
}
/** Everything on a page from the bottom to the top; pg = the same page in pdf.js, for the words */
export async function elements(bytes,p,tr,pg){ const L=await ops.lib(),doc=await ops.load(bytes),l=[]; walk(L,doc,doc.getPages()[p],tr,{list:l});
  const it=[]; for(const i of (await pg.getTextContent()).items){ if(!i.str?.trim()) continue; const m=mul(i.transform,tr),z=Math.hypot(m[2],m[3]),c=Math.hypot(m[0],m[1])||1,u=[m[0]/c*i.width,m[1]/c*i.width],h=[m[2]/(z||1)*z,m[3]/(z||1)*z]; it.push({s:i.str,x:m[4],y:m[5],b:box([[m[4]-h[0]*.25,m[5]-h[1]*.25],[m[4]+h[0]*.95,m[5]+h[1]*.95],[m[4]+u[0]-h[0]*.25,m[5]+u[1]-h[1]*.25],[m[4]+u[0]+h[0]*.95,m[5]+u[1]+h[1]*.95]])}); }
  // words belong to the block that starts nearest to the left of them on the same line
  const own=new Map(); for(const w of it){ let b=null,e=1e9; for(const q of l) if(q.k==='text') for(const [X,Y] of q.at){ const d=Math.abs(Y-w.y)*4+(X<=w.x+1?w.x-X:(X-w.x)*6); if(d<e-.01||Math.abs(d-e)<=.01){ e=d; b=q; } } if(b){ own.has(b)?own.get(b).push(w):own.set(b,[w]); } }
  return l.filter(q=>{ if(q.k!=='text') return true; const W=own.get(q); if(!W) return false; q.s=W.map(w=>w.s).join(' ').replace(/\s+/g,' ').trim(); q.b=box(W.flatMap(w=>[[w.b[0],w.b[1]],[w.b[2],w.b[3]]])); if(q.clip) q.b=cross(q.clip,q.b); q.sz=Math.min(...W.map(w=>w.b[3]-w.b[1])); return q.b[2]>q.b[0]&&q.b[3]>q.b[1]; }); }
/** Small pictures of the page's own images: key -> address */
export async function thumbs(bytes,p,list){ const im=list.filter(q=>q.ref).slice(0,40),r=new Map(); if(!im.length) return r; const L=await ops.lib(),doc=await ops.load(bytes),x=doc.context,N=L.PDFName.of,pages=[]; for(const q of im){ const w=q.b[2]-q.b[0],h=q.b[3]-q.b[1],k=88/Math.max(w,h),pg=doc.addPage([Math.max(8,w*k),Math.max(8,h*k)]); pg.node.set(N('Resources'),x.obj({XObject:{I:q.ref}})); pg.node.set(N('Contents'),x.register(x.flateStream(`${f(pg.getWidth())} 0 0 ${f(pg.getHeight())} 0 0 cm /I Do`))); pages.push(pg); }
  await doc.flush(); ops.setPages(L,doc,pages); await ops.withPdf(await ops.finish(L,doc),async pdf=>{ for(const [i,q] of im.entries()){ const c=await ops.renderPage(await pdf.getPage(i+1),1); r.set(q.n,c.toDataURL()); c.width=0; } }); return r; }
/** Backgrounds as large as the page at the very bottom: nothing is sent behind them */
export const ground=(list,W,H)=>{ let n=0; while(n<list.length&&list[n].k!=='text'&&(list[n].b[2]-list[n].b[0])*(list[n].b[3]-list[n].b[1])>W*H*.85) n++; return n; };
/** New order of keys against the old one: as few elements as possible change their place */
function plan(old,keys){ const at=new Map(old.map((k,i)=>[k,i])),P=keys.filter(k=>at.has(k)),v=P.map(k=>at.get(k)),tail=[],prev=[]; v.forEach((a,i)=>{ let l=0,h=tail.length; while(l<h){ const m=l+h>>1; v[tail[m]]<a?l=m+1:h=m; } prev[i]=l?tail[l-1]:-1; tail[l]=i; }); const stay=new Set(); for(let i=tail.length?tail[tail.length-1]:-1;i>=0;i=prev[i]) stay.add(i);
  const r={moved:new Set(),after:new Map(),first:[]}; let u=null; P.forEach((k,i)=>{ if(stay.has(i)){ u=k; return; } r.moved.add(k); if(u==null) r.first.push(k); else r.after.has(u)?r.after.get(u).push(k):r.after.set(u,[k]); }); return r.moved.size?r:null; }
/** The element under a point: the smallest of those that are hit; e = how near a thin line has to be */
export function under(list,x,y,e,W,H){
  const seg=([ax,ay],[bx,by])=>{ const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1))); return Math.hypot(ax+dx*t-x,ay+dy*t-y); },inside=P=>{ let r=false; for(let i=0,j=P.length-1;i<P.length;j=i++) if((P[i][1]>y)!==(P[j][1]>y)&&x<(P[j][0]-P[i][0])*(y-P[i][1])/(P[j][1]-P[i][1])+P[i][0]) r=!r; return r; };
  let best=null,ba=1e12; for(const q of list){ const b=q.b; if(x<b[0]-e||x>b[2]+e||y<b[1]-e||y>b[3]+e) continue; const thin=Math.min(b[2]-b[0],b[3]-b[1])<e; if(q.k==='text') continue; let hit=q.k==='image'?holds(b,[x,y,x,y],0):thin&&q.F||q.F&&q.P.some(inside); if(!hit&&q.sw) hit=q.P.some(P=>P.some((p,i)=>i?seg(P[i-1],p)<e+q.sw/2:P.length>2&&seg(P[P.length-1],p)<e+q.sw/2)); if(!hit) continue;
    const a=(b[2]-b[0]+e)*(b[3]-b[1]+e)*(q.k==='path'&&(b[2]-b[0])*(b[3]-b[1])>W*H*.9?1e3:1); if(a<=ba){ ba=a; best=q; } }
  return best;
}
/** Objects that change the content of the page itself */
export const inside=o=>o.t==='elem'||o.t==='tsize'||o.t==='order'||!!o.under;
/** Changes of page p of the document, whose number was op when the changes were made */
export async function change(bytes,p,op,objs,info,assets){
  const L=await ops.lib(),mine=objs.filter(o=>o.p===op),el=mine.filter(o=>o.t==='elem'),sz=mine.filter(o=>o.t==='tsize'),od=mine.find(o=>o.t==='order'),low=mine.filter(o=>o.under&&!o.hid);
  if(el.length||od){ const doc=await ops.load(bytes),m=new Map(),pics={}; for(const o of el){ const k=o.n+''; m.has(k)?m.get(k).push(o):m.set(k,[o]); if(o.src&&!o.gone&&!pics[o.src]){ const a=assets[o.src]; pics[o.src]=(await (a.type==='image/png'?doc.embedPng(a.bytes):doc.embedJpg(a.bytes))).ref; } } const order=od&&plan(od.old,od.keys); if(order) order.boxes=new Map(Object.entries(od.boxes)); walk(L,doc,doc.getPages()[p],info.tr,{edits:m,pics,order}); await doc.flush(); bytes=await ops.finish(L,doc); }
  if(low.length){ const b=await L.PDFDocument.create(); b.addPage([info.w,info.h]); const lay=await ops.bake(new Uint8Array(await b.save()),low.map(({under,...o})=>({...o,p:0})),[{w:info.w,h:info.h,tr:[1,0,0,-1,0,info.h]}],assets),doc=await ops.load(bytes),page=doc.getPages()[p],[e]=await doc.embedPdf(lay); await doc.flush(); const list=[]; walk(L,doc,page,info.tr,{list}); const n=ground(list,info.w,info.h);
    walk(L,doc,page,info.tr,{order:{moved:new Set(),after:new Map(n?[[list[n-1].n,['low']]]:[]),first:n?[]:['low'],extra:[['low',[{S:[1,0,0,1,0,0],ctm:[1,0,0,-1,0,info.h],g:{},clip:null,pic:e.ref,nb:[0,0,info.w,info.h]}]]]}}); await doc.flush(); bytes=await ops.finish(L,doc); }
  for(const o of sz) bytes=(await inPlace(bytes,o.k,{page:p,x:o.x,y:o.y,w:o.w,h:o.h})).bytes;
  return bytes;
}
