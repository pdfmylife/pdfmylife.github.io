// Font list and colour rows shared by all editors
import {t} from './i18n.js';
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
