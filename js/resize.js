// Whole document in another text size: text is taken from the pages, joined into paragraphs and laid out again
import * as ops from './ops.js';
import {canvas,free,busyText} from './util.js';
import {t} from './i18n.js';
import {flow} from './convert.js';
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
export const CJK=/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/;export const BUL=/^\s*([•●▪■◦‣·–—*-]\s|\(?\d{1,3}(\.\d{1,3})*[.)]\s|\(?[a-zа-яіїєґ][.)]\s)/i;

/** Frames of pictures on a page, in visible-page points */
export async function pictures(pg,vp){
  const O=ops.pdfjs.OPS,U=ops.pdfjs.Util,l=await pg.getOperatorList(),st=[],r=[]; let m=vp.transform;
  const IMG=new Set([O.paintImageXObject,O.paintInlineImageXObject,O.paintImageMaskXObject,O.paintImageXObjectRepeat,O.paintInlineImageXObjectGroup,O.paintImageMaskXObjectGroup,O.paintImageMaskXObjectRepeat].filter(x=>x!=null));
  l.fnArray.forEach((f,i)=>{ const a=l.argsArray[i];
    if(f===O.save) st.push(m); else if(f===O.restore) m=st.pop()||m; else if(f===O.transform) m=U.transform(m,a);
    else if(f===O.paintFormXObjectBegin){ st.push(m); if(a?.[0]) m=U.transform(m,a[0]); } else if(f===O.paintFormXObjectEnd) m=st.pop()||m;
    else if(IMG.has(f)){ const xs=[m[4],m[4]+m[0],m[4]+m[2],m[4]+m[0]+m[2]],ys=[m[5],m[5]+m[1],m[5]+m[3],m[5]+m[1]+m[3]]; const x0=Math.max(0,Math.min(...xs)),y0=Math.max(0,Math.min(...ys)),x1=Math.min(vp.width,Math.max(...xs)),y1=Math.min(vp.height,Math.max(...ys)); if(x1>x0&&y1>y0) r.push({x0,y0,x1,y1}); } });
  for(let again=true;again;){ again=false; for(let i=0;i<r.length&&!again;i++) for(let j=i+1;j<r.length;j++){ const a=r[i],b=r[j]; if(a.x0<=b.x1+1&&b.x0<=a.x1+1&&a.y0<=b.y1+1&&b.y0<=a.y1+1){ r[i]={x0:Math.min(a.x0,b.x0),y0:Math.min(a.y0,b.y0),x1:Math.max(a.x1,b.x1),y1:Math.max(a.y1,b.y1)}; r.splice(j,1); again=true; break; } } }
  return r.filter(b=>Math.max(b.x1-b.x0,b.y1-b.y0)>=20&&Math.min(b.x1-b.x0,b.y1-b.y0)>=6);
}
const crop=(c,k,b)=>{ const o=canvas((b.x1-b.x0)*k,(b.y1-b.y0)*k); o.getContext('2d').drawImage(c,-b.x0*k,-b.y0*k); const u=o.toDataURL('image/jpeg',.88); free(o); return u; };

