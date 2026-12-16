(() => {
 const root=document.getElementById('drop-map'),picker=root.querySelector('[data-theme-picker]');
 const media=window.matchMedia('(prefers-color-scheme: dark)'),key='dropmyinfo-theme';
 let preference='system';
 try{const saved=localStorage.getItem(key);if(['light','dark','system'].includes(saved))preference=saved;}catch{}
 function apply(){
  const theme=preference==='system'?(media.matches?'dark':'light'):preference;
  root.dataset.theme=theme;document.documentElement.style.colorScheme=theme;
  document.documentElement.style.background=theme==='light'?'#f4f7f5':'#101419';
  document.body.style.background=theme==='light'?'#f4f7f5':'#101419';
  document.querySelector('meta[name="theme-color"]').content=theme==='light'?'#f4f7f5':'#101419';
  picker.value=preference;root.dispatchEvent(new Event('themechange'));
 }
 picker.addEventListener('change',()=>{preference=picker.value;try{localStorage.setItem(key,preference);}catch{}apply();});
 media.addEventListener('change',()=>{if(preference==='system')apply();});
 window.addEventListener('storage',event=>{if(event.key===key||event.key===null){preference=['light','dark','system'].includes(event.newValue)?event.newValue:'system';apply();}});
 apply();
})();
