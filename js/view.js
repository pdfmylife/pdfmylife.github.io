// Reader and editor
import {t,locale} from './i18n.js';
import {$,el,btn,tbtn,icon,sheet,confirmSheet,ask,toast,busy,store,canvas,free,toBytes,loadImage,toCanvas,pick,uid,colorsAt} from './util.js';
import * as ops from './ops.js';
import {visible,add as joinLine,BUL} from './resize.js';
const NS='http://www.w3.org/2000/svg';
const svg=(n,a={},...k)=>{ const e=document.createElementNS(NS,n); for(const x in a) if(a[x]!=null) e.setAttribute(x,a[x]); e.append(...k); return e; };
export const COLORS=['#111111','#1d4ed8','#dc2626','#15803d','#f59e0b','#7c3aed','#ffffff'];
const MARKS=['#ffe14d','#8ef0a0','#8fd3ff','#ffb3d1'];
const fam=o=>({sans:'PSans',serif:'PSerif',hand:'PHand',cal:'PCal'}[o.f]||'PSans');
const fontCss=o=>`${o.i&&o.f!=='hand'?'italic ':''}${o.b?'700':'400'} ${o.size}px ${fam(o)}`;
const mc=canvas(1,1).getContext('2d');
// Paragraph objects (ww = width) keep the whole text in raw and wrap it themselves
function wrap(o){ mc.font=fontCss(o); const out=[]; for(const par of o.raw.split('\n')){ const ind=/^\u00a0*/.exec(par)[0]; let l=ind; for(let w of par.slice(ind.length).split(/ +/)){ const nx=l&&l!==ind?l+' '+w:l+w; if(mc.measureText(nx).width<=o.ww+.5){ l=nx; continue; } if(l&&l!==ind) out.push(l); while(mc.measureText(w).width>o.ww&&w.length>1){ let n=w.length-1; while(n>1&&mc.measureText(w.slice(0,n)).width>o.ww) n--; out.push(w.slice(0,n)); w=w.slice(n); } l=w; } out.push(l); } o.text=out.join('\n'); o.w=o.ww; o.h=(out.length-1)*ops.lhOf(o)*o.size+o.size*1.34; }
export async function measure(o){ await document.fonts.load(fontCss(o),o.text||'x').catch(()=>{}); if(o.ww){ wrap(o); return o; } mc.font=fontCss(o); const ls=ops.textLines(o); o.w=Math.max(8,...ls.map(s=>mc.measureText(s).width)); o.h=ls.length*ops.LH*o.size+o.size*.1; return o; }

const pt=([a,b,c,d,e,f],x,y)=>[a*x+c*y+e,b*x+d*y+f];
export class Viewer{
  constructor(root,meta,bytes,hooks){ Object.assign(this,{root,meta,bytes,hooks,s:1,objs:[],assets:{},undo:[],redo:[],editing:false,tool:'select',sel:null,queue:Promise.resolve()});
    this.st={pen:{color:'#1d4ed8',sw:2.2},mark:{color:MARKS[0],sw:14},text:{color:'#111111',size:14,f:'sans',b:false,i:false},shape:{color:'#dc2626',sw:2}}; }
  async mount(){
    this.pagesEl=el('div.pages'); this.scroller=el('div.scroller'+(localStorage.night==='1'?'.night':''),{},this.pagesEl); this.counter=el('div.counter'); this.top=el('header.bar.top'); this.bottom=el('footer.bar.bottom'); this.props=el('div.props');
    this.root.replaceChildren(this.scroller,this.top,this.counter,this.props,this.bottom);
    this.io=new IntersectionObserver(es=>es.forEach(e=>{ const p=this.pages[+e.target.dataset.p]; if(!p) return; p.near=e.isIntersecting; p.near?this.paint(p):this.drop(p); }),{root:this.scroller,rootMargin:'80% 0px'});
    this.scroller.addEventListener('scroll',()=>this.count(),{passive:true}); this.gestures(); this.pointer();
    this.onResize=()=>{ const k=this.s/this.fit; this.calcFit(); this.setScale(this.fit*k); this.repaint(); }; addEventListener('resize',this.onResize);
    await this.reload(); this.readBars();
  }
  async reload(){
    const top=this.scroller.scrollTop,old=this.d; this.io.disconnect(); this.d=await ops.open(this.bytes); old?.close();
    const infos=await ops.infosOf(this.d.pdf); this.pages=infos.map((f,i)=>{ const p={...f,i,el:el('div.page',{style:`--w:${f.w};--h:${f.h}`}),cv:canvas(1,1),sv:svg('svg',{viewBox:`0 0 ${f.w} ${f.h}`})}; p.el.dataset.p=i; p.el.append(p.cv,p.sv); return p; });
    this.pagesEl.replaceChildren(...this.pages.map(p=>p.el)); const z=this.fit?this.s/this.fit:1; this.calcFit(); this.setScale(this.fit*z); this.scroller.scrollTop=top; this.pages.forEach(p=>this.io.observe(p.el)); this.count(); this.texts=null; this.fnames=null;
  }
  destroy(){ removeEventListener('resize',this.onResize); this.io.disconnect(); this.dead=true; this.pages?.forEach(p=>free(p.cv)); this.d?.close(); this.root.replaceChildren(); }
  calcFit(){ this.fit=Math.max(.05,(this.scroller.clientWidth-16)/Math.max(...this.pages.map(p=>p.w))); }
  setScale(s){ this.s=Math.min(Math.max(s,this.fit*.6),this.fit*6); this.pagesEl.style.setProperty('--s',this.s); this.drawSel(); }
  cur(){ const y=this.scroller.scrollTop+this.scroller.clientHeight*.4; let r=0; for(const p of this.pages){ if(p.el.offsetTop<=y) r=p.i; else break; } return r; }
  count(){ if(this.pages?.length) this.counter.textContent=`${this.cur()+1} / ${this.pages.length}`; }
  goto(i,y=0){ const p=this.pages[i]; this.scroller.scrollTo({top:p.el.offsetTop+y*this.s-110}); }
  paint(p){ if(p.drawn===this.s||p.busy) return; p.busy=true; const d=this.d;
    this.queue=this.queue.then(async()=>{ if(!p.near||this.dead||this.d!==d) return; const s=this.s; const pg=await d.pdf.getPage(p.i+1); const c=await ops.renderPage(pg,s*Math.min(3,devicePixelRatio||1),9e6); if(!p.near||this.d!==d){ free(c); return; } p.cv.replaceWith(c); free(p.cv); p.cv=c; p.drawn=s; }).catch(e=>console.warn('paint',e)).finally(()=>{ p.busy=false; if(p.near&&!this.dead&&this.d===d&&p.drawn&&p.drawn!==this.s) this.paint(p); }); }
  drop(p){ if(p.drawn){ free(p.cv); p.drawn=0; } }
  repaint(){ clearTimeout(this.rt); this.rt=setTimeout(()=>this.pages.forEach(p=>p.near&&this.paint(p)),120); }

