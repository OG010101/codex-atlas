"""Allowlisted routes and explicit local queue requests. Run in foreground, stop with Ctrl+C."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import json
import os
import threading
import sys
from pathlib import Path
from access import Access,LIFETIME,TRUSTED_LIFETIME
from http.cookies import SimpleCookie,CookieError
import sqlite3
from send import Mailbox
from desk import Desk
from work import created,history
from replies import Cloud,local_reply
from direct import digest, STATE, DRIVE
from relay import listen,SOCK
from board import Snapshot, HOME
from triad import render as expand

PORT = 48291
ASSETS = {'/gate.js':('gate.js','text/javascript'),'/desk.css':('desk.css','text/css'),'/desk.js':('desk.js','text/javascript'),'/':('index.html','text/html'),'/map.css':('map.css','text/css'),
          '/layout.js':('layout.js','text/javascript'),'/map.js':('map.js','text/javascript')}

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def respond(self,status,body=b'',mime='text/plain',etag=None,cookie=None):
        self.send_response(status)
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        if cookie is not None:
            age=(TRUSTED_LIFETIME if self.server.access.trusted else LIFETIME) if cookie else 0
            self.send_header('Set-Cookie',f'map_{self.server.server_port}={cookie}; HttpOnly; SameSite=Strict; Path=/session/restore; Max-Age={age}')
        if etag:
            self.send_header('ETag',etag)
        if status!=304:
            self.send_header('Content-Type',mime+'; charset=utf-8')
            self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        if body:
            self.wfile.write(body)

    def trusted(self):
        host = '127.0.0.1:'+str(self.server.server_port)
        if (self.headers.get('Host')!=host or self.headers.get('Origin','http://'+host)!='http://'+host
            or self.headers.get('Sec-Fetch-Site','none') not in ('none','same-origin')):
            return False
        return True

    def authorized(self):
        if self.server.demo is not None:
            return self.path in ('/api','/layout.js','/map.js','/desk.js','/work','/answer','/history','/send')
        return self.server.access.valid(self.headers,self.path)

    def chat_action(self):
        if self.server.demo is not None and self.path in ('/login','/session/restore','/lock'):
            return self.respond(404)
        if (not self.trusted() or not self.headers.get('Origin') or
                self.headers.get('Sec-Fetch-Site')!='same-origin' or
                self.headers.get('X-Map')!='1' or
                self.headers.get_content_type()!='application/json' or
                (self.path not in ('/login','/session/restore') and not self.authorized())):
            return self.respond(403)
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=(29000000 if self.path=="/work" else 24000) or self.headers.get('Transfer-Encoding'):
                return self.respond(400)
            self.connection.settimeout(8)
            payload=json.loads(self.rfile.read(n).decode('utf-8'))
            if not isinstance(payload,dict):raise ValueError()
            if self.path=='/login':
                result=self.server.access.login(payload.get('code'),remember=True,trust=payload.get('trust') is True)
                if not result:return self.respond(403)
                session,cookie=result
                return self.respond(200,json.dumps(session).encode(),'application/json',cookie=cookie)
            if self.path=='/session/restore':
                try:
                    jar=SimpleCookie(self.headers.get('Cookie',''))
                    cookie=jar[f'map_{self.server.server_port}'].value
                except (CookieError,KeyError):
                    return self.respond(403)
                session=self.server.access.restore(cookie,payload.get('proof'))
                if not session:return self.respond(403)
                return self.respond(200,json.dumps(session).encode(),'application/json',cookie=cookie if session['trusted'] else None)
            if self.path=='/lock':
                return self.respond(204,cookie='')
            if self.server.demo:
                demo = self.server.demo
                if self.path == '/history':
                    result = demo.history(payload['id'],payload.get('before'))
                elif self.path == '/answer':
                    result = demo.answer(payload['id'])
                elif self.path in ('/work','/send'):
                    result = demo.action(payload)
                    if self.path == '/send':
                        result = dict(state='queued')
                else:
                    return self.respond(404)
                return self.respond(200,json.dumps(result).encode(),'application/json')
            if self.path=='/work':
                if payload.get('action')=='decide':return self.respond(403)
                result=self.server.desk.action(payload)
                if payload.get("action")=="newProject":self.server.snapshot.tick()
                return self.respond(200,json.dumps(result).encode(),'application/json')
            if self.path=='/history':
                key=payload['id']
                result=history(key,payload.get('before'))
                return self.respond(200,json.dumps(result,ensure_ascii=False).encode(),'application/json')
            if self.path=='/answer':
                if not isinstance(payload,dict) or set(payload)!={'id'} or not isinstance(payload['id'],str):
                    raise ValueError()
                k=payload['id']
                snapshot=self.server.snapshot.read()
                c=next((r for group in [snapshot,*snapshot['projects']] for r in group['chats'] if r['id']==k),None)
                if not c:c=created().get(k)
                if not c:raise ValueError()
                if c['source']=='ChatGPT' and k not in self.server.cloud.allowed:raise ValueError()
                reply=local_reply(k) if c['source']=='Codex' else self.server.cloud.answer(k)
                return self.respond(200,json.dumps(reply,ensure_ascii=False).encode(),'application/json')
            if set(payload)!={'id','version','confirmed','request','text'} or payload['confirmed'] is not True:
                raise ValueError()
            if payload['id'] in self.server.cloud.allowed:
                status=self.server.mailbox.send(payload)
            else:
                # Keep personal messages out of process arguments.
                self.server.desk.action(dict(payload,action='send',files=[]))
                status='queued'
        except (ValueError,KeyError,TypeError,RecursionError):
            return self.respond(409)
        except (OSError,sqlite3.Error):
            return self.respond(503)
        return self.respond(200,json.dumps({'state':status}).encode(),'application/json')

    def do_POST(self):
        if self.path in ('/send','/answer','/work','/history','/login','/lock','/session/restore'):
            return self.chat_action()
        if (not self.trusted() or self.path!='/stop' or self.headers.get('Origin')
                or not self.server.access.login(self.headers.get('X-Map-Stop'))):
            return self.respond(403)
        self.respond(204)
        self.server.shutdown()

    def do_GET(self):
        if not self.trusted():
            return self.respond(403)
        if self.path=='/api' or self.path in ASSETS and self.path not in ('/','/gate.js','/desk.css','/map.css'):
            if not self.authorized():
                return self.respond(403)
        if self.path=='/api':
            if self.headers.get('X-Map')!='1':
                return self.respond(403)
            try:
                data = self.server.snapshot.read()
                groups=[self.server.group(p) for p in [data,*data['projects']]]
                if not self.server.demo:
                    self.server.desk.enrich(groups)
                versions=[p['chats'] for p in groups]
                data=dict(groups[0],projects=groups[1:],version=digest([data['version'],versions]))
            except (sqlite3.Error, ValueError, OSError, KeyError, TypeError, AttributeError, OverflowError):
                return self.respond(503)
            tag = '"'+data['version']+'"'
            if self.headers.get('If-None-Match')==tag:
                return self.respond(304,etag=tag)
            return self.respond(200,json.dumps(data,ensure_ascii=False).encode(),'application/json',tag)
        if self.path not in ASSETS:
            return self.respond(404)
        name,mime = ASSETS[self.path]
        file = HOME/name
        if file.is_symlink() or not file.is_file():
            return self.respond(404)
        content=file.read_bytes()
        if self.server.demo and self.path=='/':
            start=content.index(b'<form id="gate"')
            end=content.index(b'</form>',start)+len(b'</form>')
            content=(content[:start]+content[end:]).replace(b'<body ',b'<body data-demo="true" ')
        self.respond(200,content,mime)

class MapServer(ThreadingHTTPServer):
    relay_enabled=False
    demo=None
    def __init__(self,*args):
        self.access=Access()
        super().__init__(*args)

    def get_request(self):
        conn,addr=super().get_request()
        conn.settimeout(8)
        return conn,addr

    def group(self,p):
        chats=[]
        for item in p['chats']:
            c=item.copy()
            if c['source']=='ChatGPT':
                if not self.relay_enabled or c['id'] not in self.cloud.allowed:
                    c['snapshotOnly']=True
                else:
                    c.pop('snapshotOnly',None)
                    m=c['cloud']=self.cloud.meta(c['id'])
                    c['version']=m['version']
                    when=m.get('started') or 0
                    if int(when)>int(c['at']):
                        c.update(previous=dict(at=c['at'],summary=c['summary']),at=when,summary='')
            chats.append(c)
        chats.sort(key=lambda c:(-c['at'],c['id']))
        return dict(p,chats=chats)

def make_server(port=PORT, *, live=False):
    server = MapServer(('127.0.0.1',port),Handler)
    if not live:
        from demo import Demo
        server.demo = server.snapshot = Demo()
        return server
    STATE.mkdir(mode=0o700,parents=True,exist_ok=True)
    DRIVE.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    server.desk=Desk()
    server.cloud=Cloud()
    server.mailbox=Mailbox(server.cloud)
    server.snapshot = Snapshot(STATE if port==PORT else None,extend=expand)
    try:
        server.snapshot.tick()
    except Exception:
        server.server_close()
        raise
    return server

if __name__=='__main__':
    os.umask(0o077)
    os.chdir(HOME)
    try:
        live = '--live' in sys.argv
        if set(sys.argv[1:]) - {'--live','--enable-relay'} or ('--enable-relay' in sys.argv and not live):
            raise SystemExit('Usage: python3 server.py [--live [--enable-relay]]')
        with make_server(PORT+int(live), live=live) as server:
            print(f'Codex Atlas  http://127.0.0.1:{server.server_port}/  •  Остановка Ctrl+C',flush=True)
            if live and (not sys.stdin.isatty() or not sys.stdout.isatty()):
                raise SystemExit('Запустите карту из окна Терминала.')
            if live:
                server.access = Access(STATE/'live-browser.json')
                threading.Thread(target=server.access.terminal,daemon=True).start()
            bridge=listen(server.cloud) if '--enable-relay' in sys.argv else None
            server.relay_enabled=bridge is not None
            if bridge:
                threading.Thread(target=bridge.serve_forever,daemon=True).start()
            stop=threading.Event()
            if live:
                worker=threading.Thread(target=server.snapshot.run,args=(stop,),daemon=True)
                worker.start()
            try:
                server.serve_forever()
            finally:
                stop.set()
                if live:worker.join(4)
                if bridge:
                    bridge.shutdown()
                    bridge.server_close()
                    (HOME/SOCK).unlink(missing_ok=True)
    except KeyboardInterrupt:
        print('Карта остановлена.')
    except OSError as error:
        raise SystemExit(f'Не удалось открыть порт {PORT+int(live)}. Проверьте, не запущена ли карта. Код {error.errno}')
