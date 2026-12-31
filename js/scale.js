// Another text size on the same page: letters change where they stand, frames, colours and pictures do not move
import * as ops from './ops.js';
import {free,busyText} from './util.js';
import {t} from './i18n.js';
import {pageItems,pictures,toLines,visible} from './resize.js';
export const mul=(a,b)=>[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]]; // a first, then b
export const inv=m=>{ const D=m[0]*m[3]-m[1]*m[2]; return [m[3]/D,-m[1]/D,-m[2]/D,m[0]/D,(m[2]*m[5]-m[3]*m[4])/D,(m[1]*m[4]-m[0]*m[5])/D]; };
export const f=v=>{ const s=(+v).toFixed(5).replace(/\.?0+$/,''); return s==='-0'?'0':s; };

/** Operators of a content stream: {op, args, from, to}; strings, arrays and dictionaries stay as source text */
export function* operators(s){
  const N=s.length,sp=/[\0\t\n\f\r ]/,dl=/[\0\t\n\f\r ()<>\[\]{}\/%]/; let i=0,args=[],from=-1;
  const str=()=>{ let d=0; for(;i<N;i++){ const c=s[i]; if(c==='\\') i++; else if(c==='(') d++; else if(c===')'&&!--d){ i++; return; } } };
  const nest=()=>{ let d=0; while(i<N){ const c=s[i]; if(c==='('){ str(); continue; } if(c==='%'){ while(i<N&&s[i]!=='\n'&&s[i]!=='\r') i++; continue; } if(c==='<'&&s[i+1]!=='<'){ i=s.indexOf('>',i)+1||N; continue; } if(c==='['){ d++; i++; } else if(c===']'){ d--; i++; } else if(c==='<'){ d++; i+=2; } else if(c==='>'){ d--; i+=2; } else i++; if(d<=0) return; } };
  while(i<N){ const c=s[i]; if(sp.test(c)){ i++; continue; } if(c==='%'){ while(i<N&&s[i]!=='\n'&&s[i]!=='\r') i++; continue; }
    const a=i; if(from<0) from=a;
    if(c==='(') str(); else if(c==='['||c==='<'&&s[i+1]==='<') nest(); else if(c==='<') i=s.indexOf('>',i)+1||N; else if(c==='/'){ i++; while(i<N&&!dl.test(s[i])) i++; } else if(/[\])>{}]/.test(c)) i++;
    else { while(i<N&&!dl.test(s[i])) i++; const w=s.slice(a,i); if(!/^[+-]?[\d.]/.test(w)&&!/^(true|false|null)$/.test(w)){
        if(w==='BI'){ const m=/[\0\t\n\f\r ]ID[\0\t\n\f\r ]/g; m.lastIndex=i; const q=m.exec(s); if(!q) return; const e=/[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g; e.lastIndex=q.index+3; let z; while((z=e.exec(s))&&/[^\x09\x0a\x0d\x20-\x7e]/.test(s.slice(z.index+3,z.index+13))); if(!z) return; i=z.index+3; }
        yield {op:w==='BI'?'EI':w,args,from,to:i}; args=[]; from=-1; continue; } }
    args.push(s.slice(a,i)); }
}
/** One stream with every piece of text scaled by at(x,y,m) -> {k,x,y} in page space */
/** TJ array cut at wide jumps: [{src, off}], off in units of text space; g are the glyphs of the same operator */
function pieces(arr,g,z,tc,tw,th){
  const el=[]; let i=1; const e=arr.lastIndexOf(']'); while(i<e){ const c=arr[i]; if(c==='('){ let d=0,j=i; for(;j<e;j++){ if(arr[j]==='\\') j++; else if(arr[j]==='(') d++; else if(arr[j]===')'&&!--d) break; } el.push(arr.slice(i,j+1)); i=j+1; } else if(c==='<'){ const j=arr.indexOf('>',i); el.push(arr.slice(i,j+1)); i=j+1; } else if(/[+\-.\d]/.test(c)){ const m=/^[+\-.\d]+/.exec(arr.slice(i,i+40))[0]; el.push(+m); i+=m.length; } else i++; }
  const nums=g.filter(x=>typeof x==='number'); if(nums.length!==el.filter(x=>typeof x==='number').length) return null;
  const out=[{src:'',off:0}]; let x=0,n=0; const run=()=>{ while(n<g.length&&typeof g[n]!=='number'){ const q=g[n++]; if(q) x+=((q.width||0)/1000*z+tc+(q.isSpace?tw:0))*th; } };
  for(const q of el){ if(typeof q!=='number'){ out[out.length-1].src+=q; continue; } run(); n++; x-=q/1000*z*th; if(q<-200&&out[out.length-1].src) out.push({src:'',off:x}); else out[out.length-1].src+=` ${f(q)} `; }
  return out.filter(o=>/[(<]/.test(o.src));
}
function rewrite(src,base,at,form,under,show){
  let out='',pos=0,ctm=base,tm=[1,0,0,1,0,0],tl=0,fresh=false,put=false,fs=1,tc=0,tw=0,th=1,no=0; const st=[],n=o=>o.args.map(Number);
  const cut=(o,s)=>{ out+=src.slice(pos,o.from)+s; pos=o.to; };
  const set=()=>{ fresh=false; const w=mul(tm,ctm),z=at(w[4],w[5],w); if(z&&Math.abs(z.k-1)>.001){ const S=[z.k,0,0,z.k,z.x*(1-z.k),z.y*(1-z.k)],m=mul(mul(w,S),inv(ctm)); put=true; return m.map(f).join(' ')+' Tm '; } return tm.map(f).join(' ')+' Tm '; };
  for(const o of operators(src)){ const a=n(o);
    switch(o.op){
      case 'q': st.push([ctm,tl,fs,tc,tw,th]); break;
      case 'Q': if(st.length) [ctm,tl,fs,tc,tw,th]=st.pop(); break;
      case 'Tf': fs=a[1]; break; case 'Tc': tc=a[0]; break; case 'Tw': tw=a[0]; break; case 'Tz': th=a[0]/100; break;
      case 'cm': if(a.length===6&&a.every(isFinite)) ctm=mul(a,ctm); break;
      case 're': { const p=[[a[0],a[1]],[a[0]+a[2],a[1]+a[3]]].map(([x,y])=>[x*ctm[0]+y*ctm[2]+ctm[4],x*ctm[1]+y*ctm[3]+ctm[5]]),z=under(p); if(z&&Math.abs(z.k-1)>.001){ const S=mul(mul(ctm,[z.k,0,0,z.k,z.x*(1-z.k),z.y*(1-z.k)]),inv(ctm)); if(Math.abs(S[1])+Math.abs(S[2])<1e-6){ put=true; cut(o,`${f(a[0]*S[0]+S[4])} ${f(a[1]*S[3]+S[5])} ${f(a[2]*S[0])} ${f(a[3]*S[3])} re`); } } break; }
      case 'BT': tm=[1,0,0,1,0,0]; fresh=true; break;
      case 'TL': tl=a[0]||0; break;
      case 'Td': tm=mul([1,0,0,1,a[0],a[1]],tm); fresh=true; cut(o,''); break;
      case 'TD': tl=-a[1]; tm=mul([1,0,0,1,a[0],a[1]],tm); fresh=true; cut(o,`${f(tl)} TL`); break;
      case 'Tm': tm=a; fresh=true; cut(o,''); break;
      case 'T*': tm=mul([1,0,0,1,0,-tl],tm); fresh=true; cut(o,''); break;
      case 'TJ': { const g=show?.[no++],z=fresh&&g?.some?.(q=>q<-200)&&pieces(o.args[0],g,fs,tc,tw,th); if(z&&z.length>1){ const m=tm; let r=''; for(const q of z){ tm=mul([1,0,0,1,q.off,0],m); r+=`${set()}[${q.src}] TJ `; } tm=m; cut(o,r); } else if(fresh) cut(o,set()+src.slice(o.from,o.to)); break; }
      case 'Tj': no++; if(fresh) cut(o,set()+src.slice(o.from,o.to)); break;
      case "'": no++; tm=mul([1,0,0,1,0,-tl],tm); cut(o,`${set()}${o.args[0]} Tj`); break;
      case '"': no++; tc=a[1]; tw=a[0]; tm=mul([1,0,0,1,0,-tl],tm); cut(o,`${o.args[0]} Tw ${o.args[1]} Tc ${set()}${o.args[2]} Tj`); break;
      case 'Do': form?.(o.args[0],ctm); } }
  return put?out+src.slice(pos):null;
}
/** A line cut at the ruled lines it crosses: every cell of a table is a piece of its own */
function cells(D,W,H,k,l){
  const x0=Math.max(0,Math.floor(l.x*k)),x1=Math.min(W,Math.ceil((l.x+l.w)*k)),y0=Math.max(0,Math.floor((l.base-l.size)*k)),y1=Math.min(H,Math.ceil((l.base+l.size*.34)*k)),n=y1-y0; if(x1-x0<4||n<4) return [l]; const cnt=[],h={};
  for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++){ const i=(y*W+x)*4,q=(D[i]>>3)<<10|(D[i+1]>>3)<<5|D[i+2]>>3; h[q]=(h[q]||0)+1; } const g=+Object.entries(h).sort((a,b)=>b[1]-a[1])[0][0],B=[(g>>10)*8+4,(g>>5&31)*8+4,(g&31)*8+4];
  for(let x=x0;x<x1;x++){ let c=0,m=0; for(let y=y0;y<y1;y++){ const i=(y*W+x)*4; if(Math.max(Math.abs(D[i]-B[0]),Math.abs(D[i+1]-B[1]),Math.abs(D[i+2]-B[2]))>24){ c++; if(y>=y0+n*.16&&y<y1-n*.22) m++; } } cnt.push(c>=n*.97?2:m?1:0); }
  if(!cnt.includes(2)) return [l]; const out=[]; let a=-1,b=-1; const end=()=>{ if(b>a&&a>=0) out.push({...l,x:(x0+a)/k,w:(b-a+1)/k}); a=b=-1; }; cnt.forEach((c,i)=>{ if(c===2) end(); else if(c){ if(a<0) a=i; b=i; } }); end(); for(const o of out) o.s=l.s.slice(0,Math.max(1,Math.round(l.s.length*o.w/l.w))); return out.length?out:[l];
}
/** Free space around a line in the picture of the page, in points */
function room(D,W,H,k,l){
  const x0=Math.max(0,Math.floor(l.x*k)),x1=Math.min(W-1,Math.ceil((l.x+l.w)*k)),y0=Math.max(0,Math.floor((l.base-l.size*.78)*k)),y1=Math.min(H-1,Math.ceil((l.base+l.size*.24)*k)); if(x1<=x0||y1<=y0) return {l:0,r:0,u:0,d:0};
  const px=(x,y)=>(y*W+x)*4,h={}; for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){ const i=px(x,y),q=(D[i]>>3)<<10|(D[i+1]>>3)<<5|D[i+2]>>3; h[q]=(h[q]||0)+1; } const bg=+Object.entries(h).sort((a,b)=>b[1]-a[1])[0][0],B=[(bg>>10)*8+4,(bg>>5&31)*8+4,(bg&31)*8+4];
  const ink=(x,y)=>{ const i=px(x,y); return Math.abs(D[i]-B[0])>36||Math.abs(D[i+1]-B[1])>36||Math.abs(D[i+2]-B[2])>36; };
  const col=x=>{ let n=0; for(let y=y0;y<=y1;y++) if(ink(x,y)) n++; return n; },row=y=>{ let n=0; for(let x=x0;x<=x1;x++) if(ink(x,y)) n++; return n; };
  // other text may grow as well, so only half of the way to it is free; a ruled line or a border stays
  const go=(a,d,end,cnt,len)=>{ let n=0; for(let p=a+d;p!==end+d&&p>=0;p+=d,n++){ const c=cnt(p); if(c) return c>=len*.9?Math.max(0,n/k-.8):n/k*.5; } return Math.max(0,n/k-6); };
  const e=Math.max(1,Math.round(.6*k)); return {l:go(Math.max(0,x0-e),-1,0,col,y1-y0+1),r:go(Math.min(W-1,x1+e),1,W-1,col,y1-y0+1),u:go(y0,-1,0,row,x1-x0+1),d:go(y1,1,H-1,row,x1-x0+1)};
}
/** -> {bytes, part: share of the text that had no room for the whole change} */
export async function inPlace(bytes,k,area){
  const L=await ops.lib(),doc=await ops.load(bytes),N=L.PDFName.of,x=doc.context,pages=doc.getPages(),done=new Set(); let all=0,part=0;
  const dec=s=>s instanceof L.PDFRawStream?L.decodePDFRawStream(s).decode():s.getUnencodedContents?.()||s.getContents(),str=b=>{ let r=''; for(let i=0;i<b.length;i+=8192) r+=String.fromCharCode.apply(null,b.subarray(i,i+8192)); return r; },raw=s=>{ const b=new Uint8Array(s.length); for(let i=0;i<s.length;i++) b[i]=s.charCodeAt(i); return b; };
  await ops.withPdf(bytes,async pdf=>{ for(let i=0;i<pages.length;i++){ if(area&&area.page!==i) continue; if(!area) busyText(t('of',{a:i+1,b:pages.length})); const pg=await pdf.getPage(i+1),v=pg.getViewport({scale:1}),c=await ops.renderPage(pg,2.5,6e6),q=c.width/v.width,D=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data;
      if((await pictures(pg,v)).some(b=>(b.x1-b.x0)*(b.y1-b.y0)>v.width*v.height*.5)){ const n=(await pageItems(pg,v)).reduce((a,z)=>a+z.s.length,0)||1; all+=n; part+=n; free(c); pg.cleanup(); continue; } // a scan or a page with hidden data is a picture
      const segs=toLines(visible((await pageItems(pg,v)).filter(z=>!z.a),c,q)).flatMap(l=>l.segs.map(s=>({x:s.x,w:s.w,s:s.s,base:l.base,size:l.size}))).flatMap(s=>cells(D,c.width,c.height,q,s)); const same=(s,g)=>segs.filter(o=>o!==s&&Math.abs(g(o)-g(s))<1&&Math.abs(o.size-s.size)<.6).length;
      for(const s of segs){ const a=same(s,o=>o.x),b=same(s,o=>o.x+o.w),m=same(s,o=>o.x+o.w/2); s.al=b>a&&b>=m?1:m>a?.5:0; s.k=k; if(area) s.k=s.x+s.w/2>area.x&&s.x+s.w/2<area.x+area.w&&s.base-s.size*.35>area.y&&s.base-s.size*.35<area.y+area.h?k:1; else if(k>1){ const r=room(D,c.width,c.height,q,s),g=s.w*(k-1),fx=Math.min(s.al<1?r.r/(g*(1-s.al)||1):9,s.al>0?r.l/(g*s.al||1):9),fy=Math.min(r.u/(s.size*.78*(k-1)),r.d/(s.size*.24*(k-1))); s.k=1+(k-1)*Math.max(0,Math.min(1,fx,fy)); } }
      free(c); // neighbours in a column keep one size: the tightest fifth decides, longer lines get their own
      if(k>1&&!area){ const g=new Map(); for(const s of segs){ const n=[Math.round(s.size*2),s.al,Math.round((s.x+s.w*s.al)/2)].join(); g.has(n)?g.get(n).push(s):g.set(n,[s]); } for(const l of g.values()){ const m=l.map(s=>s.k).sort((a,b)=>a-b)[Math.floor((l.length-1)*.2)]; for(const s of l) s.k=Math.min(s.k,m); } }
      for(const s of segs){ all+=s.s.length; if(k>1&&s.k<1+(k-1)*.85) part+=s.s.length; }
      const at=(X,Y,w)=>{ const lone=!area?Math.min(k,1):X>area.x&&X<area.x+area.w&&Y>area.y&&Y<area.y+area.h?k:1; if(Math.abs(w[1])>Math.abs(w[0])*.05) return {k:lone,x:X,y:Y}; let b=null,e=1e9; for(const s of segs){ const dy=Math.abs(s.base-Y),dx=Math.max(0,s.x-X,X-s.x-s.w); if(dy<s.size*.45&&dx<s.size*.6&&dy+dx<e){ b=s; e=dy+dx; } } return b?{k:b.k,x:b.x+b.w*b.al,y:b.base}:{k:lone,x:X,y:Y}; };
      // underlining and strike-through are thin frames along the words
      const under=([[x0,y0],[x1,y1]])=>{ const X=Math.min(x0,x1),E=Math.max(x0,x1),Y=(y0+y1)/2,T=Math.abs(y1-y0); let b=null; for(const s of segs) if(T<s.size*.16&&E-X>T*2&&X>s.x-1.5&&E<s.x+s.w+1.5&&Y>s.base-s.size*.45&&Y<s.base+s.size*.24&&(!b||Math.abs(Y-s.base)<Math.abs(Y-b.base))) b=s; return b&&{k:b.k,x:b.x+b.w*b.al,y:b.base}; };
      const OP=ops.pdfjs.OPS,ol=await pg.getOperatorList(),show=[]; let lv=0; ol.fnArray.forEach((n,j)=>{ if(n===OP.paintFormXObjectBegin) lv++; else if(n===OP.paintFormXObjectEnd) lv--; else if(n===OP.showText&&!lv) show.push(ol.argsArray[j][0]); });
      const run=(src,m,res,deep)=>rewrite(src,m,at,(name,ctm)=>{ if(deep>6||!(res instanceof L.PDFDict)) return; const xo=res.lookup(N('XObject')),ref=xo instanceof L.PDFDict&&xo.get(N(name.slice(1))),s=ref&&x.lookup(ref); if(!s?.dict||s.dict.lookup(N('Subtype'))!==N('Form')||done.has(ref)) return; done.add(ref); const M=s.dict.lookup(N('Matrix'))?.asArray?.().map(n=>x.lookup(n).asNumber())||[1,0,0,1,0,0],o=run(str(dec(s)),mul(M,ctm),s.dict.lookup(N('Resources'))||res,deep+1); if(o==null) return; const z=x.flateStream(raw(o)); for(const [n,u] of s.dict.entries()) if(!['Length','Filter','DecodeParms'].includes(n.decodeText())) z.dict.set(n,u); x.assign(ref,z); },under,deep?null:show);
      const p=pages[i],co=p.node.lookup(N('Contents')),list=co instanceof L.PDFArray?co.asArray().map(r=>x.lookup(r)):co?[co]:[],o=run(list.map(s=>str(dec(s))).join('\n'),v.transform,p.node.getInheritableAttribute(N('Resources'))&&x.lookup(p.node.getInheritableAttribute(N('Resources'))),0);
      if(o!=null) p.node.set(N('Contents'),x.register(x.flateStream(raw(o)))); pg.cleanup(); } });
  return {bytes:await ops.finish(L,doc),part:all?part/all:0};
}
