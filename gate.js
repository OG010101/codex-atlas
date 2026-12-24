'use strict';
const mapRequest=(()=>{
  const demo=document.body.dataset.demo==='true';
  const form=document.getElementById('gate'),field=form?.querySelector('input');
  const json={'Content-Type':'application/json','X-Map':'1'};
  const storageKey='map.resume.v1';
  let key='',proof='',expires=0;
  function saved(){
    try{return localStorage.getItem(storageKey)}catch{return null}
  }
  function forget(value){
    if(value&&saved()===value){
      try{localStorage.removeItem(storageKey)}catch{}
    }
  }
  async function lock(notify=true){
    if(!key)return;
    const auth='Bearer '+key;
    key='';
    document.body.replaceChildren();
    forget(proof);
    if(notify){
      try{
        await fetch('/lock',{method:'POST',headers:{...json,Authorization:auth},body:'{}',
          keepalive:true,redirect:'error',signal:AbortSignal.timeout(4000)});
      }catch{}
    }
    location.replace('/');
  }
  async function request(path,options={}){
    if(!['/api','/history','/work','/send','/answer','/layout.js','/map.js','/desk.js'].includes(path))throw Error();
    if(demo)return fetch(path,{...options,redirect:'error',credentials:'omit',cache:'no-store'});
    if(!key||Date.now()>=expires){lock();throw Error()}
    const r=await fetch(path,{...options,redirect:'error',credentials:'omit',cache:'no-store',
      headers:{...options.headers,Authorization:'Bearer '+key}});
    if(r.status===403){lock(false);throw Error()}
    return r;
  }
  async function load(path){
    const r=await request(path);
    if(!r.ok)throw Error();
    const script=document.createElement('script');
    script.src=URL.createObjectURL(await r.blob());
    try{
      await new Promise((resolve,reject)=>{
        script.onload=resolve;script.onerror=reject;document.head.append(script);
      });
    }finally{URL.revokeObjectURL(script.src);script.remove()}
  }
  async function showWorkspace(){
      document.body.replaceChildren(document.getElementById('workspace').content.cloneNode(true));
      document.addEventListener('focusin',event=>{
        if(event.target.matches('input,textarea'))event.target.autocomplete='off';
      });
      const lockButton=document.getElementById('lockMap');
      if(demo)lockButton.remove();
      else lockButton.onclick=()=>lock();
      for(const path of ['/layout.js','/map.js','/desk.js'])await load(path);
      window.dispatchEvent(new Event('map-ready'));
  }
  async function enter(resume){
    field.disabled=true;
    form.hidden=!!resume;
    try{
      const body=JSON.stringify(resume?{proof:resume}:{code:field.value.trim(),trust:document.getElementById('rememberBrowser').checked});
      field.value='';
      const r=await fetch(resume?'/session/restore':'/login',{method:'POST',headers:json,body,
        redirect:'error',credentials:'same-origin',signal:AbortSignal.timeout(6000)});
      if(!r.ok){
        if(resume&&r.status===403)forget(resume);
        throw Error();
      }
      const session=await r.json();
      if(!session.proof||!session.key||!Number.isFinite(session.expires))throw Error();
      if(resume&&saved()!==resume)return location.reload();
      ({key,proof,expires}=session);
      if(!resume){
        try{localStorage.setItem(storageKey,proof)}catch{}
      }
      const check=()=>{if(Date.now()>=expires)lock()};
      function scheduleExpiry(){
        if(Date.now()>=expires)return lock();
        setTimeout(scheduleExpiry,Math.min(2147483647,expires-Date.now()+1));
      }
      scheduleExpiry();
      document.addEventListener('visibilitychange',check);
      addEventListener('storage',event=>{
        if((event.key===storageKey||event.key===null)&&saved()!==proof)lock(false);
      });
      addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
      await showWorkspace();
    }catch{
      if(key)return lock();
      form.hidden=false;
      field.disabled=false;field.focus();
      form.querySelector('[role=alert]').textContent=resume?'Сеанс завершён. Введите новый код.':'Вход не выполнен. Проверьте запуск карты и получите новый код в Терминале.';
    }
  }
  if(demo){
    showWorkspace().catch(()=>{
      document.body.textContent='Не удалось загрузить демоверсию. Обновите страницу.';
    });
    return request;
  }
  form.onsubmit=e=>{
    e.preventDefault();
    if(!field.disabled)enter(null);
  };
  const resume=saved();
  if(resume)enter(resume);
  return request;
})();
