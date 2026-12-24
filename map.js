'use strict';
// Тематический текст привязан к проверенной дате. Итоги берём из доступных веток.
function projectText(b,chats){
  const sections=[
    {title:uiText('Где мы сейчас'),body:b.status+' '+b.decision},
    {title:uiText('Следующий шаг'),body:b.next}
  ];
  if(b.goal)sections.push({title:uiText('Цель'),body:b.goal});
  if(b.note){
    let heading=uiText('По материалам проекта');
    for(const part of b.note.split(/\n\s*\n/)){
      if(part.startsWith('### ')){
        const [label,...body]=part.slice(4).split('\n');
        heading=label;
        if(body.length){sections.push({title:heading,body:body.join('\n')});heading=''}
        continue;
      }
      if(part.trim())sections.push({title:heading,body:part.trim()});
      heading='';
    }
  }
  if(b.change&&b.change!==b.status)sections.push({title:uiText('Последнее подтверждённое изменение'),body:b.change});
  if(b.waiting)sections.push({title:uiText('Ждём ответа'),body:b.waiting});
  const extracts=chats.filter(c=>c.excerpt).slice(0,3);
  if(extracts.length)sections.splice(1,0,{title:uiText('Из последних ответов Codex'),body:extracts.map(c=>c.title+' · '+c.excerpt).join('\n\n')});
  const items=chats.map(c=>({
    id:c.id,title:c.title,source:c.source,
    earlier:!c.excerpt&&!c.summary&&!!c.previous?.summary,at:c.excerpt?(c.live?.end||c.at):c.summary?c.at:c.previous?.at,
    body:c.excerpt?uiText('Из ответа · ')+c.excerpt:c.summary||c.previous?.summary||uiText('Итог ждёт подтверждения.')
  }));
  return {sections:sections.filter(x=>x.body),items};
}
function visibleProjects(projects,query,source){
  const normalize=s=>s.toLocaleLowerCase('ru').replace(/[’‘]/g,"'").replace(/[‑–—]/g,'-');
  const q=normalize(query.trim());
  return projects.map(p=>{
    const match=normalize(p.title).includes(q);
    const chats=p.chats.filter(c=>(!source||source===c.source)&&(match||normalize(c.title+' '+(c.summary||c.previous?.summary||'')).includes(q)));
    return {...p,chats,match};
  }).filter(p=>p.chats.length||(!source&&p.match))
    .sort((a,b)=>(b.chats[0]?.at||0)-(a.chats[0]?.at||0)||a.title.localeCompare(b.title,'ru'));
}
const $=id=>document.getElementById(id),search=document.querySelector('input'),dialog=document.querySelector('dialog');
function bindTheme(button){
  const key='project-map.theme';
  let value='evening';
  try{if(localStorage.getItem(key)==='day')value='day'}catch{}
  function paint(){
    const evening=value==='evening';
    document.documentElement.dataset.theme=value;
    button.setAttribute('aria-pressed',String(evening));
    button.title=evening?uiText('Включить дневной режим'):uiText('Включить вечерний режим');
  }
  button.onclick=()=>{
    value=value==='evening'?'day':'evening';
    paint();
    try{localStorage.setItem(key,value)}catch{}
  };
  window.addEventListener('atlas-language',paint);
  paint();
}
bindTheme($('theme'));
const view=$('view'),world=$('world'),list=$('list');
let data,rows=[],cards=[],selected='',style='map',mode='',tag='',busy=false;
let zoom=1,dx=0,dy=0,drag,camera='home';
const drafts=new Map(),delivery=new Map(),pending=new Set(),requests=new Map();
const paths={
  layers:'M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  orbit:'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 .01 0M19 2a3 3 0 1 0 .01 0',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  tree:'M5 3v16h5M5 7h5M13 7h7m-7 12h7',
  search:'M10 3a7 7 0 1 0 .01 0M15 15l6 6',external:'M7 17 18 6M8 6h10v10',
  fit:'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6',
  home:'M3 11 12 3l9 8M5 10v11h5v-7h4v7h5V10',
  left:'m15 6-6 6 6 6',right:'m9 6 6 6-6 6',send:'M12 19V5M5 12l7-7 7 7',
  clock:'M12 3a9 9 0 1 0 .01 0M12 7v5l3 2',
  plus:'M12 4v16M4 12h16'
};
function icon(kind){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[kind]);svg.append(path);return svg;
}
document.querySelectorAll('[data-icon]').forEach(n=>n.prepend(icon(n.dataset.icon)));
function el(name,cls='',text=''){
  const e=document.createElement(name);e.className=cls;e.textContent=text;return e;
}
function button(name,cls,fn){
  const e=el('button',cls,name);e.onclick=fn;return e;
}
function link(text,url){
  const e=el('a','',text);e.href=url;e.target='_blank';e.rel='noreferrer noopener';e.append(icon('external'));return e;
}
const date=s=>document.documentElement.lang==='en'?s.slice(0,10):s.slice(0,10).split('-').reverse().join('.');
const fmt=(v,time=true)=>new Intl.DateTimeFormat(document.documentElement.lang==='en'?'en-GB':'ru-RU',{day:'2-digit',month:'2-digit',year:'numeric',hour:time?'2-digit':undefined,minute:time?'2-digit':undefined,timeZone:'Europe/Moscow'}).format(new Date(typeof v==='number'?v*1000:v));
const sourceNames=()=>({catalog:uiText('Привязки проектов'),telegram:uiText('Журнал Telegram'),journal:uiText('Журнал проекта'),codex:'Codex',chatgpt:'ChatGPT'});
let projects=[],projectId='',atlasScroll=0,atlasStyle='map',atlasQuery='',atlasSource='';
const shortName=v=>v;
const countWord=(n,one,few,many)=>n+' '+(document.documentElement.lang==='en'?(n===1?one:many):n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?few:many);
const countChats=n=>countWord(n,uiText('чат'),uiText('чата'),uiText('чатов'));
// Only the bundled examples have predefined translated titles and answers.
let lastSnapshot;
function demoReply(value) {
  if (!value || document.documentElement.lang !== 'en') return value;
  return uiText(value).replace(/^Демо · сообщение принято локально\. Вложений: (\d+)\.$/,'Demo · message received locally. Attachments: $1.');
}
function localizedSnapshot(raw) {
  if (document.documentElement.lang !== 'en') return raw;
  if (!raw.demo) {
    // Localize server placeholders only, never chat content or project names.
    const local = structuredClone(raw);
    for (const p of [local,...local.projects]) {
      if (p.id==='unsorted' && p.title==='Без проекта') p.title='No project';
      if (p.brief.sourceDateOnly && ['Нет подтверждённых решений','Обсуждения проекта. Управленческая сводка пока не подтверждена.'].includes(p.brief.status))
        p.brief.status=uiText(p.brief.status);
      for(const c of p.chats) if(c.snapshotOnly && ['Служебный чат · открыть в Codex','Архивная ссылка. Чат не восстановлен в рабочем списке.','Открыть историю в ChatGPT'].includes(c.summary))
        c.summary=uiText(c.summary);
    }
    return local;
  }
  const copy=structuredClone(raw);
  for (const p of [copy,...copy.projects]) {
    const b=p.brief;
    const example=Boolean(b.goal && b.metrics.length);
    if(example) p.title=uiText(p.title);
    for(const key of ['status','stage','goal','next']) b[key]=uiText(b[key]);
    for(const item of [...b.tasks,...b.metrics]) item.label=uiText(item.label);
    for(const chat of p.chats) {
      if(example && chat.example!==false) chat.title=uiText(chat.title);
      chat.summary=demoReply(chat.summary);
    }
  }
  return copy;
}
window.addEventListener('atlas-language',()=>{
  if (!lastSnapshot) return;
  attachProjects(localizedSnapshot(lastSnapshot));
  render();
  updateBadge();
  $('fresh').title=uiText('Свежесть источников · ')+data.version.slice(0,12);
});
function attachProjects(v){
  const {projects:extra=[],...pilot}=v;
  projects=[pilot,...extra].map(p=>({...p,version:v.version}));
  const chats=new Map(projects.flatMap(p=>p.chats.map(c=>[c.id,c])));
  for(const p of projects){
    p.also=(p.also||[]).filter(k=>chats.has(k));
    p.chats=[...p.chats,...p.also.map(k=>chats.get(k))].sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id));
  }
  data=projects.find(p=>p.id===projectId)||projects[0];
  if(projectId!==data.id)projectId='';
}
function openProject(id,chatId='',detail=false){
  const target=projects.find(x=>x.id===id);if(!target)return;
  if(!projectId){
    atlasStyle=style;atlasScroll=$('atlas').scrollTop;atlasQuery=search.value;atlasSource=$('filter').value;
  }
  world.replaceChildren();list.replaceChildren();dialog.close();
  $('atlas').replaceChildren();
  projectId=id;data=target;briefOffsets.clear();briefTab='overview';
  style=chatId?'map':atlasStyle;
  search.value='';$('filter').value='';render(true);updateBadge();
  if(chatId)centerCard(chatId,false);
  if(detail)openPanel('brief');
}
function goHome(){
  if(!projectId||!data)return;
  projectId='';style=atlasStyle;search.value=atlasQuery;$('filter').value=atlasSource;
  render();$('atlas').scrollTop=atlasScroll;updateBadge();
}
function updateBadge(){
  const bad=p=>p.errors.length||p.excluded;
  $('fresh').textContent=projectId?(bad(data)?uiText('Есть пробелы'):data.day>data.brief.date?uiText('Нужна сверка'):uiText('Авто · 15 с')):
    projects.some(bad)?uiText('Есть пробелы'):uiText('Авто · 15 с');
}
function orbitCluster(p,peek){
  const mini=el('div','mini'+(p.chats.length>12?' double':''));
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 330 200');svg.setAttribute('aria-hidden','true');
  mini.append(svg);
  const cards=clockLayout(p.chats.length);
  const radius=Math.max(1,...cards.map(c=>Math.hypot(c.x,c.y)));
  for(const [i,c] of p.chats.entries()){
    const pos=cards[i+1],x=50+pos.x/radius*42,y=50+pos.y/radius*42;
    const line=document.createElementNS(ns,'line');
    for(const [key,value] of Object.entries({x1:165,y1:100,x2:x*3.3,y2:y*2}))line.setAttribute(key,value);
    svg.append(line);
    const leaf=button(String(i+1).padStart(2,'0'),'leaf '+pos.tone,()=>openProject(p.id,c.id));
    Object.assign(leaf.style,{left:x+'%',top:y+'%'});
    if(c.live)leaf.dataset.state=c.live.state;
    leaf.title=(c.live?liveTitle(c.live)+' · ':'')+c.source+' · '+c.title+' · '+fmt(c.at,false);
    leaf.setAttribute('aria-label',leaf.title);
    const show=()=>{peek.textContent=c.title+' · '+summary(c);peek.onclick=()=>openProject(p.id,c.id)};
    const restore=()=>{peek.textContent=latestBrief(p);peek.onclick=()=>openProject(p.id,'',true)};
    leaf.onmouseenter=leaf.onfocus=show;leaf.onmouseleave=leaf.onblur=restore;
    mini.append(leaf);
  }
  const core=button(shortName(p.title),'core',()=>openProject(p.id));
  core.setAttribute('aria-label',uiText('Открыть проект · ')+p.title);
  core.append(el('small','',countChats(p.chats.length)));mini.append(core);
  return mini;
}
function heading(tag,control){
  const node=el(tag,'cardHeading');
  node.append(control);
  return node;
}
function cluster(p){
  const group=el('article','cluster');group.dataset.project=p.id;
  const head=el('div','groupHead'),kinds=el('div','kinds');
  for(const src of ['Codex','ChatGPT']){
    const n=p.chats.filter(c=>c.source===src).length;
    if(n)kinds.append(el('span','',src+' · '+n));
  }
  const when=el('time','',p.chats.length?fmt(p.chats[0].at,false):uiText('Нет чатов'));when.title=uiText('Последняя активность');
  head.append(kinds,when);group.append(head);
  const peek=button(latestBrief(p),style==='map'?'peek':'clusterSummary',()=>openProject(p.id,'',true));
  peek.title=uiText('Открыть сводку проекта');
  if(style==='map')group.append(orbitCluster(p,peek));
  else group.append(heading('h2',button(shortName(p.title),'clusterTitle',()=>openProject(p.id))));
  group.append(peek);
  if(p.chats.length&&(style==='tree'||!p.match)){
    if(style!=='map')group.append(el('h3','chatLabel',uiText('Чаты · ')+p.chats.length));
    const branch=el('div','branch');
    for(const c of p.chats){
      const entry=button('','searchHit',()=>openProject(p.id,c.id));
      entry.append(el('small','',c.source+' · '+fmt(c.at,false)),el('span','',c.title));
      branch.append(entry);
    }
    group.append(branch);
  }
  const foot=el('div','groupFoot');
  const open=button(uiText('Открыть'),'',()=>openProject(p.id));open.append(icon('right'));
  open.setAttribute('aria-label',uiText('Перейти · ')+p.title);
  foot.append(button((p.brief.sourceDateOnly?uiText('Источники'):uiText('Сводка'))+' · '+date(p.brief.date),'',()=>openProject(p.id,'',true)),open);
  group.append(foot);return group;
}
const orderKey='atlas.projectOrder.v1';
let movingProject=null;
function savedOrder(){
  try{
    const ids=JSON.parse(localStorage.getItem(orderKey));
    if(Array.isArray(ids))return ids.filter(id=>typeof id==='string');
  }catch{}
  return [];
}
function saveOrder(ids){
  try{
    if(ids.length)localStorage.setItem(orderKey,JSON.stringify(ids));
    else localStorage.removeItem(orderKey);
  }catch{
    alert(uiText('Браузер не разрешил сохранить порядок проектов.'));
    return;
  }
  showAtlas(false);
}
function enableOrder(groups){
  const items=[...groups.children];
  const panel=$('atlas');
  function move(from,to,keyboard=false){
    if(to<0||to>=items.length||from===to)return;
    const ids=items.map(card=>card.dataset.project);
    ids.splice(to,0,ids.splice(from,1)[0]);
    saveOrder(ids);
    if(keyboard)panel.querySelectorAll('.orderGrip')[to]?.focus();
  }
  items.forEach((card,index)=>{
    const grip=button('','orderGrip',()=>{});
    grip.title=uiText('Перетащите проект или используйте стрелки, чтобы изменить порядок');
    grip.setAttribute('aria-label',uiText('Переместить проект · ')+projects.find(p=>p.id===card.dataset.project).title);
    grip.onkeydown=e=>{
      const columns=style==='tree'?1:getComputedStyle(groups).gridTemplateColumns.split(' ').length;
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.key];
      if(delta){e.preventDefault();move(index,index+delta,true)}
    };
    grip.onpointerdown=e=>{
      if(e.button!==0||movingProject)return;
      grip.setPointerCapture(e.pointerId);
      let target,frame,x=e.clientX,y=e.clientY;
      const label=el('div','orderLabel',card.querySelector('.core,.clusterTitle').firstChild.textContent);
      function track(){
        const bounds=panel.getBoundingClientRect();
        if(y<bounds.top+40)panel.scrollTop-=12;
        if(y>bounds.bottom-40)panel.scrollTop+=12;
        const next=document.elementFromPoint(x,y)?.closest('.cluster');
        if(next!==target){
          target?.classList.remove('orderTarget');
          target=next;
          if(target&&target!==card)target.classList.add('orderTarget');
        }
        label.style.left=Math.max(4,Math.min(x+12,innerWidth-label.offsetWidth-6))+'px';
        label.style.top=Math.max(4,Math.min(y+12,innerHeight-label.offsetHeight-6))+'px';
      }
      function tick(){track();frame=requestAnimationFrame(tick)}
      function cancel(){
        cancelAnimationFrame(frame);
        label.remove();
        card.classList.remove('orderSource');
        target?.classList.remove('orderTarget');
        grip.onpointermove=grip.onpointerup=grip.onlostpointercapture=grip.onpointercancel=null;
        document.removeEventListener('keydown',escape);
        movingProject=null;
      }
      function escape(event){if(event.key==='Escape')cancel()}
      movingProject=cancel;
      document.addEventListener('keydown',escape);
      grip.onpointercancel=grip.onlostpointercapture=cancel;
      grip.onpointermove=event=>{
        x=event.clientX;y=event.clientY;
        if(!frame&&Math.hypot(x-e.clientX,y-e.clientY)>4){
          card.classList.add('orderSource');
          panel.append(label);
          tick();
        }
      };
      grip.onpointerup=event=>{
        x=event.clientX;y=event.clientY;
        if(frame)track();
        cancel();
        move(index,items.indexOf(target));
      };
    };
    card.querySelector('.groupHead').prepend(grip);
  });
}
function projectForm(){
  const modal=el('dialog','projectCreate'),form=el('form'),field=el('input'),msg=el('p');
  modal.setAttribute('aria-label',uiText('Создание проекта'));
  field.placeholder=uiText('Название проекта');field.maxLength=90;field.required=true;
  field.setAttribute('aria-label',uiText('Название проекта'));
  const cancel=button(uiText('Отмена'),'',()=>modal.close()),save=el('button','newProject',uiText('Создать'));
  cancel.type='button';save.type='submit';
  form.append(el('h2','',uiText('Новый проект')),field,el('p','',uiText('В деморежиме проект доступен до остановки сервера. В рабочем режиме будет создана папка и проект Codex.')),msg,cancel,save);
  modal.append(form);document.body.append(modal);
  modal.onclose=()=>modal.remove();
  form.onsubmit=async e=>{
    e.preventDefault();
    if(save.disabled)return;
    save.disabled=true;msg.textContent=uiText('Создаём проект…');
    try{
      const r=await mapRequest('/work',{method:'POST',headers:{'X-Map':'1','Content-Type':'application/json'},body:JSON.stringify({action:'newProject',title:field.value.trim(),confirmed:true,request:crypto.randomUUID()})});
      if(!r.ok)throw Error(r.status);
      const result=await r.json();tag='';await update();
      modal.close();if(projects.some(p=>p.id===result.group))openProject(result.group);
    }catch(err){
      msg.textContent=err.message==='409'?uiText('Проверьте название. Такое имя уже занято или содержит недопустимые символы.'):uiText('Проверьте подключение Codex и список проектов перед повтором.');
      save.disabled=false;
    }
  };
  modal.showModal();field.focus();
}
function latestBrief(p){
  return p.brief.accepted?.length?uiText('Решение · ')+p.brief.accepted[0].text:p.brief.status;
}

