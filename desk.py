"""Local Codex app-server. Exposes only named user actions, never a generic proxy."""
import json,threading,queue,secrets,time
from uuid import UUID
from direct import CODEX,STATE,digest
from work import registry,allowed,created,turns,project_root,record,prepare,save_files,IMAGES,snippet

class Connection:
    def __init__(self):
        self.ws=None
        self.scoped=set()
        self.pending={}
        self.waiting={}
        self.live={}
        self.usage={}
        self.wait={}
        self.lock=threading.RLock()

    def write(self,value):
        try:self.ws.send(json.dumps(value,ensure_ascii=False))
        except Exception as e:raise OSError() from e

    def connect(self):
        if self.ws:return
        try:
            from websockets.sync.client import unix_connect
            ws=unix_connect(str(CODEX/'app-server-control/app-server-control.sock'),open_timeout=4,close_timeout=1,proxy=None,max_size=16*1024**2)
        except Exception as e:raise OSError() from e
        self.ws=ws
        threading.Thread(target=self.read,args=(ws,),daemon=True).start()
        try:
            self.call('initialize',dict(clientInfo=dict(name='local_project_map',title='Codex Atlas',version='2.0'),
                capabilities=dict(experimentalApi=True)))
            self.write(dict(method='initialized'))
        except Exception:
            ws.close()
            raise

    def call(self,method,params):
        self.connect()
        i=secrets.token_hex(12)
        q=self.wait[i]=queue.Queue()
        try:
            self.write(dict(id=i,method=method,params=params))
            result=q.get(timeout=14)
            if not result or 'error' in result:
                raise OSError(method+': '+str((result or {}).get('error',{}).get('code')))
            return result['result'] or {}
        except queue.Empty:raise OSError(method)
        finally:self.wait.pop(i,None)

    def read(self,ws):
        try:
            for raw in ws:
                value=json.loads(raw)
                if 'method' in value:self.event(value)
                elif (q:=self.wait.get(value.get('id'))):q.put(value)
        except Exception:pass
        finally:
            with self.lock:
                if self.ws is ws:
                    self.ws=None
                    self.live.clear()
                    self.pending.clear()
                    self.waiting.clear()
                    self.scoped.clear()
                    for q in list(self.wait.values()):q.put(None)

    def event(self,v):
        p=v.get('params') or {}
        k=p.get('threadId')
        if k not in self.scoped:return
        method=v['method']
        with self.lock:
            if method in ('turn/started','turn/completed'):
                t=p['turn']
                state={'completed':'done','failed':'error','interrupted':'stopped'}.get(t['status'],'running')
                self.live[k]=dict(id=t['id'],state=state,received=time.time())
                self.pending.pop(k,None)
                self.waiting.pop(k,None)
            elif method=='thread/status/changed':
                flags=p['status'].get('activeFlags') or []
                if k in self.live and self.live[k]['state'] in ('running','decision'):
                    self.live[k]['state']='decision' if any(f.startswith('waitingOn') for f in flags) else 'running'
            elif method=='thread/tokenUsage/updated':
                self.usage[k]=dict(turn=p.get('turnId'),total=p['tokenUsage'].get('total'))
            elif method=='serverRequest/resolved':
                self.resolved(k,p.get('requestId'))
            elif 'id' in v and p.get('turnId'):
                entry=dict(turn=p['turnId'])

                self.waiting.setdefault(k,{}).setdefault(v['id'],entry)
                self.pending[k]=next(iter(self.waiting[k].values()))

    def resolved(self,k,rid):
        queue=self.waiting.get(k,{})
        queue.pop(rid,None)
        if queue:self.pending[k]=next(iter(queue.values()))
        else:self.pending.pop(k,None)