  gestures(){ const sc=this.scroller; let g=null,last=0,lx=0,ly=0;
    const mid=e=>{ const [a,b]=e.touches,r=sc.getBoundingClientRect(); return {d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),x:(a.clientX+b.clientX)/2-r.left,y:(a.clientY+b.clientY)/2-r.top}; };
    sc.addEventListener('touchstart',e=>{ if(e.touches.length===2){ e.preventDefault(); this.cancelDraw(); const m=mid(e); g={...m,m,cx:sc.scrollLeft+m.x-this.pagesEl.offsetLeft,cy:sc.scrollTop+m.y-this.pagesEl.offsetTop,k:1}; this.pagesEl.style.transformOrigin='0 0'; }
      else if(this.editing&&(this.drawing()||e.target.closest?.('[data-o],[data-h]'))) e.preventDefault(); },{passive:false});
    sc.addEventListener('touchmove',e=>{ if(!g||e.touches.length<2) return; e.preventDefault(); const m=mid(e); g.k=Math.min(Math.max(m.d/g.d,this.fit*.6/this.s),this.fit*6/this.s); g.m=m; this.pagesEl.style.transform=`translate(${m.x-g.x+g.cx*(1-g.k)}px,${m.y-g.y+g.cy*(1-g.k)}px) scale(${g.k})`; },{passive:false});
    const end=e=>{ if(!g||e.touches.length>1) return; const q=g; g=null; this.pagesEl.style.transform=''; this.setScale(this.s*q.k); sc.scrollLeft=q.cx*q.k-q.m.x+this.pagesEl.offsetLeft; sc.scrollTop=q.cy*q.k-q.m.y+this.pagesEl.offsetTop; this.repaint(); };
    sc.addEventListener('touchend',end); sc.addEventListener('touchcancel',end); sc.addEventListener('gesturestart',e=>e.preventDefault());
    sc.addEventListener('click',e=>{ if(this.editing) return; const n=Date.now(); if(n-last<300&&Math.hypot(e.clientX-lx,e.clientY-ly)<30){ const r=sc.getBoundingClientRect(); this.zoomAt(this.s>this.fit*1.2?this.fit:this.fit*2.3,e.clientX-r.left,e.clientY-r.top); last=0; } else { last=n; lx=e.clientX; ly=e.clientY; const pe=e.target.closest('.page'); if(pe){ const p=this.pages[+pe.dataset.p]; this.tapAt(p,...this.at(e,p)).catch(er=>console.warn(er)); } } }); }
  zoomAt(s,x,y){ const sc=this.scroller,o=this.s,cx=sc.scrollLeft+x-this.pagesEl.offsetLeft,cy=sc.scrollTop+y-this.pagesEl.offsetTop; this.setScale(s); const k=this.s/o; sc.scrollLeft=cx*k-x+this.pagesEl.offsetLeft; sc.scrollTop=cy*k-y+this.pagesEl.offsetTop; this.repaint(); }

  readBars(){ this.root.classList.remove('edit'); this.props.replaceChildren();
    this.top.replaceChildren(btn('chevron-left',t('back'),()=>this.hooks.back()),el('button.ttl',{onclick:()=>this.hooks.rename()},this.meta.name),btn('search',t('searchDoc'),()=>this.searchBar()));
    this.bottom.replaceChildren(tbtn('pen-line',t('edit'),()=>this.startEdit()),tbtn('signature',t('sign'),()=>this.startEdit().then(()=>this.pickSign())),tbtn('layout-grid',t('pages'),()=>this.hooks.pages()),tbtn('wrench',t('more'),()=>this.hooks.tools()),tbtn('share',t('share'),()=>this.hooks.share(),'accent')); }

  // ---- search
  async searchBar(){ const inp=el('input',{type:'search',placeholder:t('searchDoc'),enterKeyHint:'search'}),n=el('span.cnt'); let hits=[],k=-1,tm,run=0;
    const show=()=>{ this.pages.forEach(p=>p.sv.querySelectorAll('.hit').forEach(x=>x.remove())); hits.forEach((h,i)=>this.pages[h.p].sv.append(svg('rect',{class:'hit'+(i===k?' cur':''),x:h.x,y:h.y,width:h.w,height:h.h}))); n.textContent=inp.value.trim()?(hits.length?t('of',{a:k+1,b:hits.length}):'0'):''; if(hits[k]) this.goto(hits[k].p,hits[k].y-80); };
    const go=d=>{ if(hits.length){ k=(k+d+hits.length)%hits.length; show(); } };
    const find=async()=>{ const id=++run,q=inp.value.trim().toLowerCase(); hits=[]; k=-1; if(q){ this.texts||=await this.allItems(); if(id!==run) return; for(const it of this.texts){ const s=it.str.toLowerCase(); let i=-1; while((i=s.indexOf(q,i+1))>=0) hits.push({p:it.p,x:it.x+it.w*i/s.length,y:it.y,w:it.w*q.length/s.length,h:it.h}); } if(hits.length) k=Math.max(0,hits.findIndex(h=>h.p>=this.cur())); } show(); };
    inp.addEventListener('input',()=>{ clearTimeout(tm); tm=setTimeout(find,250); }); inp.addEventListener('keydown',e=>{ if(e.key==='Enter') go(1); });
    this.top.replaceChildren(inp,n,btn('arrow-left',t('earlier'),()=>go(-1)),btn('arrow-right',t('later'),()=>go(1)),btn('x',t('close'),()=>{ run++; hits=[]; show(); this.readBars(); })); inp.focus(); }
  async items(i){ const pg=await this.d.pdf.getPage(i+1),c=await pg.getTextContent(),T=this.pages[i].tr,r=[];
    for(const [n,x] of c.items.entries()){ if(!x.str?.trim()) continue; const m=ops.pdfjs.Util.transform(T,x.transform),size=Math.hypot(m[2],m[3]),a=Math.atan2(m[1],m[0]); if(size<1) continue; r.push({p:i,n,str:x.str,x:m[4],base:m[5],y:m[5]-size*.95,w:x.width,h:size*1.25,size,a,font:x.fontName,css:c.styles[x.fontName]?.fontFamily||''}); } return r; }
  async allItems(){ const r=[]; for(const p of this.pages) r.push(...await this.items(p.i)); return r; }

  // ---- editing
  drawing(){ return ['pen','mark','erase','rect','oval','line','arrow','cover','redact','under','strike','link','field'].includes(this.tool); }
  async startEdit(){ if(this.editing) return; this.editing=true; this.root.classList.add('edit'); this.objs=[]; this.assets={}; this.undo=[]; this.redo=[]; this.sel=null;
    const d=await store.get('drafts',this.meta.id).catch(()=>null); if(d&&d.objs.length&&d.mod===this.meta.mod){ this.objs=d.objs; this.assets=d.assets; toast(t('restored')); }
    this.setTool('select',true); this.redraw(); }
  tools(){ return [['select','mouse-pointer-2','tSelect'],['edittext','text-cursor-input','tEdit'],['para','pilcrow','tPara'],['text','type','tText'],['pen','pencil','tPen'],['mark','highlighter','tMark'],['under','underline','tUnder'],['strike','strikethrough','tStrike'],['note','message','tNote'],['erase','eraser','tErase'],['sign','signature','tSign'],['image','image','tImage'],['stamp','stamp','tStamp'],['check','check','tCheck'],['cross','x','tCross'],['date','calendar','tDate'],['cover','rectangle-horizontal','tCover'],['redact','shield-off','tRedact'],['link','link','tLink'],['field','field','tField'],['box','square-check','tBox'],['rect','square','tRect'],['oval','circle','tOval'],['arrow','move-up-right','tArrow'],['line','minus','tLine']]; }
  setTool(k,quiet){ if(k==='sign') return this.pickSign(); if(k==='image') return this.pickImage(); this.tool=k; if(k!=='select') this.sel=null; this.root.classList.toggle('drawing',this.drawing()); this.editBars(); this.drawSel();
    const h={edittext:'hEdit',para:'hPara',under:'hMark',strike:'hMark',note:'hPlace',stamp:'hPlace',box:'hPlace',link:'hFrame',field:'hFrame',text:'hText',pen:'hDraw',mark:'hDraw',erase:'hErase',check:'hPlace',cross:'hPlace',date:'hPlace',redact:'hRedact',cover:'hDraw',rect:'hDraw',oval:'hDraw',line:'hDraw',arrow:'hDraw'}[k]; if(h&&!quiet) toast(t(h),k==='redact'?5000:2400); }
  editBars(){
    const u=btn('undo-2',t('undo'),()=>this.step(this.undo,this.redo)),r=btn('redo-2',t('redo'),()=>this.step(this.redo,this.undo)); u.disabled=!this.undo.length; r.disabled=!this.redo.length;
    this.top.replaceChildren(el('button.txt',{onclick:()=>this.cancelEdit()},t('cancel')),el('span.grow'),u,r,el('span.grow'),el('button.txt.strong',{onclick:()=>this.saveEdit()},t('done')));
    const x=this.strip?.scrollLeft||0; this.strip=el('div.strip',{},this.tools().map(([k,i,n])=>{ const b=tbtn(i,t(n),()=>this.setTool(k),k===this.tool?'on':''); b.dataset.tool=k; return b; })); this.bottom.replaceChildren(this.strip); this.strip.scrollLeft=x; this.propBar(); }
  propBar(){ const o=this.sel&&this.objs.find(x=>x.id===this.sel),k=this.tool,c=[]; const apply=f=>{ if(o){ this.snap(); f(o); this.after(o); } };
    const colors=(list,cur,fn)=>list.map(x=>el('button.dot'+(x===cur?'.on':''),{style:`--c:${x}`,'aria-label':x,onclick:()=>{ fn(x); this.propBar(); }}));
    const step=(fn)=>[btn('minus','−',()=>fn(-1)),btn('plus','+',()=>fn(1))];
    if(o){
      if(o.t==='text') c.push(btn('pencil',t('edit'),()=>this.textSheet(o)),...step(d=>apply(q=>{ q.size=Math.max(4,Math.round((q.size+d*(q.size>=30?3:1))*10)/10); })),...colors(COLORS,o.color,x=>apply(q=>q.color=x)));
      else if(ops.NOTES.includes(o.t)) c.push(btn('pencil',t('edit'),()=>this.askObj(o)));
      else if(o.t!=='image'&&!o.redact&&!o.mul){ if(o.sw) c.push(...step(d=>apply(q=>q.sw=Math.max(.5,q.sw+d*.7)))); c.push(...colors(COLORS,o.fill||o.color,x=>apply(q=>q.fill?q.fill=x:q.color=x))); }
      c.unshift(btn('trash-2',t('del'),()=>{ this.snap(); this.objs=this.objs.filter(q=>q!==o); this.sel=null; this.after(); },'danger'),btn('copy',t('duplicate'),()=>{ this.snap(); const n={...structuredClone(o),id:uid(),x:o.x+12,y:o.y+12}; delete n.cover; this.objs.push(n); this.sel=n.id; this.after(n); }));
      if(this.pages.length>1&&!o.cover&&!ops.NOTES.includes(o.t)) c.push(el('button.chip',{onclick:()=>{ this.snap(); this.pages.forEach(p=>{ if(p.i!==o.p) this.objs.push({...structuredClone(o),id:uid(),p:p.i,x:Math.min(o.x,Math.max(0,p.w-o.w)),y:Math.min(o.y,Math.max(0,p.h-o.h))}); }); this.after(); toast('✓ '+t('allPages')); }},t('allPages')));
    } else if(k==='pen'||k==='mark'){ const s=this.st[k]; c.push(...colors(k==='pen'?COLORS:MARKS,s.color,x=>s.color=x),el('input',{type:'range',min:k==='pen'?.6:6,max:k==='pen'?10:32,step:.2,value:s.sw,'aria-label':t(k==='pen'?'tPen':'tMark'),oninput:e=>s.sw=+e.target.value})); }
    else if(['rect','oval','line','arrow','under','strike'].includes(k)){ const s=this.st.shape; c.push(...colors(COLORS,s.color,x=>s.color=x),el('input',{type:'range',min:.6,max:10,step:.2,value:s.sw,'aria-label':t('tLine'),oninput:e=>s.sw=+e.target.value})); }
    this.props.replaceChildren(...c); this.props.classList.toggle('on',!!c.length); }
  snap(){ this.undo.push(JSON.stringify(this.objs)); if(this.undo.length>60) this.undo.shift(); this.redo=[]; }
  step(a,b){ if(!a.length) return; b.push(JSON.stringify(this.objs)); this.objs=JSON.parse(a.pop()); this.sel=null; this.after(); }
  async after(o){ if(o?.t==='text') await measure(o); this.redraw(); this.editBars(); this.draft(); }
  draft(){ clearTimeout(this.dt); this.dt=setTimeout(()=>{ if(this.editing) store.put('drafts',this.meta.id,{objs:this.objs,assets:this.assets,mod:this.meta.mod}).catch(e=>console.warn(e)); },400); }
  async cancelEdit(){ if(this.objs.length&&!await confirmSheet(t('dropEdits'),t('dropEditsD'),t('discard'))) return; this.endEdit(); }
  endEdit(){ clearTimeout(this.dt); this.editing=false; this.objs=[]; this.sel=null; this.tool='select'; this.root.classList.remove('drawing'); store.del('drafts',this.meta.id); this.redraw(); this.readBars(); }
  async saveEdit(){ if(!this.objs.length) return this.endEdit(); const ok=await busy(t('saving'),async()=>{ const out=await ops.bake(this.bytes,this.objs,this.pages,this.assets); await this.hooks.commit(out); return true; }); if(ok){ this.endEdit(); toast(t('saved')); } }

  url(k){ this.urls||={}; return this.urls[k]||=URL.createObjectURL(new Blob([this.assets[k].bytes],{type:this.assets[k].type})); }
  node(o){ const g=svg('g',{'data-o':o.id,transform:`translate(${o.x} ${o.y}) rotate(${o.r||0} ${o.w/2} ${o.h/2})`,opacity:o.op??1}); if(o.mul) g.style.mixBlendMode='multiply';
    if(o.t==='text'){ ops.textLines(o).forEach((s,i)=>{ const x=svg('text',{x:0,y:(i*ops.lhOf(o)+ops.ASC)*o.size,fill:o.color,style:`font:${fontCss(o)};white-space:pre`}); x.textContent=s; g.append(x); }); if(o.frame) g.append(svg('path',{d:ops.framePath(o),fill:'none',stroke:o.color,'stroke-width':o.size*.12})); }
    else if(o.t==='note') g.append(svg('path',{d:'M1 1h18v16H1z',fill:'#f5b81a',stroke:'#8c6100'}),svg('path',{d:'M5 6h10M5 9.5h10M5 13h6',stroke:'#8c6100',fill:'none'}));
    else if(o.t==='link') g.append(svg('rect',{width:o.w,height:o.h,fill:'#1d4ed822',stroke:'#1d4ed8','stroke-dasharray':'3 2'}));
    else if(o.t==='field'||o.t==='box'){ g.append(svg('rect',{width:o.w,height:o.h,fill:'#f2f7ff',stroke:'#59668c','stroke-width':.8})); if(o.t==='field'){ const x=svg('text',{x:3,y:Math.min(o.h-3,12),fill:'#59668c',style:'font:9px PSans'}); x.textContent=o.name; g.append(x); } }
    else if(o.t==='image') g.append(svg('image',{href:this.url(o.src),width:o.w,height:o.h,preserveAspectRatio:'none'}));
    else g.append(svg('path',{d:ops.pathOf(o),fill:o.fill||'none',stroke:o.sw?o.color:'none','stroke-width':o.sw||0,'stroke-linecap':'round','stroke-linejoin':'round'}));
    g.append(svg('rect',{x:-4,y:-4,width:o.w+8,height:o.h+8,fill:'transparent'})); return g; }
  redraw(){ for(const p of this.pages){ p.sv.replaceChildren(...this.objs.filter(o=>o.p===p.i).flatMap(o=>[o.cover?svg('rect',{x:o.cover.x,y:o.cover.y,width:o.cover.w,height:o.cover.h,fill:o.cover.color}):null,this.node(o)]).filter(Boolean)); } this.drawSel(); }
  drawSel(){ this.pagesEl?.querySelectorAll('.selbox').forEach(x=>x.remove()); const o=this.sel&&this.objs.find(x=>x.id===this.sel); if(!o) return; const u=1/this.s,g=svg('g',{class:'selbox',transform:`translate(${o.x} ${o.y}) rotate(${o.r||0} ${o.w/2} ${o.h/2})`});
    g.append(svg('rect',{x:-4*u,y:-4*u,width:o.w+8*u,height:o.h+8*u,fill:'none',stroke:'var(--accent)','stroke-width':1.6*u,'stroke-dasharray':`${5*u} ${4*u}`,'pointer-events':'none'}));
    const h=(k,x,y)=>g.append(svg('circle',{cx:x,cy:y,r:7*u,fill:k==='size'?'var(--accent)':'#fff',stroke:k==='size'?'#fff':'var(--accent)','stroke-width':2*u,'pointer-events':'none'}),svg('circle',{'data-h':k,cx:x,cy:y,r:20*u,fill:'transparent'}));
    const nt=ops.NOTES.includes(o.t); if(!o.redact&&!nt) h('rot',o.w/2,-26*u); if(o.t!=='note') h('size',o.w+4*u,o.h+4*u); this.pages[o.p].sv.append(g); }
  at(e,p){ const r=p.sv.getBoundingClientRect(); return [(e.clientX-r.left)/r.width*p.w,(e.clientY-r.top)/r.height*p.h]; }
  cancelDraw(){ if(this.act?.tmp) this.act.tmp.remove(); if(this.act?.orig){ Object.assign(this.act.o,JSON.parse(this.act.orig)); this.undo.pop(); this.redraw(); } this.act=null; }
  add(o,select=true){ this.snap(); o.id=uid(); this.objs.push(o); if(select){ this.sel=o.id; this.tool='select'; this.root.classList.remove('drawing'); } return this.after(o); }
  pointer(){ const root=this.pagesEl;
    root.addEventListener('pointerdown',e=>{ if(!this.editing) return; if(!e.isPrimary){ this.cancelDraw(); return; } const pe=e.target.closest('.page'); if(!pe) return; const p=this.pages[+pe.dataset.p],[x,y]=this.at(e,p),k=this.tool; const a=this.act={p,x,y,cx:e.clientX,cy:e.clientY,moved:false}; if(e.pointerType==='mouse') e.preventDefault();
      if(k==='select'){ const h=e.target.dataset?.h,g=e.target.closest('[data-o]'); const id=h?this.sel:g?.dataset.o; a.o=this.objs.find(o=>o.id===id); if(a.o){ a.h=h||'move'; a.s={...a.o}; } }
      else if(k==='pen'||k==='mark'){ a.pts=[[x,y]]; const s=this.st[k]; a.tmp=svg('path',{fill:'none',stroke:s.color,'stroke-width':s.sw,'stroke-linecap':'round','stroke-linejoin':'round'}); if(k==='mark') a.tmp.style.mixBlendMode='multiply'; p.sv.append(a.tmp); }
      else if(k==='erase'){ a.first=true; this.erase(e,a); }
      else if(this.drawing()){ a.tmp=svg('path',{}); p.sv.append(a.tmp); } });
    addEventListener('pointermove',this.pm=e=>{ const a=this.act; if(!a||!e.isPrimary||this.dead) return; const [x,y]=this.at(e,a.p); if(!a.moved&&Math.hypot(e.clientX-a.cx,e.clientY-a.cy)<5) return; a.moved=true;
      if(a.pts){ for(const c of (e.getCoalescedEvents?.()||[e])) a.pts.push(this.at(c,a.p)); a.tmp.setAttribute('d','M'+a.pts.map(q=>q.map(v=>v.toFixed(1)).join(' ')).join(' L')); }
      else if(this.tool==='erase') this.erase(e,a);
      else if(a.tmp){ a.shape=this.shape(a,x,y); const o=a.shape; for(const [k,v] of Object.entries({d:ops.pathOf(o),transform:`translate(${o.x} ${o.y})`,fill:o.fill||'none',stroke:o.sw?o.color:'none','stroke-width':o.sw||0})) a.tmp.setAttribute(k,v); }
      else if(a.o){ const o=a.o,s=a.s,dx=x-a.x,dy=y-a.y; if(!a.orig){ this.snap(); a.orig=JSON.stringify(s); this.sel=o.id; }
        if(a.h==='move'){ o.x=s.x+dx; o.y=s.y+dy; }
        else if(a.h==='rot'){ let d=Math.atan2(y-(s.y+s.h/2),x-(s.x+s.w/2))*180/Math.PI+90; const n=Math.round(d/45)*45; if(Math.abs(d-n)<4) d=n; o.r=Math.round(d*10)/10; }
        else { const r=-(s.r||0)*Math.PI/180,lx=dx*Math.cos(r)-dy*Math.sin(r),ly=dx*Math.sin(r)+dy*Math.cos(r); let w=Math.max(6,s.w+lx),h=Math.max(6,s.h+ly); const free=['rect','oval','line','arrow','link','field','box'].includes(o.t)||o.ww;
          if(!free){ const q=Math.max(8/Math.max(s.w,s.h),((s.w+lx)*s.w+(s.h+ly)*s.h)/(s.w*s.w+s.h*s.h)); w=s.w*q; h=s.h*q; if(o.t==='text') o.size=Math.max(4,Math.round(s.size*q*10)/10); }
          if(o.ww){ o.ww=Math.max(o.size*2,w); wrap(o); w=o.w; h=o.h; }
          // keep the top left corner in place while rotated
          const R=-r,dw=(w-s.w)/2,dh=(h-s.h)/2; o.w=w; o.h=h; o.x=s.x+dw*Math.cos(R)-dh*Math.sin(R)-dw; o.y=s.y+dw*Math.sin(R)+dh*Math.cos(R)-dh; }
        const n=a.p.sv.querySelector(`[data-o="${o.id}"]`); n?.replaceWith(this.node(o)); this.drawSel(); } });
    const up=e=>{ const a=this.act; if(!a||!e.isPrimary) return; this.act=null; const tap=!a.moved&&e.type==='pointerup',k=this.tool; a.tmp?.remove();
      if(e.type==='pointercancel'){ if(a.orig) this.after(a.o); return; }
      if(a.pts){ const s=this.st[k],P=a.pts,xs=P.map(q=>q[0]),ys=P.map(q=>q[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(1,Math.max(...xs)-x),h=Math.max(1,Math.max(...ys)-y); const o={t:'ink',p:a.p.i,x,y,w,h,pts:P.map(q=>[(q[0]-x)/w,(q[1]-y)/h]),color:s.color,sw:s.sw}; if(k==='mark') o.mul=true; this.add(o,false); }
      else if(k==='under'||k==='strike'){ if(a.moved){ const [x,y]=this.at(e,a.p); this.markText(k,a,x,y).catch(er=>toast(t('err',{e:er.message}))); } }
      else if(a.shape&&(k==='link'||k==='field')){ if(a.shape.w>8&&a.shape.h>6) this.askObj(a.shape,true); }
      else if(a.shape){ if(a.shape.w>3||a.shape.h>3) this.add(a.shape,k!=='cover'&&k!=='redact'); }
      else if(a.erased) this.after();
      else if(k==='select'){ if(a.o){ if(tap){ if(this.sel===a.o.id&&a.h==='move'&&a.o.t==='text') this.textSheet(a.o); this.sel=a.o.id; this.drawSel(); this.propBar(); } else this.after(a.o); } else if(tap){ this.sel=null; this.drawSel(); this.propBar(); } }
      else if(tap){ if(k==='text') this.textSheet({t:'text',p:a.p.i,x:a.x,y:a.y-this.st.text.size*.7,text:'',...this.st.text},true);
        else if(k==='note') this.askObj({t:'note',p:a.p.i,x:a.x-10,y:a.y-10,w:20,h:20,text:''},true);
        else if(k==='box') this.askObj({t:'box',p:a.p.i,x:a.x-8,y:a.y-8,w:16,h:16,name:''},true);
        else if(k==='stamp') ask(t('tStamp'),{value:t('waterDef'),ok:t('apply')}).then(s=>{ if(s?.trim()) this.add({t:'text',p:a.p.i,x:a.x,y:a.y-14,f:'sans',b:true,i:false,size:22,color:'#dc2626',frame:true,text:s.trim()}); });
        else if(k==='para') this.pickPara(a.p,a.x,a.y).catch(er=>{ console.error(er); toast(t('err',{e:er.message})); });
        else if(k==='date'){ this.add({t:'text',p:a.p.i,x:a.x,y:a.y-9,...this.st.text,text:new Date().toLocaleDateString(locale,{day:'2-digit',month:'2-digit',year:'numeric'})}); }
        else if(k==='check'||k==='cross'){ this.add({t:k,p:a.p.i,x:a.x-8,y:a.y-8,w:16,h:16,color:'#111111',sw:2.2},false); }
        else if(k==='edittext') this.pickText(a.p,a.x,a.y).catch(er=>{ console.error(er); toast(t('err',{e:er.message})); }); } };
    addEventListener('pointerup',this.pu=up); addEventListener('pointercancel',up); }
  shape(a,x,y){ const k=this.tool,o={t:k,p:a.p.i,x:Math.min(x,a.x),y:Math.min(y,a.y),w:Math.max(1,Math.abs(x-a.x)),h:Math.max(1,Math.abs(y-a.y))},s=this.st.shape; if(k==='cover') return {...o,t:'rect',fill:'#ffffff'}; if(k==='link'||k==='field') return {...o,fill:'#1d4ed822',color:'#1d4ed8',sw:1}; if(k==='under'||k==='strike') return {...o,t:'rect',fill:s.color+'33'}; if(k==='redact') return {...o,t:'rect',fill:'#000000',redact:true}; if(k==='line'||k==='arrow'){ if(o.h<4) o.h=.1; if(o.w<4) o.w=.1; o.fx=x<a.x; o.fy=y<a.y; } return {...o,color:s.color,sw:s.sw}; }
  // Name of a field, address of a link, text of a comment
  async askObj(o,isNew){ const link=o.t==='link',v=await ask(t({note:'tNote',link:'tLink',field:'tField',box:'tBox'}[o.t]),{value:link?(o.page!=null?String(o.page+1):o.url||''):o.t==='note'?o.text:o.name||'',note:link?t('linkTo'):o.t==='note'?null:t('name'),ok:t('done'),multi:o.t==='note'}); if(v==null||!v.trim()) return; const s=v.trim(),q={};
    if(link){ if(/^\d{1,5}$/.test(s)){ const n=+s; if(n<1||n>this.pages.length) return toast(t('badRange',{n:this.pages.length})); q.page=n-1; q.url=null; } else { let u=/^[^\s@/]+@[^\s@]+$/.test(s)?'mailto:'+s:/^(https?:|mailto:|tel:)/i.test(s)?s:'https://'+s; try{ u=new URL(u).href; }catch{ return toast(t('linkTo')); } q.url=u; q.page=null; } } else if(o.t==='note') q.text=s; else q.name=s.slice(0,80);
    if(isNew){ const {fill,color,sw,...r}=o; await this.add({...r,...q},false); } else { this.snap(); Object.assign(o,q); await this.after(o); } }
  // Lines under or through the text between two points
  async markText(k,a,x,y){ const all=await this.pageText(a.p),[A,B]=a.y<=y?[[a.x,a.y],[x,y]]:[[x,y],[a.x,a.y]],rows=[]; const inY=i=>{ const y=i.base-i.size*.35; return y>=A[1]-i.size*.6&&y<=B[1]+i.size*.6; }; for(const i of all.filter(inY).sort((p,q)=>p.base-q.base||p.x-q.x)){ const r=rows.find(r=>Math.abs(r.base-i.base)<i.size*.3); r?r.it.push(i):rows.push({base:i.base,size:i.size,it:[i]}); }
    const out=[]; rows.forEach((r,n)=>{ let x0=n?-1e9:A[0],x1=n<rows.length-1?1e9:B[0]; if(rows.length===1) [x0,x1]=[Math.min(x0,x1),Math.max(x0,x1)]; const it=r.it.filter(i=>i.x+i.w>x0&&i.x<x1); if(!it.length) return; const l=Math.max(x0,Math.min(...it.map(i=>i.x))),e=Math.min(x1,Math.max(...it.map(i=>i.x+i.w))); if(e-l<2) return; out.push({t:'line',id:uid(),p:a.p.i,x:l,y:r.base+r.size*(k==='under'?.14:-.28),w:e-l,h:.1,fx:false,fy:false,color:this.st.shape.color,sw:Math.max(.7,r.size*.07)}); });
    if(!out.length) return toast(t('noText'),4500); this.snap(); this.objs.push(...out); await this.after(); }
  erase(e,a){ const g=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('[data-o]'); if(!g) return; if(!a.erased){ this.snap(); a.erased=true; } this.objs=this.objs.filter(o=>o.id!==g.dataset.o); this.redraw(); }

  textSheet(o,isNew){ const s={...o}; return sheet(t(o.ww?'tPara':o.cover?'tEdit':'tText'),close=>{
      const ta=el('textarea',{value:s.ww?s.raw:s.text,placeholder:t('textPh'),rows:s.ww?8:3}); const look=()=>{ ta.style.fontFamily=fam(s); ta.style.fontWeight=s.b?700:400; ta.style.fontStyle=s.i&&s.f!=='hand'?'italic':'normal'; seg.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.f===s.f)); bb.classList.toggle('on',!!s.b); ib.classList.toggle('on',!!s.i); };
      const seg=el('div.seg',{},['sans','serif','hand'].map(f=>{ const b=el('button',{onclick:()=>{ s.f=f; look(); }},t(f)); b.dataset.f=f; return b; })),bb=btn('bold',t('bold'),()=>{ s.b=!s.b; look(); }),ib=btn('italic',t('italic'),()=>{ s.i=!s.i; look(); }); look(); setTimeout(()=>ta.focus(),50); const num=el('b.szv'),sz=d=>{ if(d) s.size=Math.max(4,Math.round((s.size+d*(s.size>=30?3:1))*10)/10); num.textContent=s.size; }; sz(0);
      return [ta,el('div.line',{},seg,bb,ib),el('div.line',{},el('span.grow',{},t('size')),btn('minus','−',()=>sz(-1)),num,btn('plus','+',()=>sz(1))),el('button.big',{onclick:async()=>{ s.text=ta.value.replace(/\s+$/,'').replace(/\t/g,'    '); if(s.ww) s.raw=s.text; close(); const {f,b,i,size,raw}=s; if(!o.cover) Object.assign(this.st.text,{f,b,i,size}); if(isNew){ if(s.text||s.cover) await this.add(s); } else { this.snap(); if(!s.text&&!o.cover) this.objs=this.objs.filter(q=>q!==o); else Object.assign(o,{text:s.text,f,b,i,size},s.ww?{raw}:{}); await this.after(o); } }},t('done'))]; }); }
  // Level text of a page without what lies under a cover
  async pageText(p,cv=p.cv){ return visible((await this.items(p.i)).filter(i=>Math.abs(i.a)<.02).map(i=>({...i,a:0,s:i.str})),cv,cv.width/p.w); }
  runAt(all,hit){ const row=all.filter(i=>Math.abs(i.base-hit.base)<hit.size*.25&&Math.abs(i.size-hit.size)<hit.size*.3).sort((a,b)=>a.x-b.x); let a=row.indexOf(hit),b=a; while(a>0&&row[a].x-(row[a-1].x+row[a-1].w)<hit.size*1.1) a--; while(b<row.length-1&&row[b+1].x-(row[b].x+row[b].w)<hit.size*1.1) b++;
    const run=row.slice(a,b+1); let text=''; run.forEach((r,i)=>{ if(i){ const q=run[i-1]; if(r.x-(q.x+q.w)>hit.size*.15&&!/\s$/.test(text)&&!/^\s/.test(r.str)) text+=' '; } text+=r.str; }); return {run,hit,text,base:hit.base,size:hit.size,x0:run[0].x,x1:Math.max(...run.map(r=>r.x+r.w))}; }
  async styleOf(p,hit){ const k=p.i+':'+hit.font; this.fnames||={}; const nm=this.fnames[k]??=await ops.fontName(this.bytes,p.i,hit.n).catch(()=>''); return {f:/times|tinos|serif|georgia|garamond|cambria|roman|PT ?Serif/i.test(nm+' '+hit.css.replace('sans-serif',''))?'serif':/calibri|carlito/i.test(nm)?'cal':'sans',b:/bold|black|heavy|semib/i.test(nm),i:/ital|obliq/i.test(nm)}; }
  hitText(all,x,y){ return all.filter(i=>x>=i.x-4&&x<=i.x+i.w+4&&y>=i.y-3&&y<=i.y+i.h+3).sort((a,b)=>Math.abs(a.y+a.h/2-y)-Math.abs(b.y+b.h/2-y))[0]; }
  async lineObj(p,r,cv=p.cv){ const sz=r.size,cov={x:r.x0-1,y:r.base-sz*.93,w:r.x1-r.x0+2,h:sz*1.2},{bg,fg}=colorsAt(cv,cv.width/p.w,cov); return {t:'text',p:p.i,x:r.x0,y:r.base-ops.ASC*sz,size:Math.round(sz*10)/10,text:r.text,color:fg,...await this.styleOf(p,r.hit),cover:{...cov,color:bg}}; }
  // Take a line of the page's own text, cover it and put an editable copy in its place
  async pickText(p,x,y){ const all=await this.pageText(p),hit=this.hitText(all,x,y); if(!hit){ toast(t('noText'),4500); return; } return this.textSheet(await this.lineObj(p,this.runAt(all,hit)),true); }
  // The same for a whole paragraph
  async pickPara(p,x,y){ const all=await this.pageText(p),hit=this.hitText(all,x,y); if(!hit){ toast(t('noText'),4500); return; } const me=this.runAt(all,hit),sz=me.size,rows=[me];
    const next=(r,d)=>{ const c=all.filter(i=>(i.base-r.base)*d>sz*.7&&(i.base-r.base)*d<sz*2.2&&Math.abs(i.size-sz)<sz*.12&&i.x<me.x1&&i.x+i.w>me.x0).sort((a,b)=>(a.base-b.base)*d)[0]; return c&&this.runAt(all,c); };
    for(const d of [-1,1]) for(let r=me;;){ const q=next(r,d); if(!q||rows.length>200) break; const o=rows.length>1?Math.abs(rows[1].base-rows[0].base):0; if(o&&Math.abs(Math.abs(q.base-r.base)-o)>sz*.25) break; d<0?rows.unshift(q):rows.push(q); r=q; }
    const right=Math.max(...rows.map(r=>r.x1)),left=Math.min(...rows.map(r=>r.x0)),at=rows.indexOf(me); let a=at,b=at; const cut=i=>rows[i-1].x1<right-Math.max(sz*4,(right-left)*.15)||BUL.test(rows[i].text)||rows[i].x0>rows[i-1].x0+sz*.9; while(a>0&&!cut(a)) a--; while(b<rows.length-1&&!cut(b+1)) b++;
    const R=rows.slice(a,b+1),L=Math.min(...R.map(r=>r.x0)),f=R[0],e=R[R.length-1],q={s:f.text.trim()}; for(const r of R.slice(1)) joinLine(q,r.text,true); const st=await this.styleOf(p,hit),cov={x:L-1,y:f.base-sz*.93,w:Math.max(...R.map(r=>r.x1))-L+2,h:e.base-f.base+sz*1.2},{bg,fg}=this.colorsAt(p,cov); const o={t:'text',p:p.i,x:L,y:f.base-ops.ASC*sz,size:Math.round(sz*10)/10,color:fg,...st,ww:Math.max(right,...R.map(r=>r.x1))-L+1,lh:R.length>1?(e.base-f.base)/(R.length-1)/sz:ops.LH,cover:{...cov,color:bg}}; mc.font=fontCss(o); const ind=R.length>1&&f.x0-L>sz*.5?Math.round((f.x0-L)/mc.measureText('\u00a0').width):0; o.raw=o.text='\u00a0'.repeat(ind)+q.s; return this.textSheet(o,true); }
  /** Replace in the whole document; the result stays open for checking */
  async replaceAll(find,to){ await this.startEdit(); const lc=s=>s.toLowerCase(),q=lc(find),cnt=s=>lc(s).split(q).length-1,rep=s=>{ let r='',i=0; for(;;){ const j=lc(s).indexOf(q,i); if(j<0) return r+s.slice(i); r+=s.slice(i,j)+to; i=j+q.length; } }; let n=0; const add=[],mine=[...this.objs];
    const edits=mine.filter(o=>o.t==='text'&&cnt(o.raw??o.text)); 
    for(const p of this.pages){ const raw=(await this.items(p.i)).filter(i=>Math.abs(i.a)<.02); if(!raw.length) continue; const probe=lc(raw.map(i=>i.str).join('')).replace(/\s/g,''); if(!probe.includes(q.replace(/\s/g,''))) continue;
      const cv=await ops.renderPage(await this.d.pdf.getPage(p.i+1),2,5e6); try{ const all=await this.pageText(p,cv),done=new Set(); for(const i of all){ if(done.has(i)) continue; const r=this.runAt(all,i); r.run.forEach(x=>done.add(x)); const c=cnt(r.text); if(!c||mine.some(o=>o.p===p.i&&o.cover&&r.base>o.cover.y&&r.base<o.cover.y+o.cover.h&&r.x0<o.cover.x+o.cover.w&&r.x1>o.cover.x)) continue; const o=await this.lineObj(p,r,cv); o.text=rep(r.text); o.id=uid(); await measure(o); add.push(o); n+=c; } } finally{ free(cv); } }
    if(!add.length&&!edits.length) return 0; this.snap(); for(const o of edits){ const k=o.ww?'raw':'text'; n+=cnt(o[k]); o[k]=rep(o[k]); await measure(o); } this.objs.push(...add); await this.after(); const f=add[0]||edits[0]; this.goto(f.p,f.y-80); return n; }
  // Links and comments while reading
  async tapAt(p,x,y){ const pg=await this.d.pdf.getPage(p.i+1),an=await (p.an||=pg.getAnnotations()); for(const a of [...an].reverse()){ if(!['Link','Text','Widget'].includes(a.subtype)||a.hidden) continue; const [x0,y0]=pt(p.tr,a.rect[0],a.rect[1]),[x1,y1]=pt(p.tr,a.rect[2],a.rect[3]); const g=a.subtype==='Text'?6:2; if(x<Math.min(x0,x1)-g||x>Math.max(x0,x1)+g||y<Math.min(y0,y1)-g||y>Math.max(y0,y1)+g) continue;
      if(a.subtype==='Widget'){ if(!a.readOnly) this.hooks.form(); return true; }
      if(a.subtype==='Text'){ const s=a.contentsObj?.str||''; sheet(t('tNote'),close=>{ const ta=el('textarea',{value:s,rows:5}); const go=v=>{ close(); busy(t('saving'),async()=>this.hooks.commit(await (await import('./more.js')).setNote(this.bytes,p.i,a.id,v))); }; return [ta,el('div.two',{},el('button.big',{onclick:()=>ta.value===s?close():go(ta.value)},t('done')),el('button.big.plain',{onclick:()=>go(null)},t('del')))]; }); return true; }
      if(a.url&&/^(https?|mailto|tel):/i.test(a.url)){ sheet(t('tLink'),close=>[el('p.note',{style:'overflow-wrap:anywhere'},a.url),el('button.big',{onclick:()=>{ close(); window.open(a.url,'_blank','noopener'); }},t('openL'))]); return true; }
      if(a.dest){ const d=typeof a.dest==='string'?await this.d.pdf.getDestination(a.dest):a.dest; if(d) this.goto(typeof d[0]==='number'?d[0]:await this.d.pdf.getPageIndex(d[0])); return true; } } return false; }
  colorsAt(p,r){ return colorsAt(p.cv,p.cv.width/p.w,r); }

  async placeImage(bytes,type,w,h,rel=.45){ const k='a'+uid(); this.assets[k]={bytes,type}; const p=this.pages[this.cur()],W=Math.min(p.w*rel,w),H=W*h/w; this.tool='select'; const f=Math.min(1,p.h*.7/H); const sc=this.scroller,vy=(sc.scrollTop+sc.clientHeight/2-p.el.offsetTop)/this.s; await this.add({t:'image',p:p.i,src:k,w:W*f,h:H*f,x:(p.w-W*f)/2,y:Math.min(Math.max(10,vy-H*f/2),Math.max(10,p.h-H*f-10))}); }
  async pickImage(){ const [f]=await pick('image/*'); if(!f) return; await busy(t('busy'),async()=>{ const c=toCanvas(await loadImage(f),2000),png=f.type==='image/png'||f.type==='image/webp'; const b=await toBytes(c,png?'image/png':'image/jpeg',.88); const {width,height}=c; free(c); await this.placeImage(b,png?'image/png':'image/jpeg',width,height,.6); }); }
  async pickSign(){ const s=await signSheet(); if(s) await this.placeImage(s.bytes,'image/png',s.w,s.h,.32); }
}

