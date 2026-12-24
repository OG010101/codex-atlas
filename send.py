"""Explicit sends only. No daemon, independent queue or message log."""
import subprocess
import threading
from pathlib import Path
from collections import OrderedDict
from uuid import UUID
from direct import load_base, digest


CLI=Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex')

class Mailbox:
    def __init__(self,cloud=None):
        self.cloud=cloud
        self.lock=threading.Lock()
        self.seen=OrderedDict()

    def send(self,item):
        confirmed=isinstance(item,dict) and item.get('confirmed') is True
        if confirmed:item={k:v for k,v in item.items() if k!='confirmed'}
        if not isinstance(item,dict) or set(item)!={'id','text','request','version'} or not all(isinstance(v,str) for v in item.values()):
            raise ValueError('invalid')
        req,key,text=item['request'],item['id'],item['text'].strip()
        if not text or len(text)>4000 or '\0' in text or str(UUID(req))!=req:
            raise ValueError('invalid')
        signature=digest(item)
        with self.lock:
            if req in self.seen:
                old,state=self.seen[req]
                if signature!=old:
                    raise ValueError('conflict')
                return state
            base=load_base()
            target=next((c for c in base['chats'] if c['id']==key),None)
            if target and target['source']=='ChatGPT':
                if not self.cloud or not confirmed:
                    raise ValueError('unconfirmed')
                state=self.cloud.enqueue(target,text,req,item['version'])
                self.seen[req]=(signature,state)
                if len(self.seen)>256:self.seen.popitem(last=False)
                return state
            from work import allowed
            active=allowed(key)
            if not active or (not target and not confirmed) or active['version']!=item['version']:
                raise ValueError('changed')
            state='unknown'
            try:
                result=subprocess.run([str(CLI),'queue','--thread',key,'--resume','--message='+text],
                    stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=25)
                if result.returncode==0:
                    state='pending' if result.stderr.strip() else 'queued'
            except subprocess.TimeoutExpired:
                pass
            except OSError:
                state='unavailable'
            self.seen[req]=(signature,state)
            if len(self.seen)>256:
                self.seen.popitem(last=False)
            return state