/** Text that is really visible: covered text is dropped, corrected text takes the place of the old one */
export function visible(items,c,k){
  const g=c.getContext('2d',{willReadFrequently:true}),out=[];
  const blank=i=>{ const x=Math.max(0,Math.floor(i.x*k)),y=Math.max(0,Math.floor((i.base-i.size*.75)*k)),w=Math.min(c.width-x,Math.ceil(i.w*k)),h=Math.min(c.height-y,Math.ceil(i.size*.85*k)); if(w<1||h<1) return true; const d=g.getImageData(x,y,w,h).data; let a=255,b=0; for(let n=0;n<d.length;n+=4){ const l=d[n]*.3+d[n+1]*.59+d[n+2]*.11; if(l<a) a=l; if(l>b) b=l; if(b-a>14) return false; } return true; };
  for(const i of items){ if(i.a) { out.push(i); continue; } if(blank(i)) continue; let at=-1;
    for(let n=out.length-1;n>=0;n--){ const q=out[n]; if(q.a||Math.abs(q.base-i.base)>Math.min(q.size,i.size)*.4) continue; const ov=Math.min(q.x+q.w,i.x+i.w)-Math.max(q.x,i.x); if(ov>Math.min(q.w,i.w)*.5){ out.splice(n,1); at=n; } }
    at<0?out.push(i):out.splice(at,0,i); }
  return out;
}
export function toLines(items){
  const r=[]; let l=null;
  for(const i of items){ const e=l&&l.segs[l.segs.length-1],gap=e?Math.max(i.x-(e.x+e.w),e.x-(i.x+i.w)):0;
    if(l&&!i.a&&!l.a&&Math.abs(i.base-l.base)<Math.max(i.size,l.size)*.35&&(i.rtl||i.x>=e.x)){
      if(gap>Math.max(i.size,l.size)*.8) l.segs.push({x:i.x,w:i.w,s:i.s});
      else { const sp=gap>i.size*.15&&!/\s$/.test(e.s)&&!/^\s/.test(i.s)&&!(CJK.test(e.s.slice(-1))&&CJK.test(i.s[0])); e.s+=(sp?' ':'')+i.s; const x=Math.min(e.x,i.x); e.w=Math.max(e.x+e.w,i.x+i.w)-x; e.x=x; }
      l.n+=i.s.length; if(i.b) l.bn+=i.s.length; if(i.i) l.in+=i.s.length; if(i.size>l.size&&i.s.trim().length>1) l.size=i.size; }
    else r.push(l={base:i.base,size:i.size,a:i.a,serif:i.serif,n:i.s.length,bn:i.b?i.s.length:0,in:i.i?i.s.length:0,segs:[{x:i.x,w:i.w,s:i.s}]}); }
  for(const x of r){ x.x=Math.min(...x.segs.map(s=>s.x)); x.r=Math.max(...x.segs.map(s=>s.x+s.w)); x.b=x.bn>x.n*.6; x.i=x.in>x.n*.6; x.s=x.segs.map(s=>s.s.trim()).join(' '); }
  return r.filter(x=>x.s.trim());
}
// Wide gaps are columns only when they line up from row to row (justified text has wide gaps too)
const aligned=rows=>{ let hit=0,n=0; rows.forEach((r,a)=>{ const near=[rows[a-1],rows[a+1]].filter(Boolean).flatMap(q=>q.segs.slice(1)); for(const s of r.segs.slice(1)){ n++; if(near.some(q=>Math.abs(q.x-s.x)<2.5||Math.abs(q.x+q.w-s.x-s.w)<2.5||Math.abs(q.x+q.w/2-s.x-s.w/2)<2.5)) hit++; } }); return hit>=n*.6; };
// Same edges as the ordinary line right before or after: stretched text, not a table
const justified=(all,i,j)=>{ const rows=all.slice(i,j); if(rows.filter(r=>all.filter(q=>q.segs.length===1&&Math.abs(q.x-r.x)<1.5&&Math.abs(q.r-r.r)<1.5&&Math.abs(q.size-r.size)<1).length>2).length>rows.length*.6) return true; return [[all[i-1],all[i]],[all[j],all[j-1]]].some(([q,e])=>q&&q.segs.length===1&&Math.abs(q.base-e.base)<e.size*2.1&&Math.abs(q.size-e.size)<1&&rows.filter(r=>Math.abs(r.x-q.x)<1.5&&Math.abs(r.r-q.r)<1.5).length>rows.length*.6); };
/** Rows with the same columns -> cells */
function table(rows){
  const cols=[]; for(const s of rows.flatMap(r=>r.segs).sort((a,b)=>a.w-b.w)){ const hit=cols.filter(c=>s.x<c.r&&s.x+s.w>c.x); if(!hit.length) cols.push({x:s.x,r:s.x+s.w}); else if(hit.length===1){ hit[0].x=Math.min(hit[0].x,s.x); hit[0].r=Math.max(hit[0].r,s.x+s.w); } }
  cols.sort((a,b)=>a.x-b.x); return rows.map(r=>{ const c=cols.map(()=>''); for(const s of r.segs){ let n=cols.findIndex(q=>s.x<q.r&&s.x+s.w>q.x); if(n<0) n=0; c[n]+=(c[n]?' ':'')+s.s.trim(); } return c; });
}
function blocksOf(lines,W,k,n,total,H){
  const out=[]; let p=null,prev=null;
  const num=l=>{ if(l.base>H*.09&&l.base<H*.91) return false; const q=/^[-–—\s]*(\d+)(?:\s*(?:\/|из|з|of)\s*(\d+))?[-–—\s]*$/i.exec(l.s); return !!q&&+q[1]===n&&(!q[2]||+q[2]===total); };
  lines=lines.filter(l=>!num(l)); if(!lines.length) return out;
  const L=Math.min(...lines.map(l=>l.x)),R=Math.max(...lines.map(l=>l.r));
  for(let i=0;i<lines.length;i++){ const l=lines[i];
    if(l.segs.length>1&&!l.a){ let j=i; while(j<lines.length&&lines[j].segs.length>1&&!lines[j].a&&(j===i||lines[j].base>lines[j-1].base&&lines[j].base-lines[j-1].base<l.size*4)) j++; if(j-i>1&&aligned(lines.slice(i,j))&&!justified(lines,i,j)){ out.push({k:'t',y:l.base,size:l.size,rows:table(lines.slice(i,j)),b0:l.b&&!lines[i+1].b}); i=j-1; p=prev=null; continue; } }
    const same=lines.filter(q=>Math.abs(q.x-l.x)<l.size*3&&Math.abs(q.size-l.size)<l.size*.15),right=Math.max(...same.map(q=>q.r)),mid=Math.abs((l.x-L)-(R-l.r))<l.size*1.5&&l.x-L>l.size*2;
    const dy=prev?l.base-prev.base:0,full=prev&&prev.r>=prev.right-Math.max(l.size*4,(prev.right-prev.x)*.14);
    const join=p&&!l.a&&!prev.a&&Math.abs(l.size-prev.size)<l.size*.12&&l.b===prev.b&&dy>l.size*.7&&dy<l.size*2.1&&!BUL.test(l.s)&&(mid&&p.mid||!mid&&!p.mid&&full&&l.x-p.left<l.size*.9);
    if(join){ add(p,l.s,k); p.left=Math.min(p.left,l.x); p.full=l.r>=right-l.size*4; } else out.push(p={k:'p',y:l.base,size:l.size,s:l.s.trim(),b:l.b,i:l.i,serif:l.serif,mid,left:l.x+(BUL.test(l.s)?l.size*3:0),full:l.r>=right-l.size*4});
    prev={...l,right}; }
  return out;
}
export function add(p,s,hyph){ s=s.trim(); const a=p.s; if(a.endsWith('\u00ad')) p.s=a.slice(0,-1)+s; else if(/\p{L}[-‐]$/u.test(a)&&/^\p{Ll}/u.test(s)) p.s=(hyph&&!/^(то|нибудь|небудь|либо|таки|от)(?!\p{L})/u.test(s)?a.slice(0,-1):a)+s; else p.s=a+(CJK.test(a.slice(-1))&&CJK.test(s[0])?'':' ')+s; }

