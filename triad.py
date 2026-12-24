"""Live local projection. Only explicit first-person decisions from user messages."""
import sqlite3,json,re,time,unicodedata
from contextlib import closing
from datetime import datetime
from pathlib import Path
from uuid import UUID
from direct import DRIVE,MSK,digest,ro
from replies import clean
from portfolio import inventory,expand,discover,norm
HOME=Path.home()
ROUTING=HOME/'Library/Application Support/CodexDaveFolders/routing.json'
DAVE=HOME/'DAVE/.hal'
START=0
def key(name):
    return norm(name.strip()).casefold()
def valid(name):
    return (isinstance(name,str) and name.strip() and name.isprintable() and not name.strip().startswith('.')
        and not any(c in name for c in '/\\:') and len(name.encode())<=220 and len(name)<=90)
def new_project(name,rpc,base,existing):
    if not valid(name) or key(name) in {key(n) for n in existing}:raise ValueError('duplicate')
    name=norm(name.strip())
    path=base/name
    if not base.is_dir() or path.is_symlink() or path.exists():raise ValueError('occupied')
    path.mkdir(mode=0o700)
    try:
        r=rpc.call('project/create',dict(name=name,roots=[dict(path=str(path))],
            metadata={'local.projectMap':'1'},idempotencyKey='map-'+digest([name,str(path)])))
        return str(UUID(r['project']['id']))
    except Exception:
        # Leave the folder intact on ambiguous RPC timeout.
        raise
def create(v,rpc):
    with ro('state_5.sqlite') as db:
        names=[n for n, in db.execute('select name from projects')]
    names.extend(inventory()['titles'].values())
    if (DAVE/'conversations.db').exists():
        with closing(readonly(DAVE/'conversations.db')) as d:
            names.extend(n for n, in d.execute('select name from chat_folders where hidden_at is null'))
    return dict(group='sync-'+new_project(v['title'],rpc,DRIVE.parent,names))
def decision(text):
    if not isinstance(text,str) or '\n' in text.strip() or '?' in text or len(text)>550:return ''
    m=re.fullmatch(r'(?:(?:decided|approved)\s*:|решение\s*[:—–-]|(?:мы\s+)?решили(?:\s*[:—–-]|\s+)|(?:я\s+)?(?:утверждаю|подтверждаю решение|принято решение|решил|решила|фиксируем решение)(?:\s*[:—–-]|\s+))\s*(.+)',text.strip(),re.I)
    if not m:return ''
    body=m[1].strip()
    if re.search(r'(?i)(?:\b(?:maybe|possibly|proposed|pending|password|token|secret|tentative|undecided|not approved|not decided)\b|^if\b|может быть|возможно|не принят|пока не реш|предлагаю|как насчёт|под вопросом|например|пароль|токен|api[_ -]?key|секрет|^ли\b|^что ли|^если\b|^бы\b|^вариант[ыа]?\s*[:])',body):return ''
    return body if clean(body)==body and body.isprintable() else ''
def records(h,tid):
    for ms,raw in h.execute("""select created_at_ms,item_json from thread_items where thread_id=?
       and item_type='userMessage' and created_at_ms>=? and length(item_json)<64000""",(tid,START)):
        try:
            chunks=json.loads(raw)['content']
            text='\n'.join(x['text'] for x in chunks if x.get('type')=='text')
            item=decision(text)
            if item:yield ms,item
        except (KeyError,ValueError,TypeError,AttributeError):continue
def readonly(p):return sqlite3.connect(p.as_uri()+'?mode=ro'+('' if Path(str(p)+'-wal').exists() else '&immutable=1'),uri=True,timeout=2)
def routing():
    try:return json.loads(ROUTING.read_text())['continuations']
    except (OSError,ValueError,KeyError):return {}
def dynamic(db):
    scope=inventory()
    for pid,name,path in db.execute('select id,name,path from projects join project_roots on id=project_id'):
        if pid in scope['roots'] and not scope['roots'][pid][0].startswith('sync-'):continue
        if not name or not path or not Path(path).is_absolute() or path=='/':continue
        try:g='sync-'+str(UUID(pid))
        except ValueError:continue
        scope['roots'].setdefault(pid,[g,name,[]])[2].append(path)
        scope['titles'][g]=clean(name)
    return scope
def root(group):
    with ro('state_5.sqlite') as db:
        scope=dynamic(db)
        opts=[]
        for pid,(g,name,paths) in scope['roots'].items():
            if g!=group:continue
            for path in paths:
                p=Path(path)
                if not p.is_dir() or p.is_symlink() or p.resolve()==HOME:continue
                if db.execute('select 1 from projects join project_roots on id=project_id where id=? and name=? and path=?',(pid,name,path)).fetchone():
                    opts.append((pid,path))
        if len(opts)==1:return opts[0]
        if len({norm(path) for _,path in opts})==1:
            return max(opts,key=lambda a:db.execute('select created_at_ms from projects where id=?',(a[0],)).fetchone()[0])
    raise ValueError('Неоднозначная папка')
