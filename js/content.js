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

/** Goes through a page. Without edits: fills list. With edits (n -> [objects]): the new content is put into the page */
function walk(L,doc,page,base,list,edits,pics){
  const N=L.PDFName.of,x=doc.context; let n=0,names=0;
  const dec=s=>s instanceof L.PDFRawStream?L.decodePDFRawStream(s).decode():s.getUnencodedContents?.()||s.getContents(),str=b=>{ let r=''; for(let i=0;i<b.length;i+=8192) r+=String.fromCharCode.apply(null,b.subarray(i,i+8192)); return r; },raw=s=>{ const b=new Uint8Array(s.length); for(let i=0;i<s.length;i++) b[i]=s.charCodeAt(i); return b; };
  const own=res=>{ let d=null; return {put(ref){ if(!d){ d=(res||x.obj({})).clone(x); const xo=d.lookup(N('XObject')); d.set(N('XObject'),xo instanceof L.PDFDict?xo.clone(x):x.obj({})); } const k='Ed'+(++names)+'x'; d.lookup(N('XObject')).set(N(k),ref); return '/'+k; },get res(){ return d; }}; };
  const run=(src,res,ctm,clip,deep)=>{
    let out='',pos=0,hit=false,S={ctm,clip,g:{fs:'',fill:'',ss:'',stroke:''},fc:'#000000',sc:'#000000',sw:1},subs=[],start=-1,W=''; const st=[],late=[],my=own(res),xo=res?.lookup(N('XObject'));
    const cut=(o,s)=>{ out+=src.slice(pos,o.from)+s; pos=o.to; hit=true; };
    const draw=e=>{ const D=S.ctm[0]*S.ctm[3]-S.ctm[1]*S.ctm[2]; if(!D) return ''; const m=a=>a.map(f).join(' '),c=e.clip; return ` q ${m(mul(e.S,inv(S.ctm)))} cm ${c?`${f(c[0])} ${f(c[1])} ${f(c[2]-c[0])} ${f(c[3]-c[1])} re W n `:''}${m(e.ctm)} cm ${Object.values(e.g).join(' ')} ${e.body} Q `; };
    /** Commands that draw an element in its new place; what the present clip would hide waits until the clip ends */
    const place=(E,b,body)=>{ let r=''; for(const o of E||[]){ if(o.gone) continue; const s=moved(o),nb=box([[b[0],b[1]],[b[2],b[1]],[b[0],b[3]],[b[2],b[3]]].map(p=>pt(s,...p))),g={...S.g},k=Math.sqrt(Math.abs(S.ctm[0]*S.ctm[3]-S.ctm[1]*S.ctm[2]))||1; if(o.fill&&o.fill!==o.o0.fill) g.fill=rgb(o.fill)+' rg'; if(o.sw&&o.color!==o.o0.color) g.stroke=rgb(o.color)+' RG'; if(o.sw&&o.sw!==o.o0.sw) g.w=f(o.sw/k)+' w';
        const e={S:s,ctm:S.ctm,g,clip:holds(S.clip,b)?null:S.clip,body:o.src&&pics?.[o.src]?my.put(pics[o.src])+' Do':body,nb}; if(holds(S.clip,nb,1)||!st.length) r+=draw(e); else late.push(e); } return r; };
    for(const o of operators(src)){ const a=o.args.map(Number),k=o.op,s=()=>src.slice(o.from,o.to),add=(P,re)=>{ if(re||k==='m'||!subs.length) subs.push({from:o.from,to:o.to,pts:[],line:true,re}); const q=subs[subs.length-1]; q.to=o.to; for(let i=0;i<P.length;i+=2) q.pts.push(pt(S.ctm,P[i],P[i+1])); if(start<0) start=o.from; return q; };
      switch(k){
        case 'q': st.push({...S,g:{...S.g}}); break;
        case 'Q': if(st.length) S=st.pop(); if(late.length){ let r=''; for(let i=0;i<late.length;i++) if(!st.length||holds(S.clip,late[i].nb,1)) r+=draw(late.splice(i--,1)[0]); if(r) cut(o,'Q'+r); } break;
        case 'cm': if(a.length===6&&a.every(isFinite)) S.ctm=mul(a,S.ctm); break;
        case 'g': case 'rg': case 'k': S.fc=colour(a); S.g.fs=''; S.g.fill=s(); break;
        case 'G': case 'RG': case 'K': S.sc=colour(a); S.g.ss=''; S.g.stroke=s(); break;
        case 'cs': S.g.fs=s(); S.g.fill=''; S.fc='#000000'; break; case 'CS': S.g.ss=s(); S.g.stroke=''; S.sc='#000000'; break;
        case 'sc': case 'scn': S.fc=colour(a); S.g.fill=s(); break; case 'SC': case 'SCN': S.sc=colour(a); S.g.stroke=s(); break;
        case 'w': S.sw=a[0]; S.g.w=s(); break; case 'J': case 'j': case 'M': case 'd': S.g[k]=s(); break; case 'gs': S.g.gs=(S.g.gs||'')+' '+s(); break;
        case 'm': case 'l': add(a); break; case 'c': case 'v': case 'y': add(a).line=false; break; case 'h': if(subs.length) subs[subs.length-1].to=o.to; break;
        case 're': add([a[0],a[1],a[0]+a[2],a[1],a[0]+a[2],a[1]+a[3],a[0],a[1]+a[3]],true); break;
        case 'W': case 'W*': W=k; break;
        case 'Do': case 'EI': case 'BI': {
          const nm=o.args[0]?.slice(1),ref=k==='Do'&&xo instanceof L.PDFDict?xo.get(N(nm.replace(/#([0-9a-f]{2})/gi,(m,h)=>String.fromCharCode(parseInt(h,16))))):null,q=ref&&x.lookup(ref),ty=q?.dict?.lookup(N('Subtype'));
          if(k==='Do'&&ty===N('Form')){ if(deep>6) break; const num=key=>q.dict.lookup(N(key))?.asArray?.().map(v=>x.lookup(v).asNumber()),M=mul(num('Matrix')||[1,0,0,1,0,0],S.ctm),B=num('BBox'),c=B?cross(S.clip,box([[B[0],B[1]],[B[2],B[1]],[B[0],B[3]],[B[2],B[3]]].map(p=>pt(M,...p)))):S.clip,r=run(str(dec(q)),q.dict.lookup(N('Resources'))||res,M,c,deep+1); if(r){ const z=x.flateStream(raw(r.src)); for(const [key,v] of q.dict.entries()) if(!['Length','Filter','DecodeParms'].includes(key.decodeText())) z.dict.set(key,v); if(r.res) z.dict.set(N('Resources'),r.res); cut(o,my.put(x.register(z))+' Do'); } break; }
          if(k==='Do'&&ty!==N('Image')) break; const id=n++,b0=box([[0,0],[1,0],[0,1],[1,1]].map(p=>pt(S.ctm,...p))),b=cross(S.clip,b0); if(list&&b[2]-b[0]>1&&b[3]-b[1]>1) list.push({n:id,k:'image',b}); const E=edits?.get(id+''); if(E) cut(o,place(E,b,s())); break; }
        default: if(k!=='n'&&!PAINT.has(k)) break; {
          const all=subs,w=W,from=start; subs=[]; start=-1; W=''; if(!all.length) break; const B=all.map(q=>box(q.pts));
          if(PAINT.has(k)){ const id=n++,sk=Math.sqrt(Math.abs(S.ctm[0]*S.ctm[3]-S.ctm[1]*S.ctm[2])),sw=STROKE.test(k)?Math.max(.1,S.sw*sk):0,F=FILL.test(k),nest=()=>all.length<400&&B.some((p,i)=>B.some((q,j)=>i!==j&&holds(p,q,.01)));
            const parts=all.length>1&&all.every(q=>q.line&&q.pts.length<=(F?5:2)||q.re)&&!nest(),grow=b=>[b[0]-sw/2,b[1]-sw/2,b[2]+sw/2,b[3]+sw/2],push=(key,b,P)=>{ const c=cross(S.clip,grow(b)); if(c[2]-c[0]>0&&c[3]-c[1]>0) list.push({n:key,k:'path',b:c,P,F,sw,fill:F?S.fc:null,color:S.sc}); };
            if(list) parts?all.forEach((q,i)=>push(id+'.'+i,B[i],[q.pts])):push(id+'',B.reduce((a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]),all.map(q=>q.pts));
            if(edits){ const o2={from,to:o.to},path=src.slice(from,all[all.length-1].to),tail=w?` ${path} ${w} n `:''; const E=edits.get(id+'');
              if(E) cut(o2,place(E,cross(S.clip,grow(box(B.flatMap(b=>[[b[0],b[1]],[b[2],b[3]]])))),path+' '+k)+tail);
              else if(parts){ const ed=all.map((q,i)=>edits.get(id+'.'+i)); if(ed.some(Boolean)){ const keep=all.filter((q,i)=>!ed[i]).map(q=>src.slice(q.from,q.to)).join(' '); cut(o2,(keep?` ${keep} ${k} `:'')+all.map((q,i)=>ed[i]?place(ed[i],cross(S.clip,grow(B[i])),src.slice(q.from,q.to)+' '+k):'').join('')+tail); } } } }
          if(w) S.clip=cross(S.clip,box(B.flatMap(b=>[[b[0],b[1]],[b[2],b[3]]]))); } } }
    if(!hit) return null; out+=src.slice(pos); for(const e of late) out+=draw(e); return {src:out,res:my.res}; };
  const co=page.node.lookup(N('Contents')),parts=co instanceof L.PDFArray?co.asArray().map(r=>x.lookup(r)):co?[co]:[],R=page.node.getInheritableAttribute(N('Resources')),r=run(parts.map(s=>str(dec(s))).join('\n'),R&&x.lookup(R),base,null,0);
  if(r){ page.node.set(N('Contents'),x.register(x.flateStream(raw(r.src)))); if(r.res) page.node.set(N('Resources'),r.res); }
}
export async function elements(bytes,p,tr){ const L=await ops.lib(),doc=await ops.load(bytes),l=[]; walk(L,doc,doc.getPages()[p],tr,l); return l; }
/** The element under a point: the smallest of those that are hit; e = how near a thin line has to be */
export function under(list,x,y,e,W,H){
  const seg=([ax,ay],[bx,by])=>{ const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1))); return Math.hypot(ax+dx*t-x,ay+dy*t-y); },inside=P=>{ let r=false; for(let i=0,j=P.length-1;i<P.length;j=i++) if((P[i][1]>y)!==(P[j][1]>y)&&x<(P[j][0]-P[i][0])*(y-P[i][1])/(P[j][1]-P[i][1])+P[i][0]) r=!r; return r; };
  let best=null,ba=1e12; for(const q of list){ const b=q.b; if(x<b[0]-e||x>b[2]+e||y<b[1]-e||y>b[3]+e) continue; const thin=Math.min(b[2]-b[0],b[3]-b[1])<e; let hit=q.k==='image'?holds(b,[x,y,x,y],0):thin&&q.F||q.F&&q.P.some(inside); if(!hit&&q.sw) hit=q.P.some(P=>P.some((p,i)=>i?seg(P[i-1],p)<e+q.sw/2:P.length>2&&seg(P[P.length-1],p)<e+q.sw/2)); if(!hit) continue;
    const a=(b[2]-b[0]+e)*(b[3]-b[1]+e)*(q.k==='path'&&(b[2]-b[0])*(b[3]-b[1])>W*H*.9?1e3:1); if(a<=ba){ ba=a; best=q; } }
  return best;
}
export const EDITS=['elem','tsize'];
/** Changes of page p of the document, whose number was op when the changes were made */
export async function change(bytes,p,op,objs,info,assets){
  const el=objs.filter(o=>o.p===op&&o.t==='elem'),sz=objs.filter(o=>o.p===op&&o.t==='tsize');
  if(el.length){ const L=await ops.lib(),doc=await ops.load(bytes),m=new Map(),pics={}; for(const o of el){ const k=o.n+''; m.has(k)?m.get(k).push(o):m.set(k,[o]); if(o.src&&!o.gone&&!pics[o.src]){ const a=assets[o.src]; pics[o.src]=(await (a.type==='image/png'?doc.embedPng(a.bytes):doc.embedJpg(a.bytes))).ref; } } walk(L,doc,doc.getPages()[p],info.tr,null,m,pics); await doc.flush(); bytes=await ops.finish(L,doc); }
  for(const o of sz) bytes=(await inPlace(bytes,o.k,{page:p,x:o.x,y:o.y,w:o.w,h:o.h})).bytes;
  return bytes;
}