/** Text pieces of a page; the page must have been rendered or its operators read for font names */
export async function pageItems(pg,vp,tc){ tc||=await pg.getTextContent(); const fonts={};
  const items=[];
      for(const x of tc.items){ if(!x.str?.trim()) continue; const m=ops.pdfjs.Util.transform(vp.transform,x.transform),size=Math.hypot(m[2],m[3]),deg=Math.atan2(m[1],m[0])*180/Math.PI,q=Math.round(deg/90); if(size<1||Math.abs(deg-q*90)>4) continue;
        const nm=fonts[x.fontName]??=pg.commonObjs.has(x.fontName)?pg.commonObjs.get(x.fontName)?.name||'':'',css=tc.styles[x.fontName]?.fontFamily||'';
        items.push({s:x.str,x:m[4],base:m[5],w:x.width,size,a:q!==0,rtl:x.dir==='rtl',b:/bold|black|heavy|semib/i.test(nm),i:/ital|obliq/i.test(nm),serif:/times|tinos|serif|georgia|garamond|cambria|roman/i.test((nm+' '+css).replace(/sans-?serif/ig,''))}); }
  return items; }
/** -> {blocks, body: main text size in points, sample} or null when there is no text */
export async function parse(bytes){
  const ff=await ops.formFields(bytes).catch(()=>[]); if(ff.length) bytes=await ops.fillForm(bytes,{},true).catch(()=>bytes);
  return ops.withPdf(bytes,async pdf=>{ const pages=[],N=pdf.numPages; let any=false;
    for(let i=1;i<=N;i++){ busyText(t('of',{a:i,b:N})); const pg=await pdf.getPage(i),vp=pg.getViewport({scale:1}),pics=await pictures(pg,vp),tc=await pg.getTextContent(),c=await ops.renderPage(pg,2,5e6),k=c.width/vp.width,items=await pageItems(pg,vp,tc);
      const lines=toLines(visible(items,c,k)),area=vp.width*vp.height,im=[]; if(lines.length) any=true;
      if(!lines.length){ if(pics.length||tc.items.length||(await pg.getOperatorList()).fnArray.length>6) im.push({k:'i',y:0,w:vp.width,h:vp.height,src:crop(c,k,{x0:0,y0:0,x1:vp.width,y1:vp.height})}); }
      else for(const b of pics) if((b.x1-b.x0)*(b.y1-b.y0)<area*.7) im.push({k:'i',y:b.y0,mid:(b.y0+b.y1)/2,w:b.x1-b.x0,h:b.y1-b.y0,src:crop(c,k,b)});
      free(c); pages.push({lines,im,W:vp.width,H:vp.height}); pg.cleanup(); }
    if(!any) return null;
    const all=pages.flatMap(p=>p.lines),cnt={}; for(const l of all){ const s=Math.round(l.size*2)/2; cnt[s]=(cnt[s]||0)+l.n; } const body=+Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0][0];
    const hy=all.filter(l=>/\p{Ll}[-‐]$/u.test(l.s)).length>=Math.max(2,all.length*.04),blocks=[];
    pages.forEach((p,n)=>{ const b=blocksOf(p.lines,p.W,hy,n+1,N,p.H);
      for(const x of p.im){ let at=b.findIndex(q=>q.y>(x.mid??x.y)); if(at<0) at=b.length; b.splice(at,0,x); } for(const x of b) x.pg=n+1;
      const z=blocks[blocks.length-1],f=b[0]; if(z?.k==='p'&&f?.k==='p'&&z.full&&!z.mid&&!f.mid&&z.b===f.b&&Math.abs(z.size-f.size)<1&&!/[.!?:;…]$/.test(z.s)&&/^\p{Ll}/u.test(f.s)){ add(z,f.s,hy); z.full=f.full; b.shift(); }
      blocks.push(...b); });
    return {blocks,body,sample:(blocks.filter(b=>b.k==='p').sort((a,b)=>Math.abs(a.size-body)-Math.abs(b.size-body)||b.s.length-a.s.length)[0]?.s||'').slice(0,160)}; },true);
}
export async function build({blocks,body},pt){
  const px=s=>(pt*Math.min(2.2,Math.max(.75,s/body))/.75).toFixed(2),d=document.implementation.createHTMLDocument('').body;
  d.innerHTML=blocks.map(b=>b.k==='i'?`<div style="margin:8px 0;text-align:center"><img style="width:${(b.w/.75).toFixed(0)}px" src="${b.src}"></div>`
    :b.k==='t'?`<table style="font-size:${px(b.size)}px;line-height:1.3;margin:8px 0">${b.rows.map((r,n)=>`<tr${!n&&b.b0?' style="font-weight:700"':''}>${r.map(c=>`<td dir="auto">${esc(c)||'&nbsp;'}</td>`).join('')}</tr>`).join('')}</table>`
    :`<p dir="auto" style="margin:0 0 .55em;line-height:1.35;font-family:${b.serif?'PSerif':'PSans'};font-size:${px(b.size)}px;${b.b?'font-weight:700;':''}${b.i?'font-style:italic;':''}${b.mid?'text-align:center':''}">${esc(b.s)}</p>`).join('');
  return flow(d);
}
