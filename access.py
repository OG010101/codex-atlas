"""Single session with an optional local browser verifier. Only the local terminal can issue a login code."""
import hashlib
import json
import tempfile
import secrets
import os
import threading
import time

LIFETIME=12*3600
TRUSTED_LIFETIME=90*86400

class Access:
    def __init__(self, verifier=None):
        self.verifier = verifier
        self.trusted = False
        self.guard=threading.Lock()
        self.code=self.key=None
        self.expires=self.end=self.deadline=0
        self.proof=self.cookie=None

    def issue(self):
        with self.guard:
            self.code=secrets.token_urlsafe(16)
            self.expires=time.monotonic()+120
            return self.code

    def login(self,code,*,remember=False,trust=False):
        with self.guard:
            now=time.monotonic()
            if not (self.code and now<self.expires and isinstance(code,str)
                    and code.isascii() and secrets.compare_digest(code,self.code)):
                return None
            self.code=None
            self.revoke()
            self.trusted = bool(remember and trust and self.verifier)
            self.key=secrets.token_urlsafe(32)
            self.proof=secrets.token_urlsafe(32)
            self.cookie=secrets.token_urlsafe(32)
            self.renew()
            return (self.session(),self.cookie) if remember else self.key

    @staticmethod
    def fingerprint(cookie, proof):
        return hashlib.sha256((cookie + ':' + proof).encode()).hexdigest()

    def renew(self):
        duration = TRUSTED_LIFETIME if self.trusted else LIFETIME
        self.end = time.monotonic() + duration
        self.deadline = time.time() + duration
        if self.trusted:
            self.verifier.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile('w', dir=self.verifier.parent, delete=False) as f:
                json.dump([self.deadline,self.fingerprint(self.cookie,self.proof)], f)
            os.replace(f.name,self.verifier)

    def session(self):
        return dict(trusted=self.trusted,key=self.key,proof=self.proof,expires=int(self.deadline*1000))

    def revoke(self):
        if self.verifier:
            self.verifier.unlink(missing_ok=True)
        self.trusted = False
        self.key=self.proof=self.cookie=None

    def active(self):
        if self.key and (time.monotonic()>=self.end or time.time()>=self.deadline):
            self.revoke()
        return bool(self.key)

    def restore(self,cookie,proof):
        with self.guard:
            if not all(isinstance(v,str) and v.isascii() and len(v)==43 for v in (cookie,proof)):
                return None
            if self.active():
                if not (secrets.compare_digest(cookie,self.cookie) and secrets.compare_digest(proof,self.proof)):
                    return None
            elif self.verifier:
                try:
                    deadline, saved = json.loads(self.verifier.read_text())
                    if not time.time() < deadline <= time.time()+TRUSTED_LIFETIME:
                        return None
                    if not secrets.compare_digest(saved,self.fingerprint(cookie,proof)):
                        return None
                except (OSError,TypeError,ValueError):
                    return None
                self.cookie, self.proof = cookie, proof
                self.key = secrets.token_urlsafe(32)
                self.trusted = True
            else:
                return None
            if self.trusted:
                self.renew()
            return self.session()

    def valid(self,headers,path):
        with self.guard:
            keys=headers.get_all('Authorization',[])
            if not (self.active() and len(keys)==1 and keys[0].isascii()
                    and secrets.compare_digest(keys[0],'Bearer '+self.key)):
                return False
            if path=='/lock':self.revoke()
            return True

    def terminal(self):
        while True:
            print('Одноразовый код на 2 минуты:',self.issue(),flush=True)
            print('Для нового кода нажмите Enter. Остановить карту — Ctrl+C.',flush=True)
            if not os.read(0,1024):return
