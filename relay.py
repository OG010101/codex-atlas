"""Owner-only local socket for the current Codex conversation. No web routing."""
import json
import os
from pathlib import Path
import socket
import socketserver
import sys
import tty

SOCK='.board-relay.sock'

def encode(obj):
    return (json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n').encode()

class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        try:
            self.request.settimeout(5)
            op=json.loads(self.rfile.readline(800000))
            result=self.server.cloud.dispatch(op)
            self.wfile.write(encode({'ok':True,'data':result}))
        except Exception:
            self.wfile.write(encode({'ok':False}))

def listen(cloud,path=SOCK):
    if Path(path).is_socket():
        with socket.socket(socket.AF_UNIX) as probe:
            try:probe.connect(path)
            except ConnectionRefusedError:os.unlink(path)
            else:raise RuntimeError('Канал уже работает')
    server=socketserver.UnixStreamServer(path,Handler)
    os.chmod(path,0o600)
    server.cloud=cloud
    return server

def exchange(op,path=SOCK):
    with socket.socket(socket.AF_UNIX) as connection:
        connection.settimeout(5)
        connection.connect(path)
        connection.sendall(encode(op))
        arr=json.loads(connection.makefile('rb').readline(200000))
        if not arr['ok']:raise ValueError('relay rejected')
        return arr['data']

if __name__=='__main__':
    if not sys.stdin.isatty():raise SystemExit(2)
    tty.setraw(sys.stdin.fileno())
    if not Path(SOCK).is_socket():
        print('OFFLINE',flush=True)
        raise SystemExit(0)
    print('READY',flush=True)
    for raw in sys.stdin.buffer:
        if raw.strip()==b'END':break
        try:packet={'ok':True,'data':exchange(json.loads(raw))}
        except Exception:packet={'ok':False}
        sys.stdout.buffer.write(encode(packet))
        sys.stdout.buffer.flush()
