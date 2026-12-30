// Font list and colour rows shared by all editors
import {t} from './i18n.js';
const tr=t;
import {el,btn,sheet,toast} from './util.js';
import {FONTS,cssOf,labelOf,canSystem,system,families,userFonts,addFont} from './fonts.js';
export const PAL=['#111111','#6b7280','#ffffff','#dc2626','#f59e0b','#facc15','#15803d','#0d9488','#1d4ed8','#7c3aed','#db2777','#7c2d12'];
if(!document.getElementById('fsz')){ const d=el('datalist',{id:'fsz'},[8,9,10,11,12,14,16,18,20,22,24,26,28,36,48,72].map(v=>el('option',{value:v}))); document.body.append(d); }
export const colorRow=(name,list,cur,fn)=>el('div.line.scr',{},el('span.cn',{},name),...list.map(c=>el('button.dot'+(c===cur?'.on':'')+(c?'':'.no'),{style:`--c:${c||'transparent'}`,'aria-label':c||'—',onclick:()=>fn(c)})),el('input.any',{type:'color',value:/^#[0-9a-f]{6}$/i.test(cur||'')?cur:'#1d4ed8','aria-label':name,onchange:e=>fn(e.target.value)}));
export const colorSheet=(name,cur,none)=>sheet(name,close=>[el('div.pal',{},[...(none?[null]:[]),...PAL].map(c=>el('button.dot'+(c===cur?'.on':'')+(c?'':'.no'),{style:`--c:${c||'transparent'}`,'aria-label':c||'—',onclick:()=>close({c})})),el('input.any',{type:'color',value:/^#[0-9a-f]{6}$/i.test(cur||'')?cur:'#1d4ed8','aria-label':name,onchange:e=>close({c:e.target.value})}))]);
/** -> font key or undefined */
export function fontSheet(cur){ return sheet(t('font'),(close,body)=>{ const box=el('div.fl'),inp=el('input',{type:'search',placeholder:t('font')}); let sys=families(),usr=[]; const one=k=>el('button.fi'+(k===cur?'.on':''),{style:`font-family:${cssOf(k)},PSans`,onclick:()=>close(k)},labelOf(k));
    const draw=()=>{ const f=inp.value.trim().toLowerCase(),ok=k=>labelOf(k).toLowerCase().includes(f),l=[...usr.map(n=>'usr:'+n),...Object.keys(FONTS)].filter(ok),s=sys.map(n=>'sys:'+n).filter(ok); box.replaceChildren(...l.map(one),...(s.length?[el('h3',{},t('fontSys')+`: ${s.length}`),...s.map(one)]:[])); }; inp.addEventListener('input',draw); draw();
    userFonts().then(u=>{ usr=u; draw(); }); if(canSystem()) system().then(s=>{ sys=s; draw(); });
    return [inp,box,el('button.big.plain',{onclick:async()=>{ try{ const k=await addFont(); if(k) close(k); }catch(e){ toast(t('err',{e:e.message}),4500); } }},t('fontAdd'))]; }); }

/** Menu on top as in Word and Excel: tabs, each with one or two rows of buttons. A tap on the open tab folds it. tabs: [name,...groups], group: [caption,...rows] */
export function ribbon(root,tabs,t=tr){ const heads=[],pans=[]; let open=1; const draw=()=>{ heads.forEach((b,i)=>{ b.classList.toggle('on',i===open); b.setAttribute('aria-selected',i===open); }); pans.forEach((p,i)=>p.hidden=i!==open); };
  tabs.forEach(([name,...rows],i)=>{ heads.push(el('button.rtab',{type:'button',role:'tab',onclick:e=>{ open=open===i?-1:i; draw(); const h=e.currentTarget; h.parentNode.scrollTo({left:h.offsetLeft-h.parentNode.offsetLeft-(h.parentNode.clientWidth-h.offsetWidth)/2,behavior:'smooth'}); }},t(name))); pans.push(el('div.rp.scr',{role:'tabpanel'},...rows.map(([cap,...r])=>el('div.rg',{role:'group','aria-label':t(cap)},...r.map(l=>el('div.line',{},...l)),el('span.cap',{},t(cap)))))); });
  root.replaceChildren(el('div.otabs.scr',{role:'tablist'},...heads),...pans); draw();
  // a press on the menu must not take the focus from the text, otherwise the keyboard closes
  for(const ev of ['pointerdown','mousedown']) root.addEventListener(ev,e=>{ if(!e.target.closest('input')) e.preventDefault(); }); }
/** Button with its name under the icon */
export const named=b=>{ b.classList.add('nm'); b.append(el('span',{},b.getAttribute('aria-label'))); return b; };
export const showKeys=()=>{ try{ window.AndroidNative?.keys?.(); }catch{} };
