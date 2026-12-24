"""Read-only discovery in the selected sidebar projects. No remote calls."""
from datetime import datetime
import json, re, time, unicodedata
from uuid import UUID
from direct import STATE as HOME,MSK,digest,ro
from replies import clean

def load(name):
    path=HOME/name
    if path.is_symlink():raise ValueError(name)
    if not path.exists():
        return [] if name=='cloud-index.json' else {}
    return json.loads(path.read_text())

def inventory():
    scope=dict(roots={},titles={},base=[],archive={},pinned={},cloud={},relations=[],
               documents={},external=[],notes={},records={},relay=[])
    scope.update(load('portfolio.json'))
    return scope

def drive_id(url):
    if not url.startswith(('https://docs.google.com/','https://drive.google.com/')):return None
    match=re.search(r'(?:/d/|folders/|[?&]id=)([\w-]{15,})',url)
    return match[1] if match else None

def norm(s):return unicodedata.normalize('NFC',s or '')

def discover(scope,db,h):
    roots={};paths={}
    for pid,name,path in db.execute('SELECT id,name,path FROM projects JOIN project_roots ON project_id=id'):
        if pid not in scope['roots']:continue
        group,label,approved=scope['roots'][pid]
        if name==label and norm(path) in map(norm,approved):
            roots[pid]=group
            paths[norm(path)]=group
    found={}
    rows=db.execute("""SELECT id,project_id,cwd,name,created_at,thread_source
        FROM threads WHERE archived=0 AND agent_path IS NULL
        AND source IN ('vscode','cli','appServer','app_server') ORDER BY id""")
    for k,pid,path,title,start,kind in rows:
        if k in scope['base'] or k in scope.get('archive',{}):continue
        pin=scope['pinned'].get(k)
        group=roots.get(pid) if pid else paths.get(norm(path))
        if pin:
            if norm(pin[1])!=norm(path) or pin[2]!=kind or (pid and group!=pin[0]):continue
            group=pin[0]
        elif not group or kind not in ('user','chatgpt_handoff','cloud_threads.create','voice_chat','realtime_voice'):continue
        if not re.fullmatch('[0-9a-f-]{36}',k):continue
        try:
            if str(UUID(k))!=k:continue
        except ValueError:continue
        hit=h.execute("""SELECT created_at_ms FROM thread_items WHERE thread_id=? AND item_type='userMessage'
                         ORDER BY rollout_ordinal DESC LIMIT 1""",(k,)).fetchone()
        ms=hit[0] if hit and hit[0] else start*1000
        if not 0<ms<=(time.time()+30)*1000:continue
        found[k]=dict(group=group,id=k,title=clean(title or '') or 'Новый чат · '+k[:8],source='Codex',
                      at=ms/1000,url='codex://threads/'+k,version=digest([k,ms]),summary='',added=True)
        if kind=='automation':
            found[k].update(snapshotOnly=True,summary='Служебный чат · открыть в Codex')
    return found

def local(scope=None):
    with ro('state_5.sqlite') as db,ro('thread_history_1.sqlite') as h:
        return discover(scope or inventory(),db,h)

def live(key):
    c=local().get(key)
    return c if c and not c.get('snapshotOnly') else None

def validate_cloud(rows,scope):
    seen=set()
    for k,title,at,pid in rows:
        if (str(UUID(k))!=k or k in seen or pid not in scope['cloud'] or not isinstance(title,str)
            or not 0<at<=time.time()+300 or len(title)>1000):raise ValueError('Список ChatGPT')
        seen.add(k)
    return rows

def expand(data):
    scope=inventory()
    groups={p['id']:p for p in [data,*data['projects']]}
    for group,label in scope['titles'].items():
        p=dict(id=group,title=label,parent=None,also=[],chats=[],drive={},errors=[],excluded=0,
               day=data['day'],event=None,readOnlyProject=True,
               brief=dict(status='Обсуждения проекта. Управленческая сводка пока не подтверждена.',
                          note='',sourceDateOnly=True,metrics=[],tasks=[],sources=[],stage='',
                          decision='',next='',date=data['day']))
        data['projects'].append(p)
        groups[group]=p
    known={c['id']:c for p in groups.values() for c in p['chats']}
    def append(group,c):
        if c['id'] not in known:
            groups[group]['chats'].append(c)
            known[c['id']]=c
    for c in local(scope).values():append(c.pop('group'),c)
    for k,(group,title,at) in scope['archive'].items():
        append(group,dict(id=k,source='Codex',title='Архив · '+title,at=at,url='codex://threads/'+k,
                          archived=True,snapshotOnly=True,summary='Архивная ссылка. Чат не восстановлен в рабочем списке.'))
    for k,title,at,pid in validate_cloud(load('cloud-index.json'),scope):
        group=scope['cloud'][pid]
        if k in known and known[k]['source']=='ChatGPT':
            # A metadata change does not establish a new question or invalidate a verified summary.
            known[k]['cloudUpdatedAt']=at
        append(group,dict(id=k,title=clean(title) or 'Чат ChatGPT',source='ChatGPT',at=at,
                          url='https://chatgpt.com/c/'+k,summary='Открыть историю в ChatGPT',snapshotOnly=True))
    for source,target in scope['relations']:
        if source in known and target in known:
            known[target]['related']=known[source]['url']
    for items in [*scope['documents'].values(),scope['external']]:
        for group,label,url,stamp in items:
            sources=groups[group]['brief']['sources']
            if not any(q['url']==url for q in sources):
                sources.append(dict(label=label,url=url,date=stamp,imported=True))
    for group,p in groups.items():
        p['chats'].sort(key=lambda c:(-c['at'],c['id']))
        b=p['brief']
        if p.get('readOnlyProject') and p['chats']:
            b['date']=datetime.fromtimestamp(p['chats'][0]['at'],MSK).date().isoformat()
        b['history']=scope['notes'].get(group,[])
        b['archiveChats']=[dict(title=c['title'],**scope['records'][c['id']])
                           for c in p['chats'] if c['id'] in scope['records']]
        ids={drive_id(q['url']) for q in b['sources']}
        for note in b['history']+b['archiveChats']:
            for text in note.values():
                for line in text.splitlines():
                    for url in re.findall(r'https://(?:docs|drive)\.google\.com/[^\s"<>\)\]]+',line):
                        url=url.replace(chr(92)+'&','&')
                        doc=drive_id(url)
                        if not doc or doc in ids:continue
                        label=re.search(r'\[([^\]]+)\]\(',line)
                        b['sources'].append(dict(label=label[1] if label else note['title'],
                            url=url,date=data['day'],imported=True))
                        ids.add(doc)
        if group==scope.get('overview'):
            b['metrics']=[dict(label='Направления',value=str(len(groups))),dict(label='Чаты с архивом',value=str(len(known)))]
        b['version']=digest(b)
    return data