class Desk:
    def __init__(self):
        self.rpc=Connection()
        self.seen={}
        self.cache={}
        self.actions=threading.Lock()

    def state(self,k,t):
        with self.rpc.lock:
            t=dict(t or dict(state='idle',id=''))
            live=self.rpc.live.get(k)
            if live and (live['id']==t['id'] or live['received']>=(t.get('start') or 0) and time.time()-live['received']<30):
                if live['id']!=t['id'] or t['state'] in ('running','unknown','decision'):
                    t=dict(id=live['id'],state=live['state'])
            a=self.rpc.pending.get(k)
            if a and a['turn']==t['id'] and t['state']=='running':t['state']='decision'
            return t

    def enrich(self,groups):
        for c in created().values():
            p=next(g for g in groups if g['id']==c['group'])
            if not any(x['id']==c['id'] for x in p['chats']):p['chats'].append(c)
        rows=[c for p in groups for c in p['chats'] if c['source']=='Codex' and not c.get('snapshotOnly')]
        latest=turns([c['id'] for c in rows])
        for c in rows:
            k=c['id']
            t=c['live']=self.state(k,latest.get(k))
            if t.get('final') and t['state']=='done' and (c.get('previous') or c.get('added')):
                if self.cache.get(k,('',))[0]!=t['final']:
                    self.cache[k]=(t['final'],snippet(k,t))
                c['excerpt']=self.cache[k][1]
        for p in groups:p['chats'].sort(key=lambda c:(-c['at'],c['id']))

    def action(self,v):
        if v.get('confirmed') is not True:raise ValueError()
        req=v['request']
        if str(UUID(req))!=req:raise ValueError()
        sig=digest(v)
        with self.actions:
            if req in self.seen:
                prev,r=self.seen[req]
                if prev!=sig or not r:raise ValueError()
                return r
            self.seen[req]=(sig,None)
            if len(self.seen)>500:self.seen.pop(next(iter(self.seen)))
            result=self.perform(v,req)
            self.seen[req]=(sig,result)
            return result

    def perform(self,v,req):
        action=v['action']
        if action=='newProject':
            from triad import create
            return create(v,self.rpc)
        if action not in ('start','send','stop'):raise ValueError()
        if action!='start':
            k=v['id']
            c=allowed(k)
            if not c:raise ValueError()
            t=self.state(k,turns([k]).get(k))
            active=t['state'] in ('running','decision')
            if action=='stop':
                if not active or v['turn']!=t['id']:raise ValueError()
                self.rpc.call('turn/interrupt',dict(threadId=k,turnId=t['id']))
                return dict(id=k)
            if active or c['version']!=v['version']:raise ValueError()
        text=v['text']
        if not isinstance(text,str) or not text.strip() or len(text)>32000 or '\0' in text:raise ValueError()
        files=prepare(v['files'])
        if action=='start':
            if any(r.get('request')==req for r in registry().values()):raise ValueError()
            group,title=v['group'],v['title'].strip()
            if not title or len(title)>100 or not title.isprintable():raise ValueError()
            pid,path=project_root(group)
            r=self.rpc.call('thread/start',dict(projectId=pid,cwd=path,threadSource='user'))
            if r['thread'].get('projectId')!=pid:raise ValueError()
            k=r['thread']['id']
            record(k,group,title,pid,req)
            self.rpc.call('thread/name/set',dict(threadId=k,name=title))
        else:
            self.rpc.scoped.add(k)
            r=self.rpc.call('thread/resume',dict(threadId=k,excludeTurns=True))
            if r['thread']['id']!=k or r['thread']['status']['type']=='active':raise ValueError()
        self.rpc.scoped.add(k)
        paths=save_files(files,STATE/'attachments')
        pictures=[p for p in paths if p.suffix.lower()[1:] in IMAGES]
        docs=[str(p) for p in paths if p not in pictures]
        if docs:text+='\n\nПрикреплённые файлы на Mac:\n'+'\n'.join(docs)
        inputs=[dict(type='text',text=text)]+[dict(type='localImage',path=str(p)) for p in pictures]
        r=self.rpc.call('turn/start',dict(threadId=k,input=inputs,clientUserMessageId=req))
        return dict(id=k,turn=r['turn']['id'])
