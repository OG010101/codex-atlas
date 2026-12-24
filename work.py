"""Project-scoped reads and explicitly selected attachments."""
import sqlite3,base64,json,re,unicodedata
from uuid import UUID,uuid4
from direct import STATE,digest,ro

from replies import clean

REG=STATE/'created.json'
H='thread_history_1.sqlite'

def project_root(group):
    from triad import root
    return root(group)

def registry():
    if REG.is_symlink():raise ValueError()
    return json.loads(REG.read_text()) if REG.exists() else {}

def record(key,group,title,pid,request):
    if str(UUID(key))!=key or project_root(group)[0]!=pid:raise ValueError()
    entries=registry()
    entries[key]=dict(group=group,title=title,pid=pid,request=request)
    temp=REG.with_name(str(uuid4())+'.tmp')
    temp.write_text(json.dumps(entries,ensure_ascii=False))
    temp.replace(REG)

def created():
    items={}
    entries=registry()
    if not entries:return items
    with ro('state_5.sqlite') as db,ro(H) as h:
        for key,r in entries.items():
            try:
                if str(UUID(key))!=key or r['pid']!=project_root(r['group'])[0]:continue
            except (KeyError,ValueError):continue
            row=db.execute("""SELECT created_at FROM threads WHERE id=? AND project_id=? AND archived=0
                AND agent_path IS NULL AND source IN ('cli','vscode','appServer','app_server') AND thread_source='user'""",(key,r['pid'])).fetchone()
            if not row:continue
            msg=h.execute("""SELECT created_at_ms FROM thread_items WHERE thread_id=? AND item_type='userMessage'
                       ORDER BY rollout_ordinal DESC LIMIT 1""",(key,)).fetchone()
            ms=msg[0] if msg else row[0]*1000
            items[key]=dict(group=r['group'],id=key,title=r['title'],source='Codex',at=ms/1000,
                url='codex://threads/'+key,version=digest([key,ms]),summary='',added=True)
    return items

def allowed(k):
    from triad import lookup
    return created().get(k) or lookup(k)

def turns(keys):
    result={}
    with ro(H) as h:
        for k in keys:
            row=h.execute("""SELECT turn_id,status,started_at,completed_at,final_agent_item_id FROM thread_turns
                WHERE thread_id=? AND first_user_item_id IS NOT NULL ORDER BY rollout_ordinal DESC LIMIT 1""",(k,)).fetchone()
            if row:
                turn,status,start,end,final=row
                state={'completed':'done','interrupted':'stopped','failed':'error','inProgress':'running','in_progress':'running'}.get(status,'unknown')
                result[k]=dict(id=turn,state=state,start=start,end=end,final=final)
    return result

def history(key,before=None,limit=20):
    if not allowed(key) or (before is not None and type(before)!=int):raise ValueError()
    with ro(H) as h:
        rows=read_rows(h,key,before,limit+1)
    if len(rows)<=limit:rows.extend(prior_rows(key,before,limit+1-len(rows)))
    items=[]
    for n,stamp,kind,raw in reversed(rows[:limit]):
        item=json.loads(raw)
        user=kind=='userMessage'
        parts=item.get('content',[]) if user else []
        text='\n'.join(c.get('text','') for c in parts if c.get('type')=='text') if user else item.get('text','')
        items.append(dict(n=n,origin='DAVE' if n<0 else 'Codex',at=(stamp or 0)/1000,role='user' if user else 'assistant',
                          text=clean(text),images=sum(c.get('type') in ('localImage','image') for c in parts)))
    return dict(items=items,more=len(rows)>limit,before=items[0]['n'] if items else None)

def excerpt(text):
    s=' '.join(re.sub(r'\[([^\]]+)\]\([^)]*\)|[*#`]',r'\1',clean(text)).split())
    return s if len(s)<=190 else s[:189].rsplit(' ',1)[0]+'…'

def snippet(k,t):
    with ro(H) as h:
        row=h.execute("""SELECT json_extract(item_json,'$.text') FROM thread_items
            WHERE thread_id=? AND turn_id=? AND item_id=? AND item_type='agentMessage'
            AND coalesce(json_extract(item_json,'$.phase'),'final_answer')='final_answer'""",(k,t['id'],t['final'])).fetchone()
    return excerpt(row[0] or '') if row else ''

IMAGES={'png':b'\x89PNG\r\n\x1a\n','jpg':b'\xff\xd8\xff','jpeg':b'\xff\xd8\xff','webp':b'RIFF'}
def prepare(files):
    if not isinstance(files,list) or len(files)>5:raise ValueError()
    converted=[]
    total=0
    for f in files:
        name=f['name']
        if not isinstance(name,str) or not re.fullmatch(r'[\w ()+,\-.]{1,130}',name) or name.startswith('.') or '.' not in name:raise ValueError()
        ext=name.rsplit('.',1)[1].lower()
        if any(s.casefold()==name.casefold() for s,_ in converted):raise ValueError()
        data=base64.b64decode(f['data'],validate=True)
        total+=len(data)
        if not data or total>20*1024**2:raise ValueError()
        magic={**IMAGES,'pdf':b'%PDF-','docx':b'PK\x03\x04','xlsx':b'PK\x03\x04','pptx':b'PK\x03\x04'}
        if ext in magic:
            if not data.startswith(magic[ext]) or (ext=='webp' and data[8:12]!=b'WEBP'):raise ValueError()
        elif ext in ('txt','md','csv','json'):
            if b'\x00' in data:raise ValueError()
            data.decode('utf8')
        else:raise ValueError()
        converted.append((name,data))
    return converted

def save_files(files,root):
    if not files:return []
    if root.is_symlink():raise ValueError()
    root.mkdir(exist_ok=True,mode=0o700)
    folder=root/str(uuid4())
    folder.mkdir(mode=0o700)
    for name,b in files:
        with (folder/name).open('xb') as f:f.write(b)
    return [folder/name for name,b in files]


def read_rows(h,key,before,count):
    return h.execute("""SELECT a.rollout_ordinal,a.created_at_ms,a.item_type,a.item_json
            FROM thread_items a JOIN thread_turns t ON t.thread_id=a.thread_id AND t.turn_id=a.turn_id
            WHERE a.thread_id=? AND a.rollout_ordinal<? AND t.first_user_item_id IS NOT NULL AND
            (a.item_type='userMessage' OR (a.item_type='agentMessage' AND t.status='completed'
            AND a.item_id=t.final_agent_item_id AND coalesce(json_extract(a.item_json,'$.phase'),'final_answer')='final_answer'))
            ORDER BY a.rollout_ordinal DESC LIMIT ?""",(key,before if before is not None else 2**63-1,count)).fetchall()

def prior_rows(key,before,count):
    from triad import DAVE,original,readonly
    from contextlib import closing
    try:
        orig=original(key)
        if not orig:return []
        offset=10**12
        bound=before+offset if before is not None and before<0 else offset
        with closing(readonly(DAVE/'codex-runtime-home/thread_history_1.sqlite')) as h:
            return [(n-offset,stamp,kind,raw) for n,stamp,kind,raw in read_rows(h,orig,bound,count)]
    except (OSError,sqlite3.Error,KeyError):return []
