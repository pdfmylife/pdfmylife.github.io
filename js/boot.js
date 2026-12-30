// Start screen: never leaves an empty page. Shows progress, then the reason and a retry button if the start fails
(function(){
  var done=false,errs=[],box=function(){ return document.getElementById('boot'); };
  function show(m){ var b=box(); if(done||!b) return; b.className='bad'; var p=b.querySelector('p'); p.textContent=m; b.querySelector('button').hidden=false; }
  function note(m){ if(done||!m) return; errs.push(String(m).slice(0,200)); show(errs.slice(-3).join('\n')); }
  addEventListener('error',function(e){ var s=e.target&&(e.target.src||e.target.href); note(e.message||(s?'Load: '+s.split('/').pop():'')); },true);
  addEventListener('unhandledrejection',function(e){ note(e.reason&&e.reason.message||e.reason); });
  addEventListener('DOMContentLoaded',function(){ var b=box(); if(b) b.querySelector('button').addEventListener('click',function(){ location.reload(); }); });
  setTimeout(function(){ if(!done&&!errs.length){ var b=box(); if(b) b.querySelector('button').hidden=false; } },20000);
  window.__bootfail=function(e){ note(e&&e.message||e); };
  window.__booted=function(){ done=true; };
})();
