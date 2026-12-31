// Layers of a page: everything on it from the top to the bottom
import * as C from './content.js';
import {el,btn,icon,sheet,busy} from './util.js';
import {t} from './i18n.js';
const own=o=>!C.inside(o)||o.under,skip=o=>['note','link','field','box'].includes(o.t);
/** Rows from the bottom to the top: {id, name, objs | els, keys} */
function rows(v,p,els){
  const by=new Map(els.map(e=>[e.n+'',e])),ord=v.order(p,els),out=[],g={};
  const thin=e=>e.k==='path'&&(Math.min(e.b[2]-e.b[0],e.b[3]-e.b[1])<3||!e.F),kind=e=>e.k==='text'?'text':thin(e)?'line':e.k,cnt={}; for(const e of els) cnt[kind(e)]=(cnt[kind(e)]||0)+1;
  const name={text:'tText',line:'tLine',path:'lyFill',image:'tImage'};
  for(const o of v.objs) if(o.p===p.i&&o.under) out.push({id:o.id,o});
  for(const k of ord){ const e=by.get(k); if(!e) continue; const d=kind(e); if(v.objs.some(o=>o.t==='elem'&&o.p===p.i&&o.n+''===k&&o.gone)) continue;
    if(cnt[d]>8&&d!=='image'){ if(g[d]){ g[d].els.push(e); out.splice(out.indexOf(g[d]),1); out.push(g[d]); } else out.push(g[d]={id:'g'+d,els:[e],d,many:true}); g[d].name=`${t(name[d])} (${g[d].els.length})`; } else out.push({id:k,els:[e],d,name:d==='text'?e.s.slice(0,60):t(name[d])}); }
  for(const o of v.objs) if(o.p===p.i&&own(o)&&!o.under&&!skip(o)) out.push({id:o.id,o});
  for(const r of out) if(r.o) r.name=r.o.t==='text'?r.o.text.slice(0,60)||t('tText'):r.o.t==='image'?t('tImage'):r.o.redact?t('tRedact'):t({rect:'tRect',oval:'tOval',line:'tLine',arrow:'tArrow',ink:'tPen',patch:'tPatch',check:'tCheck',cross:'tCross'}[r.o.t]||'lyFill');
  return out;
}
export async function panel(v,p){
  const els=await busy(t('busy'),()=>v.els(p)); if(!els) return; let pics=new Map(),box,closed=false,open=null;
  const hid=r=>r.o?!!r.o.hid:r.els.every(e=>v.objs.some(o=>o.t==='elem'&&o.p===p.i&&o.n+''===e.n+''&&o.hid));
  const pic=r=>{ const i=el('i.badge.lyp'); if(r.o?.t==='image'||r.o?.t==='patch') i.append(el('img',{src:v.url(r.o.src),alt:''})); else if(r.d==='image'&&!r.many&&pics.get(r.els[0].n)) i.append(el('img',{src:pics.get(r.els[0].n),alt:''})); else if(r.d==='path'||r.o&&(r.o.fill||r.o.color)&&r.o.t!=='text') i.style.background=r.o?r.o.fill||r.o.color:v.objs.find(o=>o.t==='elem'&&o.p===p.i&&o.n+''===r.els[0].n+'')?.fill||r.els[0].fill||r.els[0].color; else i.append(icon(r.d==='line'?'minus':r.d==='image'?'image':'type')); return i; };
  const reorder=async(from,to)=>{ const L=rows(v,p,els),r=L.splice(from,1)[0]; L.splice(to,0,r); await v.arrange(p,els,L); draw(); };
  const draw=()=>{ if(closed) return; const L=rows(v,p,els),N=L.length; box.replaceChildren(...L.map((r,i)=>{
      const pinned=r.o&&(r.o.redact||r.o.cover),d=el('div.row.ly'+(hid(r)?'.off':''),{},pic(r),el('button.rt',{type:'button',onclick:()=>choose(r)},el('b',{},r.name)),
        btn(hid(r)?'eye-off':'eye',t('lyEye'),async()=>{ await v.hideLayer(p,r,!hid(r)); draw(); }),btn('trash-2',t('del'),async()=>{ await v.dropLayer(p,r); draw(); }),pinned?null:grip(i,N)); d.dataset.i=i; return d; }).reverse()); };
  // the handle moves a row; arrows of the keyboard do the same
  const grip=(i,N)=>{ const h=btn('grip-vertical',t('lyMove'),()=>{},'grip'); h.addEventListener('keydown',e=>{ const s=e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0; if(!s||i+s<0||i+s>=N) return; e.preventDefault(); reorder(i,i+s).then(()=>box.querySelector(`[data-i="${i+s}"] .grip`)?.focus()); });
    h.addEventListener('pointerdown',e=>{ e.preventDefault(); const row=h.closest('.row'),all=[...box.children],y0=e.clientY,s0=box.closest('.body,.sheet')?.scrollTop||0,at=all.indexOf(row),H=row.offsetHeight+8; let to=at; h.setPointerCapture(e.pointerId); row.classList.add('drag');
      const mv=q=>{ const dy=q.clientY-y0; to=Math.max(0,Math.min(all.length-1,at+Math.round(dy/H))); row.style.transform=`translateY(${dy}px)`; all.forEach((x,n)=>{ if(x!==row) x.style.transform=n>at&&n<=to?`translateY(${-H}px)`:n<at&&n>=to?`translateY(${H}px)`:''; }); },up=q=>{ h.removeEventListener('pointermove',mv); h.removeEventListener('pointerup',up); h.removeEventListener('pointercancel',up); all.forEach(x=>x.style.transform=''); row.classList.remove('drag'); if(q.type==='pointerup'&&to!==at) reorder(N-1-at,N-1-to); };
      h.addEventListener('pointermove',mv); h.addEventListener('pointerup',up); h.addEventListener('pointercancel',up); }); h.addEventListener('touchstart',e=>e.preventDefault(),{passive:false}); return h; };
  const choose=r=>{ if(r.many){ open?.(null); const g=r; return sheet(g.name,close=>[el('div.lys',{},...g.els.slice(0,300).map(e=>el('button.row',{type:'button',onclick:()=>{ close(); open=null; end(); v.pickLayer(p,{els:[e]}); }},el('span.rt',{},el('b',{},e.k==='text'?e.s.slice(0,80):`${Math.round(e.b[0])} × ${Math.round(e.b[1])}`)))))]); } end(); v.pickLayer(p,r); };
  let end=()=>{}; const s=sheet(t('tLayers'),close=>{ end=close; box=el('div.lys'); draw(); return [el('p.note',{},t('lyHint')),box]; });
  (async()=>{ pics=await C.thumbs(await v.one(p),0,els.filter(e=>e.k==='image')); draw(); })().catch(e=>console.warn(e)); await s; closed=true;
}