function showAtlas(home){
  movingProject?.();
  const panel=$('atlas'),offset=home?0:panel.scrollTop;
  view.hidden=list.hidden=$('bar').hidden=true;
  world.replaceChildren();list.replaceChildren();rows=[];cards=[];
  const visible=visibleProjects(projects,search.value,$('filter').value);
  const order=savedOrder(),rank=new Map(order.map((id,i)=>[id,i]));
  if(order.length)visible.sort((a,b)=>(rank.get(a.id)??order.length)-(rank.get(b.id)??order.length));
  const total=new Set(visible.flatMap(p=>p.chats.map(c=>c.id))).size;
  const bar=el('div','atlasTop'),groups=el('div','groups '+style);
  const filtered=!!(search.value.trim()||$('filter').value);
  bar.append(el('h1','',countWord(visible.length,uiText('проект'),uiText('проекта'),uiText('проектов'))+' · '+countChats(total)),
    el('span','',filtered?uiText('Для перестановки сбросьте поиск и фильтр'):uiText('Тяните за ⠿, чтобы переместить проект')));
  bar.append(button(uiText('＋ Новый проект'),'newProject',projectForm));
  if(order.length&&!filtered)bar.append(button(uiText('Вернуть по активности'),'resetOrder',()=>saveOrder([])));
  groups.append(...visible.map(cluster));
  panel.replaceChildren(bar,groups);
  if(!filtered)enableOrder(groups);
  $('notice').hidden=!!visible.length;
  $('notice').textContent=visible.length?'':uiText('Ничего не найдено. Измените поиск или источник.');
  panel.scrollTop=offset;
}
function setupNavigation(){
  document.title=projectId?shortName(data.title)+' · Atlas.OG':'Atlas.OG';
  $('atlas').hidden=!!projectId;$('projectBar').hidden=!projectId;
  $('homeLabel').textContent=projectId?uiText('Все проекты'):'Atlas.OG';
  const backIcon=$('home').querySelector('.logo');
  for(const part of $('home').querySelectorAll('.brandmark,.emblem')) part.style.display=projectId?'none':'block';
  backIcon.hidden=$('homeLabel').hidden=!projectId;
  if(projectId) backIcon.replaceChildren(icon('left'));
  search.placeholder=projectId?uiText('Найти чат'):uiText('Проект или чат');
  search.setAttribute('aria-label',search.placeholder);
  for(const k of ['map','grid','tree'])$(k).setAttribute('aria-pressed',String(k===style));
  if(!projectId)return;
  $('activeTitle').textContent=shortName(data.title)+' · '+countChats(data.chats.length);
  const rel=$('activeLinks');rel.replaceChildren();
  for(const p of projects){
    if(p.id===projectId)continue;
    const linked=data.parent===p.id||p.parent===projectId;
    const shared=p.chats.some(c=>data.chats.some(d=>d.id===c.id));
    if(linked||shared)rel.append(button((shared?uiText('Общий чат · '):uiText('Связь · '))+shortName(p.title),'',()=>openProject(p.id)));
  }
  if(!data.readOnlyProject)rel.prepend(button(uiText('＋ Новый чат'),'newChat',()=>deskUI.open()));
  const docs=data.brief.sources?.filter(s=>s.url.startsWith('https://')&&!s.url.startsWith('https://chatgpt.com/'))||[];
  if(docs.length)rel.append(button(uiText('Материалы · ')+docs.length,'',()=>openPanel('materials')));
  rel.append(button(uiText('Развернуть сводку'),'',()=>openPanel('brief')));
}
function recent(){
  const a=[...Object.entries(data.drive),['chatgpt',data.chats.find(c=>c.cloud?.started)?.cloud.started||0],['codex',data.chats.find(c=>c.source==='Codex')?.at||0]].sort((a,b)=>b[1]-a[1])[0];
  return a[1]?sourceNames()[a[0]]+' · '+fmt(a[1]):uiText('Нет данных');
}
const summary=c=>c.excerpt?uiText('Из ответа · ')+c.excerpt:c.summary||(c.previous?.summary?
  uiText('Ранее · ')+fmt(c.previous.at,false)+' · '+c.previous.summary:uiText('Есть новая активность. Итог ждёт подтверждения.'));