function trim(c,pad=8){ const g=c.getContext('2d'),{width:w,height:h}=c,d=g.getImageData(0,0,w,h).data; let x0=w,y0=h,x1=-1,y1=-1; for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(d[(y*w+x)*4+3]>24){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; } if(x1<0) return null; x0=Math.max(0,x0-pad); y0=Math.max(0,y0-pad); x1=Math.min(w-1,x1+pad); y1=Math.min(h-1,y1+pad); const o=canvas(x1-x0+1,y1-y0+1); o.getContext('2d').drawImage(c,-x0,-y0); return o; }
const keepSign=async c=>{ const q=trim(c); if(!q) return null; const s={id:uid(),bytes:await toBytes(q,'image/png'),w:q.width,h:q.height}; await store.put('sigs',s.id,s); return s; };
export function signSheet(){ return sheet(t('mySigns'),(close,body)=>{ const list=el('div.signs'); const fill=async()=>{ const a=await store.all('sigs'); list.replaceChildren(...a.map(s=>el('div.sg',{},el('button',{'aria-label':t('tSign'),onclick:()=>close(s)},el('img',{src:URL.createObjectURL(new Blob([s.bytes],{type:'image/png'})),alt:''})),btn('trash-2',t('del'),async()=>{ if(await confirmSheet(t('delSign'),'',t('del'))){ await store.del('sigs',s.id); fill(); } })))); if(!a.length&&!body.dataset.auto){ body.dataset.auto=1; } }; fill();
    return [list,el('div.two',{},el('button.big',{onclick:async()=>{ const s=await drawSign(); if(s) close(s); }},t('newSign')),el('button.big.plain',{onclick:async()=>{ const [f]=await pick('image/*'); if(!f) return; const s=await busy(t('busy'),async()=>keepSign(cutPaper(toCanvas(await loadImage(f),1400)))); if(s) close(s); }},t('signPhoto'))),el('p.note',{},t('signNote'))]; }); }
