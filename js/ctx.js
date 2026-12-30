// Menu of the right mouse button (on a phone: a long press in a table or on a page)
import {t} from './i18n.js';
import {el,icon,toast} from './util.js';

let cur=null; const shut=()=>{ cur?.remove(); cur=null; };
/** items: [icon,label,action or list for a section, disabled] or null for a line between groups; bar: rows of buttons above the list */
export function menu(x,y,items,{bar,all=[]}={}){ shut(); const tidy=a=>a.filter((q,i,l)=>q||q===null&&i&&l[i-1]&&l.slice(i+1).some(Boolean)); items=tidy(items); if(!items.length) return;
  const run=f=>async()=>{ shut(); try{ await f(); }catch(e){ console.error(e); toast(t('err',{e:e.message}),5000); } };
  const one=(q,sub)=>{ if(!q) return el('hr'); const [i,l,f,off]=q,ic=()=>i instanceof Node?i.cloneNode(true):icon(i); if(Array.isArray(f)){ const box=el('div.csub',{hidden:true}),b=el('button',{type:'button','aria-expanded':false,onclick:()=>{ box.hidden=!box.hidden; b.setAttribute('aria-expanded',!box.hidden); if(!box.childNodes.length) box.append(...f.map(q=>one(q,true))); if(!box.hidden) box.scrollIntoView({block:'nearest'}); }},ic(),el('span',{},l),icon('chevron-right')); return el('div',{},b,box); }
    return el('button',{type:'button',role:'menuitem',disabled:!!off,onclick:run(f)},ic(),el('span',{},l)); };
  const list=el('div.clist',{role:'menu'}),find=el('input',{type:'search',placeholder:t('cFind'),'aria-label':t('cFind')}); const flat=a=>a.flatMap(q=>!q?[]:Array.isArray(q[2])?flat(q[2]):[q]),fill=()=>{ const v=find.value.trim().toLowerCase(); if(!v) return list.replaceChildren(...items.map(q=>one(q))); const seen=new Set(),r=flat([...items,...all]).filter(q=>{ const k=q[1].toLowerCase(); if(!k.includes(v)||seen.has(k)) return false; seen.add(k); return true; }); list.replaceChildren(...(r.length?r.map(q=>one(q)):[el('p.note',{},'—')])); };
  find.addEventListener('input',fill); find.addEventListener('keydown',e=>{ e.stopPropagation(); if(e.key==='Enter') list.querySelector('button:not(:disabled)')?.click(); }); fill();
  cur=el('div.ctx',{},bar?el('div.cbar',{},bar.map(r=>el('div.line',{},r))):null,el('div.cbox',{},find,list)); if(bar) cur.addEventListener('click',e=>{ if(e.target.closest('.cbar button')) shut(); });
  for(const ev of ['pointerdown','mousedown']) cur.addEventListener(ev,e=>{ if(!e.target.closest('input,select')) e.preventDefault(); }); document.body.append(cur); const b=cur.getBoundingClientRect(); cur.style.left=Math.max(6,Math.min(x,innerWidth-b.width-6))+'px'; cur.style.top=Math.max(6,Math.min(y,innerHeight-b.height-6))+'px'; }
/** A copy of a button of the menu on top: the same picture, the click goes to the original */
export const twin=b=>{ if(!b) return null; const c=el('button'+(b.classList.contains('on')?'.on':'')+(b.classList.contains('fontb')?'.fontb':''),{type:'button',title:b.getAttribute('aria-label')||b.textContent,onclick:()=>b.click()}); c.innerHTML=b.innerHTML; return c; };
/** Size field that works on the one of the menu on top */
export const sizeTwin=i=>{ const s=el('select',{'aria-label':t('size'),onchange:()=>{ i.value=s.value; i.dispatchEvent(new Event('change')); shut(); }}); for(const v of [...new Set([i.value,8,9,10,11,12,14,16,18,20,22,24,26,28,36,48,72].map(String))].sort((a,b)=>parseFloat(a)-parseFloat(b))) s.append(el('option',{value:v,selected:v===i.value},v)); return s; };
/** All tabs of the menu on top as sections */
export const tabsOf=root=>{ const h=[...root.querySelectorAll('.otabs button')]; return [...root.querySelectorAll('.rp')].map((p,i)=>['menu',h[i].textContent,[...p.querySelectorAll('button[aria-label],button.cs')].map(b=>[b.querySelector('.ic')||'type',b.getAttribute('aria-label')||b.textContent,()=>b.click()])]); };
export const web=(s,to)=>window.open(to==='tr'?'https://translate.google.com/?sl=auto&tl='+document.documentElement.lang.slice(0,2)+'&op=translate&text='+encodeURIComponent(s.slice(0,4000)):'https://www.google.com/search?q='+encodeURIComponent(s.slice(0,300)),'_blank','noopener');
export const readText=async()=>{ try{ return window.AndroidNative?.clip?window.AndroidNative.clip():await navigator.clipboard.readText(); }catch{ return ''; } };
export const writeText=async s=>{ await navigator.clipboard.writeText(s); toast(t('copied')); };

function field(f){ const some=f.selectionStart!==f.selectionEnd,ex=c=>()=>{ f.focus(); document.execCommand(c); };
  return [some&&['scissors',t('xCut'),ex('cut')],some&&['copy',t('copy'),ex('copy')],['clipboard-paste',t('xPaste'),async()=>{ const s=await readText(); f.focus(); if(s) document.execCommand('insertText',false,s); }],['text-cursor-input',t('cAll'),()=>{ f.focus(); f.select(); }],some&&['trash-2',t('del'),ex('delete')]].filter(Boolean); }
export function setupCtx(api){ addEventListener('pointerdown',e=>{ if(cur&&!cur.contains(e.target)) shut(); },true); addEventListener('keydown',e=>{ if(cur&&e.key==='Escape'){ e.stopImmediatePropagation(); e.preventDefault(); shut(); } },true); addEventListener('blur',shut); addEventListener('resize',()=>{ if(!cur?.contains(document.activeElement)) shut(); }); addEventListener('wheel',e=>{ if(cur&&!cur.contains(e.target)) shut(); },{passive:true});
  addEventListener('contextmenu',async e=>{ const T=e.target,mouse=e.pointerType?e.pointerType==='mouse':!matchMedia('(pointer:coarse)').matches; if(cur?.contains(T)) return e.preventDefault();
    if(T.matches?.('textarea,input:not([type]),input[type=text],input[type=search],input[type=password]')){ if(mouse){ e.preventDefault(); menu(e.clientX,e.clientY,field(T)); } return; }
    if(document.querySelector('.wrap.in,.busy')){ if(mouse) e.preventDefault(); return; }
    const card=T.closest?.('.card'); if(card){ const m=card.querySelector('.mr'); if(m){ e.preventDefault(); m.click(); } return; }
    const v=api.view; if(v?.ctx&&v.root.contains(T)){ if(!mouse&&v.ed?.isContentEditable) return; e.preventDefault(); const l=await v.ctx(e,mouse,api); if(l) menu(e.clientX,e.clientY,l.items||l,l); return; }
    if(mouse) e.preventDefault(); }); }