const reading=new Set(),sentAt=new Map(),loading=new WeakSet();
const notices=()=>({
  waiting:uiText('В очереди · проверка каждые 15 мин'),claimed:uiText('Передаю в ChatGPT…'),
  sent:uiText('Отправлено · жду ответ'),unknown:uiText('Отправка не подтверждена · автоповтора нет'),
  different:uiText('В ветке другой вопрос · проверьте ответ'),expired:uiText('Очередь истекла · не отправлено'),
  conflict:uiText('Ветка изменилась · не отправлено'),answered:uiText('Получен ответ ChatGPT'),
  interrupted:uiText('Ответ прерван'),no_text:uiText('Нет нового текстового ответа')
});
function locked(c){
  return pending.has(c.id)||!!(c.cloud&&(!c.cloud.available||
    !['completed','failed','interrupted'].includes(c.cloud.status)||
    ['waiting','claimed','sent','unknown'].includes(c.cloud.state)));
}
function receiptText(c){
  if(delivery.has(c.id))return delivery.get(c.id);
  if(!c.cloud)return c.live&&['running','decision','error'].includes(c.live.state)?liveTitle(c.live)+uiText(' · Откройте «Чат»'):'';
  const m=c.cloud;
  if(!m.available)return m.checked?uiText('Данные устарели · ждём сверку'):uiText('Ждём подключения · проверка каждые 15 мин');
  return notices()[m.state]||(locked(c)?uiText('ChatGPT отвечает…'):'');
}
function showResult(id,message){
  if(message)delivery.set(id,message);else delivery.delete(id);
  const c=data?.chats.find(x=>x.id===id),card=document.querySelector('[data-id="'+id+'"]');
  if(!card||!c)return;
  card.querySelector('.receipt').textContent=receiptText(c);
  card.querySelector('.write').disabled=locked(c);
  card.querySelector('textarea').disabled=pending.has(id);
  card.querySelector('textarea').value=drafts.get(id)||'';
}
function previousAnswer(a,wait){
  return !!(a.previous||['waiting','claimed','sent','unknown'].includes(a.state)||(wait&&(!a.at||a.at<wait)));
}
async function readAnswer(card,c){
  const box=card.querySelector('.response');
  if(!reading.has(c.id)||loading.has(box))return;
  loading.add(box);
  try{
    const r=await mapRequest('/answer',{method:'POST',headers:{'X-Map':'1','Content-Type':'application/json'},
      body:JSON.stringify({id:c.id}),signal:AbortSignal.timeout(6500)});
    if(!r.ok)throw Error();
    const a=await r.json();
    if(!card.isConnected||!reading.has(c.id))return;
    const wait=sentAt.get(c.id);
    const older=previousAnswer(a,wait);
    if(wait&&!older&&a.text){
      sentAt.delete(c.id);showResult(c.id,uiText('Новый ответ в ветке'));
    }
    const label=[a.available===false?uiText('Нет свежих данных'):'',older?uiText('Предыдущий ответ'):'',
      a.at?fmt(a.at)+uiText(' МСК'):'',a.truncated?uiText('Фрагмент'):''].filter(Boolean).join(' · ');
    const body=(c.demo?demoReply(a.text):a.text)||(a.available===false?uiText('Ожидаем синхронизацию ChatGPT.'):
      a.status==='completed'?uiText('Текстового ответа нет.'):uiText('Ожидаем завершения ответа.'));
    if(box.lastElementChild?.textContent!==body||box.firstElementChild?.textContent!==label){
      box.replaceChildren(el('small','',label),el('p','',body));
      box.scrollTop=Number(box.dataset.scroll||0);delete box.dataset.scroll;
    }
  }catch{box.textContent=uiText('Ответ недоступен. Обновите страницу карты.')}
  finally{loading.delete(box)}
}
function setReading(card,c,on){
  const toggle=card.querySelector('.toggle'),box=card.querySelector('.response');
  if(on)reading.add(c.id);else reading.delete(c.id);
  card.classList.toggle('reading',on);
  toggle.textContent=on?uiText('Сводка'):uiText('Ответ');
  toggle.setAttribute('aria-expanded',String(on));
  box.hidden=!on;card.querySelector('.summary').hidden=on;
  if(on){if(!loading.has(box))box.textContent=uiText('Загружаю ответ…');readAnswer(card,c)}
  else box.replaceChildren();
}
async function submit(c){
  if(pending.has(c.id))return;
  const text=(drafts.get(c.id)||'').trim();
  if(!text)return;
  const start=Date.now()/1000;
  pending.add(c.id);
  showResult(c.id,uiText('Проверяю адресата…'));
  if(!requests.has(c.id))requests.set(c.id,crypto.randomUUID());
  try{
    const r=await mapRequest('/send',{method:'POST',headers:{'X-Map':'1','Content-Type':'application/json'},
      body:JSON.stringify({id:c.id,version:c.version,text,confirmed:true,request:requests.get(c.id)}),signal:AbortSignal.timeout(30000)});
    if(!r.ok){
      if(r.status===409){
        requests.delete(c.id);showResult(c.id,uiText('Ветка изменилась или занята. Проверьте черновик.'));
        update();return;
      }
      throw Error();
    }
    const {state}=await r.json();
    if(['pending','queued','waiting'].includes(state)){
      requests.delete(c.id);drafts.delete(c.id);
      if(c.cloud){
        c.cloud.state=state;showResult(c.id,'');
      }else{
        sentAt.set(c.id,start);
        showResult(c.id,state==='queued'?uiText('В очереди Codex'):uiText('В очереди · запуск ещё не подтверждён'));
      }
      const card=document.querySelector('[data-id="'+c.id+'"]');
      if(card)setReading(card,c,true);
      update();
    }else if(state==='unavailable'){
      requests.delete(c.id);showResult(c.id,uiText('Codex недоступен. Текст сохранён в плитке.'));
    }else throw Error();
  }catch{
    showResult(c.id,uiText('Статус неизвестен. Проверьте оригинал ↗'));
  }finally{
    pending.delete(c.id);showResult(c.id,delivery.get(c.id));
  }
}
function compose(c,card){
  const wrap=el('div','compose'),input=el('textarea'),cloud=c.source==='ChatGPT';
  input.rows=1;input.maxLength=cloud?4000:32000;input.placeholder=uiText('Написать в ')+c.source+'…';
  input.setAttribute('aria-label',uiText('Сообщение · ')+c.title);
  input.value=drafts.get(c.id)||'';
  const send=button('','write',()=>{
    if(!input.value.trim())return input.focus();
    if(locked(c))return;
    if(!cloud)return deskUI.open(c.id,true);
    mode='send';$('dialogTitle').textContent=uiText('Отправить в ')+c.source+'?';
    const body=$('body');
    body.replaceChildren(el('h3','',c.title),el('p','preview',input.value),
      el('p','hint',cloud?uiText('В этой ветке ChatGPT запустится модель. Проверка раз в 15 мин. До отправки оставьте сервер карты и Codex включёнными. Остановка сервера очистит очередь.'):uiText('Сообщение продолжит эту ветку и может запустить работу модели.')));
    const actions=el('div','actions');
    actions.append(button(uiText('Отмена'),'soft',()=>dialog.close()),button(uiText('Отправить'),'primary',()=>{
      dialog.close();submit(c);
    }));
    body.append(actions);dialog.showModal();
  });
  send.append(icon('send'));
  send.title=uiText('Отправить в ')+c.source;
  send.setAttribute('aria-label',send.title);
  input.oninput=()=>{
    if(input.value)drafts.set(c.id,input.value);else drafts.delete(c.id);
    delivery.delete(c.id);requests.delete(c.id);
    card.querySelector('.receipt').textContent=receiptText(c);
  };
  input.onfocus=()=>{
    if(style==='map'&&zoom<.78)centerCard(c.id,false);
    card.classList.add('typing');
  };
  wrap.onfocusout=e=>{if(!wrap.contains(e.relatedTarget))card.classList.remove('typing')};
  input.onkeydown=e=>{
    if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();send.click()}
    if(e.key==='Escape')input.blur();
  };
  send.disabled=locked(c);input.disabled=pending.has(c.id);
  wrap.append(input,send);
  const receipt=el('div','receipt',receiptText(c));receipt.setAttribute('role','status');
  card.append(wrap,receipt);
}
function tile(c,i){
  const card=el('article','tile '+cards[i+1].tone);
  card.dataset.id=c.id;
  const meta=el('div','meta'),rank=el('b','rank',String(i+1).padStart(2,'0'));
  const a=c.demo?button(uiText('Демо'),'',()=>centerCard(c.id)):link('',c.url);a.title=c.demo?uiText('Показать пример'):uiText('Открыть в ')+c.source;a.setAttribute('aria-label',a.title+' · '+c.title);
  meta.append(rank,el('span','source',c.source),el('time','',fmt(c.at)),a);
  if(c.live){
    const open=button(uiText('Чат'),'fullChat',()=>deskUI.open(c.id));
    open.dataset.state=c.live.state;
    open.title=liveTitle(c.live)+uiText(' · История и файлы');
    open.setAttribute('aria-label',uiText('Чат · ')+c.title+' · '+liveTitle(c.live));
    meta.insertBefore(open,a);
  }
  const title=button(c.title,'title',()=>{if(style==='map')centerCard(c.id);else card.querySelector('textarea')?.focus()});
  const caption=style==='map'?title:heading('h2',title);
  const text=el('p','summary'+(c.previous?' prior':''),summary(c));
  if(c.previous&&!c.excerpt)text.title=uiText('Это предыдущий итог. Новая активность ждёт сверки.');
  const head=el('div','subject');
  if(c.related)a.before(link('ChatGPT',c.related));
  if(c.snapshotOnly){
    head.append(caption);card.append(meta,head,text,c.demo?el('small','',uiText('Демо · учебный пример')):link(uiText('Открыть в ')+c.source,c.url),el('small','receipt',uiText('Снимок · прямая отправка выключена')));
    return card;
  }
  const toggle=button(uiText('Ответ'),'toggle',()=>setReading(card,c,!reading.has(c.id)));
  const answer=el('div','response');answer.tabIndex=0;
  head.append(caption,toggle);
  card.append(meta,head,text,answer);compose(c,card);
  setReading(card,c,reading.has(c.id));
  card.onclick=e=>{
    if(!e.target.closest('button,a,textarea,.compose,.response')&&style==='map'&&!window.getSelection().toString())centerCard(c.id);
  };
  return card;
}
let briefTab='overview';
const briefOffsets=new Map();
function rememberBrief(){
  const region=document.querySelector('.briefScroll');
  if(!region?.clientHeight)return;
  const limit=region.scrollHeight-region.clientHeight;
  const row=[...region.children].findIndex(n=>n.offsetTop+n.offsetHeight>region.scrollTop);
  const offset=row<0?0:region.scrollTop-region.children[row].offsetTop;
  briefOffsets.set(briefTab,{end:limit>0&&region.scrollTop>=limit-2,row,offset});
}
function restoreBrief(region){
  const saved=briefOffsets.get(briefTab);
  if(!saved){region.scrollTop=0;return}
  const child=region.children[saved.row];
  region.scrollTop=saved.end?region.scrollHeight:child?child.offsetTop+saved.offset:0;
}
function appendChats(root,items){
  for(const [i,item] of items.entries()){
    const row=el('section','digestRow');
    const stamp=[item.source,item.earlier?uiText('Ранее'):'',item.at?fmt(item.at,false):''].filter(Boolean);
    row.append(el('small','',stamp.join(' · ')),el('strong','',String(i+1).padStart(2,'0')+'  '+item.title),el('p','',item.body));
    if(item.earlier)row.append(el('small','awaiting',uiText('Новая активность ждёт сверки')));
    root.append(row);
  }
}
function project(){
  const b=data.brief,hub=el('article','hub');
  const head=el('div','hubhead');
  const info=el('span','eyebrow',(b.sourceDateOnly?uiText('Источники · '):uiText('Сводка · '))+date(b.date));
  const expand=button('','expand',()=>openPanel('brief'));expand.append(icon('fit'));expand.title=uiText('Открыть полную сводку');expand.setAttribute('aria-label',expand.title);
  head.append(info,expand);
  const name=button(shortName(data.title),'projectName'+(data.title.length>16?' long':''),()=>openPanel('brief'));
  hub.append(head,style==='map'?name:heading('h1',name),el('div','stage',b.stage));
  const report=projectText(b,data.chats);
  const tabs=el('div','briefTabs'),scroll=el('div','briefScroll');
  scroll.tabIndex=0;scroll.setAttribute('role','region');
  const options=[['overview',uiText('Обзор')],['chats',uiText('Все чаты · ')+report.items.length],['tasks',uiText('Задачи')]];
  function fill(){
    for(const t of tabs.children)t.setAttribute('aria-pressed',String(t.dataset.key===briefTab));
    scroll.setAttribute('aria-label',options.find(([key])=>key===briefTab)[1]+uiText(' · сводка проекта'));
    scroll.replaceChildren();
    if(briefTab==='chats'){
      appendChats(scroll,report.items);
    }else if(briefTab==='tasks'){
      scroll.append(el('h3','',uiText('Открытые задачи')+(b.owner?' · '+b.owner:'')));
      if(b.next)scroll.append(el('p','',b.next));
      if(!b.tasks.length)scroll.append(el('p','',uiText('В сводке нет подтверждённых открытых сроков.')));
      for(const t of b.tasks){
        const row=el('section','digestRow');
        const label=t.state==='late'?uiText('Просрочено · '):t.state==='today'?uiText('Сегодня · '):'';
        row.append(el('small',t.state==='late'?'overdue':'',label+date(t.date)+(t.owner?' · '+t.owner:'')),el('p','',t.label));
        scroll.append(row);
      }
    }else{
      if(b.accepted?.length){
        const r=b.accepted[0];scroll.append(el('h3','',uiText('Решение · ')+date(r.day)),el('p','',r.text));
      }
      for(const {title,body} of report.sections){if(title)scroll.append(el('h3','',title));scroll.append(el('p','',body))}
      scroll.append(button(uiText('Итоги всех чатов →'),'jump',()=>tabs.children[1].click()));
      const metrics=el('div','metrics');
      for(const item of b.metrics){
        const box=el('div','metric');
        box.append(el('small','',item.label),el('strong','',item.value));metrics.append(box);
      }
      scroll.append(metrics);
    }
    scroll.append(button(uiText('Все задачи и источники ↗'),'jump',()=>openPanel('brief')));
    if(scroll.isConnected)restoreBrief(scroll);
  }
  for(const [key,label] of options){
    const tab=button(label,'',()=>{
      rememberBrief();
      briefTab=key;fill();
    });
    tab.dataset.key=key;tabs.append(tab);
  }
  hub.append(tabs,scroll);fill();
  hub.onclick=e=>{
    if(e.target.closest('button,.briefScroll')||window.getSelection().toString())return;
    if(style==='map'&&view.classList.contains('overview'))reset();else openPanel('brief');
  };
  return hub;
}
function transform(){
  world.style.transform='translate('+dx+'px,'+dy+'px) scale('+zoom+')';
  $('scale').value=Math.round(zoom*100)+'%';
  $('number').value=rows.length?(Math.max(0,rows.findIndex(c=>c.id===selected))+1)+' / '+rows.length:'0 / 0';
  for(const t of world.querySelectorAll('.tile'))t.classList.toggle('chosen',camera==='tile'&&t.dataset.id===selected);
  view.classList.toggle('overview',zoom<.55&&camera!=='home');
}
function reset(){
  if(!data||style!=='map')return;
  camera='home';selected=rows[0]?.id;
  const w=view.clientWidth,h=view.clientHeight;
  zoom=Math.min(1.08,(w-28)/cards[0].w,(h-24)/cards[0].h);
  dx=dy=0;
  transform();
}
function centerCard(id,focus=true){
  const i=rows.findIndex(c=>c.id===id);if(i<0)return;
  selected=id;camera='tile';
  const c=cards[i+1];
  zoom=Math.min(1.22,(view.clientWidth-30)/c.w,(view.clientHeight-24)/c.h);
  dx=-c.x*zoom;dy=-c.y*zoom;transform();
  if(focus)world.querySelector('[data-id="'+id+'"] .title')?.focus({preventScroll:true});
}
function fit(){
  if(!cards.length)return;
  camera='fit';
  const x=Math.max(...cards.map(c=>Math.abs(c.x)+c.w/2)),y=Math.max(...cards.map(c=>Math.abs(c.y)+c.h/2));
  zoom=Math.min((view.clientWidth-35)/(x*2),(view.clientHeight-25)/(y*2),1);
  dx=dy=0;transform();
}
function draw(){
  const root=style==='map'?world:list;
  const before=document.activeElement,focusId=before?.closest('.tile')?.dataset.id;
  const cursor=before?.selectionStart,end=before?.selectionEnd;
  const oldScroll=list.scrollTop;
  const offsets=new Map([...document.querySelectorAll('.reading')].map(t=>[t.dataset.id,t.querySelector('.response').scrollTop]));
  world.replaceChildren();list.replaceChildren();
  const nodes=[project(),...rows.map(tile)];
  if(style==='map'){
    cards.slice(1).forEach(c=>{
      const line=el('i','ray');
      line.style.width=Math.hypot(c.x,c.y)+'px';
      line.style.transform='rotate('+Math.atan2(c.y,c.x)+'rad)';
      world.append(line);
    });
    nodes.forEach((n,i)=>{
      const {x,y,w,h}=cards[i];
      Object.assign(n.style,{left:(x-w/2)+'px',top:(y-h/2)+'px',width:w+'px',height:h+'px'});
    });
  }
  if(style!=='map'){
    const section=el('section','chatSection');
    const group=el('div','chatgrid');
    group.append(...nodes.slice(1));
    section.append(el('h2','chatLabel',uiText('Чаты · ')+rows.length),group);
    root.append(nodes[0],section);
  }else root.append(...nodes);
  if(style==='map'){
    if(camera==='home')reset();else if(camera==='fit')fit();else if(camera==='tile')centerCard(selected,false);else transform();
  }else list.scrollTop=oldScroll;
  restoreBrief(root.querySelector('.briefScroll'));
  for(const t of root.querySelectorAll('.reading'))t.querySelector('.response').dataset.scroll=offsets.get(t.dataset.id)||0;
  if(focusId&&before.tagName==='TEXTAREA'){
    const field=root.querySelector('[data-id="'+focusId+'"] textarea');
    if(field){field.focus({preventScroll:true});field.setSelectionRange(cursor,end)}
  }
}
function render(home=false){
  if(!data)return;
  rememberBrief();
  setupNavigation();
  if(!projectId)return showAtlas(home);
  const normalize=s=>s.toLocaleLowerCase('ru').replace(/[’‘]/g,"'").replace(/[‑–—]/g,'-');
  const query=normalize(search.value.trim());
  rows=data.chats.filter(c=>(!$('filter').value||c.source===$('filter').value)&&normalize(c.title+' '+c.summary+' '+(c.excerpt||'')).includes(query));
  cards=clockLayout(rows.length,innerWidth<=660);
  if(home||!rows.some(c=>c.id===selected)){selected=rows[0]?.id;camera=style==='map'&&rows.length>1?'fit':'home';list.scrollTop=0}
  view.hidden=style!=='map';list.hidden=!view.hidden;list.className=style;
  $('nav').hidden=$('zoom').hidden=view.hidden;
  $('bar').hidden=!projectId||view.hidden&&innerWidth<=660;
  $('stamp').textContent=recent();
  for(const k of ['map','grid','tree'])$(k).setAttribute('aria-pressed',String(k===style));
  $('notice').hidden=!!rows.length;
  $('notice').textContent=rows.length?'':uiText('Чатов по этому запросу нет. Измените поиск или источник.');
  draw();
}
function openPanel(type){
  mode=type;
  const b=data?.brief,body=$('body');
  body.replaceChildren();
  $('dialogTitle').textContent=type==='materials'?uiText('Материалы · ')+shortName(data.title):type==='brief'?shortName(data.title):uiText('Свежесть источников');
  function section(title,text){
    body.append(el('h3','',title));if(text)body.append(el('p','',text));
  }
  function group(title,red=false){
    const g=el('details');g.append(el('summary',red?'red':'',title));body.append(g);return g;
  }
  if(!data)section(uiText('Нет связи с локальным сервером'),uiText('Проверьте окно запуска карты.'));
  else if(!projectId){
    section(uiText('Все проекты'),uiText('Даты чатов Codex проверяются локально каждые 15 секунд. Дату подтверждённой сводки показываем отдельно.'));
    for(const p of visibleProjects(projects,'','')){
      const item=el('article');
      const n=p.chats.filter(c=>!c.summary).length;
      item.append(button(shortName(p.title),'jump',()=>openProject(p.id)),el('small','',(p.chats.length?uiText('Последний чат · ')+fmt(p.chats[0].at):uiText('Нет чатов'))+' · '+(p.brief.sourceDateOnly?uiText('Источники'):uiText('Сводка'))+' · '+date(p.brief.date)));
      if(n||p.excluded)item.append(el('small','',n+uiText(' итогов ждут проверки · недоступно ')+p.excluded));
      if(p.errors.length)item.append(el('small','red',p.errors.map(k=>sourceNames()[k]).join(', ')));
      body.append(item);
    }
  }
  else if(type==='materials'&&b){
    for(const s of b.sources.filter(s=>s.url.startsWith('https://')&&!s.url.startsWith('https://chatgpt.com/'))){
      const row=el('article');
      row.append(el('small','',(s.imported?uiText('Из прежней карты · '):'')+date(s.date)),link(s.label,s.url));
      body.append(row);
    }
  }
  else if(type==='brief'&&b){
    section(uiText('Решения из чатов'),uiText('Напишите в чате проекта отдельной строкой «Решили: …» или «Утверждаю: …». Вопросы и предложения не записываются.'));
    for(const r of b.accepted||[]){
      const row=el('article');row.append(el('p','',r.text),button(date(r.day)+' · '+r.origin+' · '+r.title,'jump',()=>{dialog.close();deskUI.open(r.chat)}));body.append(row);
    }
    if(data.event) {
      section(uiText('Новое в источниках'),recent());
      body.append(el('small','',uiText('Версия изменилась. Содержание сводки требует отдельного подтверждения.')));
    }
    section(b.stage||uiText('Проект'),b.goal||b.status);
    body.append(el('small','',(b.sourceDateOnly?uiText('Последний источник от '):uiText('Сводка на '))+date(b.date)+(b.owner?uiText(' · Координатор — ')+b.owner:'')));
    const report=projectText(b,data.chats);
    const all=group(uiText('Итоги всех чатов · ')+report.items.length);
    appendChats(all,report.items);
    const overview=group(uiText('Текстовая сводка проекта'));
    for(const s of report.sections)overview.append(el('h3','',s.title),el('p','',s.body));
    section(uiText('Статус'),b.status);
    if(b.next)section(uiText('Ближайший шаг'),b.next);
    const late=b.tasks.filter(t=>t.state==='late');
    section(uiText('Открытые задачи и сроки'));
    body.append(el('small','',uiText('По сводке от ')+date(b.date)+uiText('. Сроки по Москве. Выполнение после сверки неизвестно.')));
    const task=t=>{
      const row=el('article');
      row.append(el('strong','',date(t.date)+(t.state==='today'?uiText(' · Сегодня'):'')+'  '),document.createTextNode(t.label+(t.owner?' · '+t.owner:'')));
      return row;
    };
    b.tasks.filter(t=>t.state!=='late').forEach(t=>body.append(task(t)));
    if(late.length){
      const g=group(uiText('Просрочено по снимку · ')+late.length,true);
      late.forEach(t=>g.append(task(t)));
    }
    if(!b.tasks.length)body.append(el('p','',uiText('Нет подтверждённых открытых сроков.')));
    if(b.metrics.length)section(uiText('Ключевые показатели'));
    for(const m of b.metrics){
      const row=el('article');row.append(el('small','',m.label),el('strong','',m.value));body.append(row);
    }
    if(b.change&&b.change!==b.status||b.decision)section(uiText('Последние решения и события'),b.change);
    if(b.decision)body.append(el('p','',b.decision));
    if(b.waiting)section(uiText('Риски и открытые вопросы'),b.status.split('. ').at(-1));
    if(b.waiting)body.append(el('p','',uiText('Ожидаются подтверждения. ')+b.waiting));
    for(const note of b.history||[]){
      const past=group(uiText('Архив сводок · ')+note.title);
      const text=el('p','',note.text);text.style.whiteSpace='pre-wrap';past.append(text);
    }
    if(b.archiveChats?.length){
      const archive=group(uiText('Архив карточек чатов · ')+b.archiveChats.length);
      archive.append(el('small','',uiText('Архивный снимок. Для актуальной переписки откройте оригинал.')));
      for(const record of b.archiveChats){
        const row=el('details');
        row.append(el('summary','',record.title));
        for(const [key,label] of [['flowith','Flowith'],['obsidian','Obsidian']]){
          if(!record[key])continue;
          const text=el('p','',record[key]);text.style.whiteSpace='pre-wrap';
          row.append(el('h3','',label),text);
        }
        archive.append(row);
      }
    }
    const g=group(uiText('Источники · ')+b.sources.length);
    for(const s of b.sources){
      const row=el('article');row.append(el('small','',date(s.date)),link(s.label,s.url));g.append(row);
    }
    body.append(button(uiText('Проверить свежесть данных ›'),'jump',()=>openPanel('status')));
  }else if(type==='brief')section(uiText('Сводка ждёт сверки'),uiText('Изменились данные или версия списка задач. Прежние сроки скрыты.'));
  else{
    section(uiText('Автообновление на Mac'),uiText('Каждые 15 секунд сервер проверяет даты сообщений Codex.'));
    if(data.errors.length)section(uiText('Нет доступа'),data.errors.map(k=>sourceNames()[k]).join(', '));
    if(data.event){
      const e=data.event;
      section(uiText('Изменение обнаружено'),sourceNames()[e.source]+' · '+fmt(e.seen)+uiText(' МСК'));
      body.append(el('small','',uiText('Зафиксировано автоматически. Смена версии документа сама по себе не подтверждает новое решение.')));
    }
    const latest=data.chats.find(c=>c.source==='Codex');
    section('Codex',latest?fmt(latest.at)+uiText(' · Последнее сообщение пользователя'):uiText('Нет доступных данных'));
    if(Object.keys(data.drive||{}).length)for(const [key,label] of [['telegram',uiText('Telegram · рабочая группа')],['journal',uiText('Журнал проекта')]]){
      section(label,data.drive[key]?fmt(data.drive[key])+uiText(' · Версия документа'):uiText('Нет данных'));
      const ref=b.sources.find(s=>key==='telegram'?s.label.includes('Telegram'):/Журнал проекта|Project log/i.test(s.label));
      if(ref)body.append(link(uiText('Открыть документ'),ref.url.split('#')[0]));
    }
    section(b.sourceDateOnly?uiText('Последний источник'):uiText('Сводка проекта'),date(b.date)+(b.change?' · '+b.change:''));
    const cloud=data.chats.find(c=>c.source==='ChatGPT');
    const ready=data.chats.filter(c=>c.cloud?.available).length;
    if(cloud?.snapshotOnly)section('ChatGPT',uiText('Доступны ссылки на оригиналы. Дата обновления списка не подтверждает актуальность итогов.'));
    else if(cloud)section(uiText('ChatGPT · каждые 15 минут'),uiText('Доступно веток — ')+ready+uiText('. Последняя проверка — ')+(cloud?.cloud.checked?fmt(cloud.cloud.checked)+uiText(' МСК'):uiText('ожидается'))+uiText('. Передача через Codex работает при включённом Mac. Сводки обновляются отдельно.'));
    section(uiText('Полнота'),uiText('Вне доступа из разрешённого списка — ')+data.excluded+uiText('. Ожидают сверки итогов — ')+data.chats.filter(c=>!c.summary).length+'.');
    body.append(el('small','',uiText('Версия ')+data.version.slice(0,12)+(b?uiText(' · Сводка ')+b.version.slice(0,12):'')));
  }
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
async function update(){
  if(busy)return;
  busy=true;
  try{
    const r=await mapRequest('/api',{headers:{'X-Map':'1',...(tag?{'If-None-Match':tag}:{})},signal:AbortSignal.timeout(6000)});
    if(r.status!==304){
      if(!r.ok)throw Error();
      const v=await r.json();
      if(movingProject)return;
      const previous=data,oldGroups=projects;
      lastSnapshot=v;
      attachProjects(localizedSnapshot(v));
      deskUI.changed();
      for(const p of projects){
        const oldGroup=oldGroups.find(x=>x.id===p.id);
        for(const c of p.chats){
          const old=oldGroup?.chats.find(x=>x.id===c.id)?.cloud;
          if(old?.state==='waiting'&&c.cloud?.state==='idle'&&!c.cloud.checked)
            delivery.set(c.id,uiText('Сервер перезапущен · проверьте отправку'));
        }
      }
      if(!projectId||!previous||data.brief.version!==previous.brief.version||data.day!==previous.day||JSON.stringify(data.chats)!==JSON.stringify(previous.chats))render();
      else $('stamp').textContent=recent();
      tag=r.headers.get('ETag');
      $('fresh').title=uiText('Свежесть источников · ')+data.version.slice(0,12);
      if(dialog.open&&mode!=='send')openPanel(mode);
    }else deskUI.changed();
    for(const card of document.querySelectorAll('.reading')){
      const c=rows.find(x=>x.id===card.dataset.id);
      if(c&&!c.cloud)readAnswer(card,c);
    }
    updateBadge();
  }catch{
    lastSnapshot=null;tag='';data=null;projects=[];rows=[];dialog.close();$('atlas').replaceChildren();$('projectBar').hidden=true;
    world.replaceChildren();list.replaceChildren();$('stamp').textContent='';
    $('fresh').textContent=uiText('Ошибка');$('notice').hidden=false;
    $('notice').textContent=uiText('Нет связи с картой. Повторная попытка через 5 секунд.');
  }finally{busy=false}
}
$('home').onclick=goHome;
$('fresh').onclick=$('stamp').onclick=()=>openPanel('status');
$('close').onclick=()=>dialog.close();
dialog.onclick=e=>{const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()};
for(const k of ['map','grid','tree'])$(k).onclick=()=>{style=k;render(true)};
$('filter').onchange=search.oninput=()=>render(true);
function magnify(f,x=0,y=0){
  camera='manual';
  const next=Math.max(.045,Math.min(2,zoom*f));dx=x+(dx-x)*next/zoom;dy=y+(dy-y)*next/zoom;zoom=next;transform();
}
$('plus').onclick=()=>magnify(1.2);$('minus').onclick=()=>magnify(1/1.2);$('reset').onclick=reset;$('fit').onclick=fit;
function step(dir){
  if(!rows.length)return;
  const k=rows.findIndex(c=>c.id===selected);
  centerCard(rows[(k+dir+rows.length)%rows.length].id);
}
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
view.onwheel=e=>{
  if(e.target.closest('textarea,.response,.briefScroll')&&!e.ctrlKey&&!e.metaKey)return;
  e.preventDefault();const r=view.getBoundingClientRect();
  if(e.ctrlKey||e.metaKey||e.deltaMode||Math.abs(e.deltaY)>=80&&e.deltaX===0&&Number.isInteger(e.deltaY)){
    magnify(Math.exp(-e.deltaY*(e.ctrlKey?.009:.002)),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
  }else{camera='manual';dx-=e.deltaX;dy-=e.deltaY;transform()}
};
view.onpointerdown=e=>{
  if(e.target.closest('button,a,textarea,input,.response,.briefScroll')||e.button!==0)return;
  drag={x:e.clientX,y:e.clientY,dx,dy,moved:false};
};
view.onpointermove=e=>{
  if(!drag||!e.buttons)return;
  if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
  view.setPointerCapture(e.pointerId);drag.moved=true;camera='manual';
  dx=e.clientX-drag.x+drag.dx;dy=e.clientY-drag.y+drag.dy;transform();
};
view.onlostpointercapture=view.onpointerup=view.onpointercancel=()=>drag=null;
new ResizeObserver(()=>{
  if(!data||style!=='map'||!view.clientWidth)return;
  if((cards[0]?.w===344)!==(innerWidth<=660)){render(true);return}
  if(camera==='home')reset();else if(camera==='fit')fit();else if(camera==='tile')centerCard(selected,false);
}).observe(view);
window.addEventListener('resize',()=>{$('bar').hidden=!projectId||view.hidden&&innerWidth<=660});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)update()});
window.addEventListener('map-ready',()=>{update();setInterval(()=>{if(!document.hidden||projects.length)update()},5000)},{once:true});