function drawSign(){ return sheet(t('signHere'),close=>{ const c=canvas(1500,750),g=c.getContext('2d'); c.className='pad'; let col='#1d3fae',strokes=[],cur=null; g.lineCap=g.lineJoin='round';
    const draw=()=>{ g.clearRect(0,0,c.width,c.height); g.strokeStyle=g.fillStyle=col; for(const s of strokes){ if(s.length<3){ g.beginPath(); g.arc(s[0][0],s[0][1],6,0,7); g.fill(); continue; } let w=9; for(let i=1;i<s.length-1;i++){ const a=s[i-1],b=s[i],n=s[i+1],v=Math.hypot(b[0]-a[0],b[1]-a[1]); w+=(Math.max(5,13-v*.16)-w)*.3; g.lineWidth=w; g.beginPath(); g.moveTo((a[0]+b[0])/2,(a[1]+b[1])/2); g.quadraticCurveTo(b[0],b[1],(b[0]+n[0])/2,(b[1]+n[1])/2); g.stroke(); } } };
    const at=e=>{ const r=c.getBoundingClientRect(); return [(e.clientX-r.left)/r.width*c.width,(e.clientY-r.top)/r.height*c.height]; };
    c.addEventListener('touchstart',e=>e.preventDefault(),{passive:false}); c.addEventListener('pointerdown',e=>{ c.setPointerCapture?.(e.pointerId); cur=[at(e)]; strokes.push(cur); draw(); }); c.addEventListener('pointermove',e=>{ if(cur){ for(const q of (e.getCoalescedEvents?.()||[e])) cur.push(at(q)); draw(); } }); const up=()=>cur=null; c.addEventListener('pointerup',up); c.addEventListener('pointercancel',up);
    return [c,el('div.line',{},['#1d3fae','#111111'].map(x=>el('button.dot',{style:`--c:${x}`,'aria-label':x,onclick:()=>{ col=x; draw(); }})),el('span.grow'),el('button.chip',{onclick:()=>{ strokes=[]; draw(); }},t('clear'))),el('button.big',{onclick:async()=>{ if(strokes.length) close(await keepSign(c)); }},t('done'))]; }); }
// Ink on paper -> transparent background
export function cutPaper(c){ const {width:w,height:h}=c,g=c.getContext('2d',{willReadFrequently:true}),s=canvas(w/24,h/24),q=canvas(w,h); s.getContext('2d').drawImage(c,0,0,s.width,s.height); const qg=q.getContext('2d'); qg.imageSmoothingQuality='high'; qg.filter='blur(2px)'; qg.drawImage(s,0,0,w,h); const bg=qg.getImageData(0,0,w,h).data,im=g.getImageData(0,0,w,h),d=im.data; for(let i=0;i<d.length;i+=4){ const l=d[i]*.3+d[i+1]*.59+d[i+2]*.11,b=bg[i]*.3+bg[i+1]*.59+bg[i+2]*.11,k=l/Math.max(b,1); d[i+3]=Math.max(0,Math.min(255,(.86-k)*900)); } g.putImageData(im,0,0); return c; }
