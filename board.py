"""Independent timed source projection. Serving a GET never triggers collection."""
import json
import os
import sqlite3
import threading
import time
from datetime import date,datetime
from pathlib import Path
from portfolio import expand,load,inventory
from direct import HOME,MSK,digest,read_drive,STATE

def deadlines(rows,today):
    result=[]
    for r in rows:
        if r.get('status','open') not in ('open','in_progress','Не начато','В работе'):
            continue
        delta=(date.fromisoformat(r['date'])-date.fromisoformat(today)).days
        result.append(dict(r,state='late' if delta<0 else 'today' if delta==0 else 'next'))
    return sorted(result,key=lambda r:r['date'])

def atomic(file,data):
    tmp=file.with_suffix('.'+str(os.getpid())+'.tmp')
    try:
        with tmp.open('x',encoding='utf-8') as f:
            json.dump(data,f,ensure_ascii=False,indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp,file)
    finally:
        tmp.unlink(missing_ok=True)

class Snapshot:
    def __init__(self,folder=STATE,*,extend=None):
        self.extend=extend
        self.path=Path(folder)/'watch.json' if folder else None
        self.saved=json.loads(self.path.read_text()) if self.path and self.path.exists() else {}
        self.current=None
        self.lock=threading.Lock()
        self.last=0

    def tick(self):
        with self.lock:
            day=datetime.now(MSK).date().isoformat()
            out=dict(id='overview',title='Обзор',chats=[],projects=[],errors=[],day=day,drive={},
                     brief=dict(status='',decision='',next='',date=day,sources=[],tasks=[],metrics=[]))
            expand(out)
            if self.extend:self.extend(out)
            briefs=load('briefs-local.json')
            tracked=inventory().get('tracked',{})
            for project in out['projects']:
                brief=project['brief']
                override=briefs.get(project['id'],{})
                if override:
                    brief.update(override,sourceDateOnly=False)
                if any(not s['url'].startswith(('https://','codex://threads/')) for s in brief['sources']):
                    raise ValueError('Invalid source URL')
                brief['tasks']=deadlines(brief['tasks'],day)
                brief['version']=digest(brief)
                project['drive']={k:v/1e9 for k,v in read_drive(dict(project,documents=tracked.get(project["id"],{}))).items()}
            if out['projects']:
                projects=out.pop('projects')
                out=dict(projects[0],projects=projects[1:],errors=out['errors']+projects[0]['errors'])
            else:
                out.update(parent=None,also=[],event=None,excluded=0,readOnlyProject=True)
                out['brief']['version']=digest(out['brief'])
            current={c['id']:c['at'] for p in [out,*out['projects']] for c in p['chats']}
            previous=self.saved.get('values',{})
            now=time.time()
            changes=[k for k,v in current.items() if k in previous and v>previous[k]]
            if changes:
                self.saved['event']=dict(source='codex',chat=changes[-1],seen=now,
                                         before=previous[changes[-1]],after=current[changes[-1]])
            self.saved.setdefault('started',now)
            if previous!=current:
                self.saved['values']=current
                if self.path:atomic(self.path,self.saved)
            out.update(started=self.saved['started'],event=self.saved.get('event'))
            out['version']=digest(out)
            self.current=out
            self.last=time.monotonic()
            return out

    def read(self):
        if not self.current or time.monotonic()-self.last>50:
            raise ValueError('Сбор остановлен')
        return self.current

    def run(self,stop):
        while not stop.wait(15):
            try:
                self.tick()
            except (OSError,ValueError,TypeError,KeyError,AttributeError,OverflowError):
                self.current=None
