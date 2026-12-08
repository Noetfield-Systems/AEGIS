/* AEGIS / Tabler color-mode controller — persistent dark, light and system.
 * Same-origin, CSP-safe, shared by public console, private ISC and workbench.
 */
(function(){
'use strict';
const storage='aegis_color_mode_v1';
const modes=['dark','light','system'];
let mode='dark';
try{const saved=localStorage.getItem(storage);if(modes.includes(saved))mode=saved}catch{}
const media=typeof window.matchMedia==='function'?window.matchMedia('(prefers-color-scheme: dark)'):null;
function effective(){return mode==='system'?(media?.matches?'dark':'light'):mode}
function paint(){
 const value=effective(),html=document.documentElement;
 html.setAttribute('data-bs-theme',value);
 html.setAttribute('data-aegis-theme',value);
 html.setAttribute('data-aegis-mode',mode);
 html.style.colorScheme=value;
 document.querySelectorAll('[data-theme-choice]').forEach(button=>{
  const selected=button.dataset.themeChoice===mode;
  button.setAttribute('aria-pressed',String(selected));
  button.classList.toggle('active',selected);
 });
 document.querySelectorAll('[data-theme-toggle]').forEach(button=>{
  button.setAttribute('aria-label',value==='dark'?'Switch to light appearance':'Switch to dark appearance');
  button.setAttribute('title',value==='dark'?'Switch to light appearance':'Switch to dark appearance');
 });
 document.dispatchEvent(new CustomEvent('aegis:theme',{detail:{mode,effective:value}}));
}
function set(next){if(!modes.includes(next))return;mode=next;try{localStorage.setItem(storage,next)}catch{}paint()}
function cycle(){set(effective()==='dark'?'light':'dark')}
window.AegisTheme={set,cycle,current:()=>mode,effective};
document.documentElement.dataset.bsTheme=effective();
document.documentElement.dataset.aegisTheme=effective();
document.documentElement.dataset.aegisMode=mode;
document.documentElement.style.colorScheme=effective();
document.addEventListener('DOMContentLoaded',()=>{
 document.addEventListener('click',event=>{
  const choice=event.target.closest('[data-theme-choice]'),toggle=event.target.closest('[data-theme-toggle]');
  if(choice){event.preventDefault();set(choice.dataset.themeChoice);choice.closest('.appearance-select')?.removeAttribute('open')}
  else if(toggle){event.preventDefault();cycle()}
 });
 paint();
});
media?.addEventListener?.('change',()=>{if(mode==='system')paint()});
window.addEventListener('storage',event=>{
 if(event.key===storage&&modes.includes(event.newValue)){mode=event.newValue;paint()}
});
})();
// Public institutional navigation: one disclosure at a time, Escape and outside click,
// and a source-derived section index on the original policy/developer pages.
document.addEventListener('DOMContentLoaded',()=>{
 const nav=document.querySelector('.ae-global-nav');
 if(nav){
  const menus=[...nav.querySelectorAll('details.appearance-select,details.ae-mobile-menu')];
  const close=(menu,restore=false)=>{if(!menu.open)return;menu.open=false;if(restore)menu.querySelector('summary')?.focus()};
  for(const menu of menus){
   menu.addEventListener('toggle',()=>{if(menu.open)for(const other of menus)if(other!==menu)close(other)});
   menu.addEventListener('click',event=>{if(event.target.closest('a[href]'))close(menu)});
  }
  document.addEventListener('pointerdown',event=>{for(const menu of menus)if(!menu.contains(event.target))close(menu)});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'){const menu=menus.find(m=>m.open);if(menu){event.preventDefault();close(menu,true)}}});
  const mq=matchMedia('(min-width:1221px)');mq.addEventListener('change',()=>menus.forEach(m=>close(m)));
 }
 const main=document.querySelector('main.ae-policy');
 if(main&&!main.querySelector('.ae-policy-toc')){
  const sections=[...main.querySelectorAll(':scope > section')].filter(s=>s.querySelector('h2'));
  if(sections.length>1){
   const toc=document.createElement('nav');toc.className='ae-policy-toc';toc.setAttribute('aria-label',document.documentElement.lang==='fr-CA'?'Dans cette page':'On this page');
   sections.forEach((s,i)=>{if(!s.id)s.id='section-'+(i+1);const a=document.createElement('a');a.href='#'+s.id;a.textContent=s.querySelector('h2').textContent;toc.append(a)});
   sections[0].before(toc);
  }
 }
});
