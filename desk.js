'use strict';
function shouldNotify(old,t){
  return Boolean(old&&t&&['done','error','decision','stopped'].includes(t.state)&&(old.id!==t.id||old.state!==t.state));
}
function liveTitle(t){
  return ({done:uiText('Готово'),running:uiText('В работе'),decision:uiText('Нужно решение'),error:uiText('Ошибка'),stopped:uiText('Остановлено'),idle:uiText('Новый чат'),unknown:uiText('Проверьте Codex')})[t.state]||uiText('Нет статуса');
}
const deskUI=(()=>{
  const win=$('desk'),signals=$('signals'),seen=new Map(),operations=new Map();
  let session=null;
  async function post(path,body){
    const r=await mapRequest(path,{method:'POST',headers:{'Content-Type':'application/json','X-Map':'1'},body:JSON.stringify(body)});
    if(!r.ok)throw new Error(r.status);
    return r.json();
  }
  function chat(id){return projects.flatMap(p=>p.chats).find(c=>c.id===id)}
  function changed(){
    for(const p of projects)for(const c of p.chats){
      if(!c.live)continue;
      const t=c.live,old=seen.get(c.id);
      seen.set(c.id,t);
      if(shouldNotify(old,t)){
        const label=liveTitle(t)+' · '+c.title;
        const n=el('div','signal');
        n.append(button(label,'',()=>{if(!win.open){openProject(p.id);open(c.id);n.remove()}}),button('×','dismiss',()=>n.remove()));
        signals.append(n);
        while(signals.children.length>5)signals.firstChild.remove();
        if(document.hidden)document.title='● '+label;
      }
    }
    const s=session;
    if(!s?.id||!win.open)return;
    const c=chat(s.id);
    if(!c){s.send.disabled=true;s.info.textContent=uiText('Чат недоступен');s.log.replaceChildren();s.tools.replaceChildren();s.key='';return}
    const next=JSON.stringify([c.version,c.live]);
    if(next!==s.key){
      s.c=c;s.key=next;
      if(!s.confirming)controls(s);
      load(s,false);
    }
  }
  async function load(s,earlier){
    const request=++s.read;
    try{
      const result=await post('/history',{id:s.id,before:earlier?s.before:null});
      if(session!==s||request!==s.read)return;
      const log=s.log,top=log.scrollTop,h=log.scrollHeight,atEnd=h-top-log.clientHeight<52;
      if(!earlier&&s.rows.size&&!result.items.some(r=>s.rows.has(r.n))){s.rows.clear();s.before=null}
      for(const row of result.items)s.rows.set(row.n,row);
      if(earlier||s.before==null||result.before<s.before){s.before=result.before;s.more=result.more}
      log.replaceChildren();
      if(s.more)log.append(button(uiText('Загрузить предыдущие'),'soft',()=>load(s,true)));
      for(const r of [...s.rows.values()].sort((a,b)=>a.n-b.n)){
        const msg=el('div','bubble '+r.role);
        msg.append(el('small','',(r.role==='user'?uiText('Вы'):(r.origin==='Демо'?uiText(r.origin):r.origin||'Codex'))+(r.at?' · '+fmt(r.at):'')),el('p','',r.origin==='Демо'&&(r.role==='assistant'||r.example||(r.example==null&&r.n===1&&r.text.startsWith('Что решили по теме «')))?demoReply(r.text):r.text));
        if(r.images)msg.append(el('small','',uiText('Изображения · ')+r.images));
        log.append(msg);
      }
      if(!result.items.length&&!earlier)log.append(el('p','hint',uiText('Здесь появится переписка.')));
      log.scrollTop=earlier?top+log.scrollHeight-h:atEnd||!h?log.scrollHeight:top;
      if(!s.confirming)controls(s);
    }catch{s.info.textContent=uiText('История недоступна. Проверьте соединение.');s.key=''}
  }
  function controls(s){
    if(!s.c)return;
    const t=s.c.live;
    if(s.info.textContent===uiText('Принято Codex')&&t.state==='done')s.info.textContent='';
    s.state.dataset.state=t.state;s.state.textContent=liveTitle(t);
    s.tools.replaceChildren();
    s.send.disabled=s.busy||['running','decision'].includes(t.state);
    if(['running','decision'].includes(t.state)){
      s.tools.append(button(uiText('Остановить'),'soft',()=>review(s,{action:'stop',id:s.id,turn:t.id},uiText('Остановить текущую работу?'))));
      if(t.state==='decision')s.tools.append(el('span','',uiText('Подтвердите в Codex ↗')));
    }
  }
  async function encode(file){
    const data=await new Promise((resolve,reject)=>{
      const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(file);
    });
    return {name:file.name,data};
  }
  function review(s,payload,message){
    if(s.busy||s.confirming)return;
    s.confirming=true;s.title.disabled=true;s.check.hidden=false;s.form.hidden=true;s.tools.hidden=true;
    const back=()=>{s.confirming=false;s.title.disabled=false;s.check.hidden=true;s.form.hidden=false;s.tools.hidden=false;controls(s)};
    const go=button(['start','send'].includes(payload.action)?uiText('Подтвердить отправку'):uiText('Подтвердить'),'primary',async()=>{
      s.busy=true;go.disabled=true;cancel.disabled=true;s.close.disabled=true;
      s.info.textContent=uiText('Передаю в Codex…');
      try{
        const scope=s.id||s.group;
        const signature=JSON.stringify({...payload,files:payload.files?.map(f=>[f.name,f.size,f.lastModified])});
        let op=operations.get(scope);
        if(op?.signature!==signature){op={signature,request:crypto.randomUUID()};operations.set(scope,op)}
        if(payload.files)payload.files=await Promise.all(payload.files.map(encode));
        const result=await post('/work',{...payload,confirmed:true,request:op.request});
        operations.delete(scope);
        if(payload.files){
          drafts.delete(s.id||s.group);s.text.value='';s.files.value='';s.names.textContent='';
          for(const tile of document.querySelectorAll('.tile'))if(tile.dataset.id===s.id)tile.querySelector('textarea').value='';
        }
        s.busy=false;s.close.disabled=false;back();
        s.info.textContent=uiText('Принято Codex');
        if(payload.action==='start'){
          s.id=result.id;s.title.hidden=true;s.state.textContent=uiText('В работе');s.head.textContent=payload.title;
          s.send.disabled=true;s.send.textContent=uiText('Отправить');s.links.append(link(uiText('Оригинал'),'codex://threads/'+s.id));
          seen.set(s.id,{id:result.turn,state:'running'});
        }
        s.key='';await update();changed();
      }catch(e){
        s.busy=false;s.close.disabled=false;back();
        s.info.textContent=e.message==='409'?uiText('Проверьте версию чата, имя и формат файлов. Автоповтора нет.'):uiText('Нет подтверждения. Проверьте оригинал перед повтором.');
      }
    });
    const cancel=button(uiText('Назад'),'soft',back);
    s.check.replaceChildren(el('p','',message),cancel,go);
    go.focus();
  }
  function open(id='',quick=false){
    const c=chat(id);
    if(win.open||id&&!c)return;
    const s=session={c,id,group:projectId,read:0,rows:new Map()};
    const bar=el('div','dbar'),links=s.links=el('div','dlinks');
    s.close=button('×','dclose',()=>win.close());s.close.setAttribute('aria-label',uiText('Закрыть чат'));
    s.head=el('h2','',c?.title||uiText('Новый чат'));
    bar.append(s.head,s.close);
    s.state=el('span','dstate',c?'':'Codex');links.append(s.state,el('span','',shortName(data.title)));
    if(c&&!c.demo)links.append(link(uiText('Оригинал'),c.url));
    s.title=el('input','dtitle');s.title.placeholder=uiText('Название чата');s.title.maxLength=100;s.title.hidden=!!c;
    s.log=el('div','history');s.log.tabIndex=0;
    if(!c)s.log.append(el('p','hint',uiText('Чат появится в этом проекте после первого сообщения. Перед запуском вы увидите текст и список файлов.')));
    s.tools=el('div','dtools');
    const form=s.form=el('div','dform'),foot=el('div','dfoot');
    s.text=el('textarea');s.text.rows=3;s.text.maxLength=32000;s.text.placeholder=uiText('Сообщение для Codex');
    s.text.value=drafts.get(id||s.group)||'';
    s.text.oninput=()=>{
      drafts.set(s.id||s.group,s.text.value);
      for(const tile of document.querySelectorAll('.tile'))if(tile.dataset.id===s.id)tile.querySelector('textarea').value=s.text.value;
    };
    s.files=el('input');s.files.type='file';s.files.multiple=true;s.files.hidden=true;
    s.files.accept='.png,.jpg,.jpeg,.webp,.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.json';
    s.names=el('small','names');
    s.files.onchange=()=>{s.names.textContent=[...s.files.files].map(f=>f.name).join(' · ')};
    const attach=button(uiText('＋ Файлы'),'soft',()=>s.files.click());attach.title=uiText('До 5 файлов, всего до 20 МБ');
    s.send=button(c?uiText('Отправить'):uiText('Создать и отправить'),'primary',()=>{
      const files=[...s.files.files],title=s.c?.title||s.title.value.trim(),text=s.text.value;
      if(!title)return s.title.focus();
      if(!text.trim())return s.text.focus();
      if(files.length>5||files.reduce((a,f)=>a+f.size,0)>20*1024**2){s.info.textContent=uiText('До 5 файлов, всего до 20 МБ');return}
      const payload=s.id?{action:'send',id:s.id,version:s.c.version}:{action:'start',title,group:s.group};
      review(s,{...payload,text,files},[shortName(data.title)+' › '+title,text,files.length?(document.body.dataset.demo?uiText('Демо · '):uiText('Локальные копии для Codex · '))+s.names.textContent:'',document.body.dataset.demo?uiText('Учебный ответ без обращения к модели.'):uiText('Запустится Codex. Расходуются токены.')].filter(Boolean).join('\n\n'));
    });
    s.text.onkeydown=e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();s.send.click()}};
    foot.append(attach,s.send);form.append(s.names,s.files,s.text,foot);
    s.check=el('div','check');s.check.hidden=true;
    s.info=el('small','dinfo');s.info.setAttribute('role','status');
    win.replaceChildren(bar,links,s.title,s.log,s.tools,form,s.check,s.info);
    win.oncancel=e=>{if(s.busy)e.preventDefault()};
    win.onclose=()=>{session=null;win.replaceChildren()};
    win.showModal();
    if(c){changed();s.text.focus()}else s.title.focus();
    if(quick&&!s.send.disabled)s.send.click();
  }
  return {open,changed};
})();
