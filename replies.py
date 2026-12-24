"""Last assistant reply only. Never read or return tool outputs."""
import json
import re
import threading
import time
from direct import ro,load_base,digest


def clean(text):
    text=re.sub(r'<oai-mem-citation>.*?(?:</oai-mem-citation>|$)','',text,flags=re.S)
    text=re.sub(r'(?i)(?:sk-(?:proj-)?[a-z0-9_-]{25,}|gh[pousr]_[a-z0-9_]{28,}|Bearer\s+\S{14,}|\b\d{8,12}:[A-Za-z0-9_-]{30,}|-----BEGIN [^\n]*PRIVATE KEY-----.*?(?:-----END [^\n]*PRIVATE KEY-----|$))','[скрыто]',text,flags=re.S)
    return text.strip()

def local_reply(key):
    from work import allowed
    if not allowed(key):
        raise ValueError('not approved')
    with ro('thread_history_1.sqlite') as h:
        latest=h.execute("""SELECT turn_id,status FROM thread_turns WHERE thread_id=?
            AND first_user_item_id IS NOT NULL ORDER BY rollout_ordinal DESC LIMIT 1""",(key,)).fetchone()
        answer=h.execute("""SELECT t.turn_id,t.completed_at,a.created_at_ms,json_extract(a.item_json,'$.text')
            FROM thread_turns t JOIN thread_items a ON a.thread_id=t.thread_id AND a.turn_id=t.turn_id
            AND a.item_id=t.final_agent_item_id WHERE t.thread_id=? AND t.status='completed'
            AND t.first_user_item_id IS NOT NULL AND a.item_type='agentMessage'
            AND coalesce(json_extract(a.item_json,'$.phase'),'final_answer')='final_answer'
            ORDER BY t.rollout_ordinal DESC LIMIT 1""",(key,)).fetchone()
    return dict(status=latest[1] if latest else 'empty',at=(answer[1] or answer[2]/1000) if answer else None,
                text=clean(answer[3] or '') if answer else '',previous=bool(answer and latest and latest[0]!=answer[0]))

class Cloud:
    def __init__(self):
        self.allowed={c['id']:c['version'] for c in load_base()['chats'] if c['source']=='ChatGPT'}
        self.lock=threading.RLock()
        self.versions={}
        self.replies={}
        self.jobs={}
        self.checked=0

    def sync(self,versions):
        with self.lock:
            self.versions={k:v for k,v in versions.items() if k in self.allowed}
            for k in self.allowed.keys()-self.versions.keys():
                self.jobs.pop(k,None)
                self.replies.pop(k,None)
            self.checked=time.time()
            return [dict(key=k,version=v,request=self.jobs[k]['request'] if k in self.jobs else None,
                         state=self.jobs.get(k,{}).get('state'),turn=self.replies.get(k,{}).get('turn'))
                    for k,v in self.versions.items()
                    if self.replies.get(k,{}).get('version')!=v or
                    self.replies.get(k,{}).get('status') not in ('completed','interrupted','failed') or
                    self.jobs.get(k,{}).get('state') in ('waiting','claimed','sent','unknown')]

    def meta(self,k):
        with self.lock:
            r=self.replies.get(k,{})
            job=self.jobs.get(k,{})
            state=job.get('state','idle')
            if state=='waiting' and time.time()-job['time']>3600:
                job.pop('text',None)
                state=job['state']='expired'
            if state=='claimed' and time.time()-job['time']>1800:
                state=job['state']='unknown'
            return dict(available=k in self.versions and bool(r) and r.get('version')==self.versions[k] and time.time()-self.checked<2100,
                        version=digest([self.allowed[k],r.get('turn')]),checked=self.checked,state=state,at=r.get('at'),started=r.get('started'),
                        status=r.get('status','empty'),token=r.get('token',''))

    def answer(self,k):
        with self.lock:
            if k not in self.allowed:
                raise ValueError()
            r=self.replies.get(k,{})
            return dict(self.meta(k),text=r.get('text',''),truncated=r.get('truncated',False),previous=r.get('previous',False))

    def enqueue(self,c,text,req,version=None):
        with self.lock:
            k=c['id']
            m=self.meta(k)
            if (not m['available'] or (version is not None and version!=m['version']) or self.allowed[k]!=c['version'] or
                m['state'] in ('waiting','claimed','sent','unknown') or
                m['status'] not in ('completed','interrupted','failed')):
                raise ValueError('unavailable')
            self.jobs[k]=dict(request=req,text=text,prompt=digest(text.strip()),state='waiting',time=time.time(),turn=self.replies[k]['turn'])
            return 'waiting'

    def claim(self,k,req,turn):
        with self.lock:
            j=self.jobs.get(k)
            if not j or j['request']!=req or self.meta(k)['state']!='waiting':
                return None
            if not self.meta(k)['available'] or j['turn']!=turn:
                j['state']='conflict'
                j.pop('text',None)
                return None
            j.update(state='claimed',time=time.time())
            return dict(key=k,request=req,text=j.pop('text'))

    def result(self,k,req,state):
        with self.lock:
            job=self.jobs.get(k)
            if job and job['request']==req and job['state']=='claimed' and state in ('sent','unknown'):
                job.update(state=state,time=time.time())

    def record(self,k,version,reply):
        with self.lock:
            if k not in self.versions or self.versions[k]!=version:
                raise ValueError('stale')
            j=self.jobs.get(k)
            prompt=reply.pop('prompt','')
            if j and j['state'] in ('sent','claimed','unknown') and reply['turn']!=j['turn']:
                if digest(prompt.strip())!=j['prompt']:
                    j['state']='different'
                elif reply['status']=='completed' and reply.get('text') and not reply.get('previous'):
                    j['state']='answered'
                elif reply['status']=='completed':
                    j['state']='no_text'
                elif reply['status'] in ('failed','interrupted'):
                    j['state']='interrupted'
            reply=dict(reply,version=version,text=clean(reply.get('text') or ''),token=digest(reply)[:20])
            self.replies[k]=reply

    def dispatch(self,d):
        op=d.get('op')
        if op=='sync':return self.sync(d['versions'])
        k=d['key']
        if k not in self.allowed:raise ValueError()
        if op=='record':return self.record(k,d['version'],d['reply'])
        if op=='claim':return self.claim(k,d['request'],d['turn'])
        if op=='result':return self.result(k,d['request'],d['state'])
        raise ValueError()