def live_rows(db,h,scope,cont):
    rows=discover(scope,db,h)
    linked={e['id'] for e in cont.values() if e.get('id') and e.get('hashes') and not e.get('pending')}
    names={key(n):g for g,n,_ in scope['roots'].values()}
    catch=names.get('dave','unsorted')
    for k,pid,title,at,kind,cwd in db.execute("""select id,project_id,name,created_at,thread_source,cwd from threads
      where archived=0 and agent_path is null and source in ('vscode','cli','appServer','app_server')"""):
        if k in rows or k in scope['base'] or k in scope['archive']:continue
        if k not in linked and not (kind=='user' and at*1000>=START and pid is None):continue
        try:
            if str(UUID(k))!=k:continue
        except ValueError:continue
        group=scope['roots'].get(pid,[catch if k in linked else 'unsorted'])[0]
        if pid and pid not in scope['roots']:continue
        stamp=h.execute("select max(created_at_ms) from thread_items where thread_id=? and item_type='userMessage'",(k,)).fetchone()[0] or at*1000
        rows[k]=dict(group=group,id=k,title=clean(title or '') or 'Новый чат',at=stamp/1000,source='Codex',added=True,
            summary='',url='codex://threads/'+k,version=digest([k,stamp,next((len(e.get("hashes",[])) for e in cont.values() if e.get("id")==k),0)]))
    return rows
def lookup(k):
    with ro('state_5.sqlite') as db,ro('thread_history_1.sqlite') as h:
        row=live_rows(db,h,dynamic(db),routing()).get(k)
        if row and not row.get('snapshotOnly'):return row
def render(data):
    groups={p['id']:p for p in [data,*data['projects']]}
    cont=routing()
    with ro('state_5.sqlite') as db,ro('thread_history_1.sqlite') as h:
        scope=dynamic(db)
        rows=live_rows(db,h,scope,cont)
        if any(c['group']=='unsorted' for c in rows.values()):scope['titles']['unsorted']='Без проекта'
        for g,label in scope['titles'].items():
            if g not in groups:
                p=dict(id=g,title=label,parent=None,also=[],chats=[],drive={},errors=[],excluded=0,day=data['day'],event=None,
                    brief=dict(status='Нет подтверждённых решений',note='',sourceDateOnly=True,metrics=[],tasks=[],sources=[],
                    history=[],archiveChats=[],stage='',decision='',next='',date=data['day']))
                data['projects'].append(p)
                groups[g]=p
            try:root(g);groups[g]['readOnlyProject']=False
            except ValueError:groups[g]['readOnlyProject']=True
        known={c['id'] for p in groups.values() for c in p['chats']}
        for c in rows.values():
            if c['id'] not in known:groups[c.pop('group')]['chats'].append(c)
        originals={e['id']:e['source'] for e in cont.values() if e.get('id') and e.get('source') and e.get('hashes')}
        src=DAVE/'codex-runtime-home/thread_history_1.sqlite'
        try:native=readonly(src) if src.exists() else None
        except sqlite3.Error:
            native=None
            data['errors'].append('DAVE')
        try:
            for g,p in groups.items():
                p['chats'].sort(key=lambda x:(-x['at'],x['id']))
                found={}
                for c in p['chats']:
                    if c['source']!='Codex' or c.get('snapshotOnly') or c.get('archived'):continue
                    k=c['id']
                    sources=[(h,k,'Codex')]
                    if k in originals and native:
                        try:
                            origin=original(k)
                            if origin:sources.append((native,origin,'DAVE'))
                        except (OSError,sqlite3.Error):p['errors'].append('DAVE')
                    for conn,tid,label in sources:
                        try:entries=list(records(conn,tid))
                        except sqlite3.Error:
                            p['errors'].append(label)
                            continue
                        for ms,body in entries:
                            if ms>found.get(key(body),{}).get('at',0):
                                found[key(body)]=dict(at=ms,text=body,chat=k,origin=label,title=c['title'],day=datetime.fromtimestamp(ms/1000,MSK).date().isoformat())
                b=p['brief']
                if found:
                    b['accepted']=sorted(found.values(),key=lambda x:x['at'],reverse=True)
                b['version']=digest(b)
        finally:
            if native:native.close()
    return data


def original(tid):
    for cid,e in routing().items():
        if e.get('id')!=tid or not e.get('hashes') or e.get('pending'):continue
        with closing(readonly(DAVE/'conversations.db')) as d:
            hit=d.execute("""select codex_session_id from sessions where chat_id=? and codex_origin='dave'
                and archived_at is null and codex_session_id=?""",(cid,e['source'])).fetchone()
        if hit:return hit[0]
    return None
