"""Local paths and read-only data access."""
import hashlib
import json
import sqlite3
import time
from contextlib import closing
from datetime import datetime, timezone, timedelta
from pathlib import Path
from uuid import UUID

HOME=Path(__file__).resolve().parent
MSK=timezone(timedelta(hours=3))
import os
STATE=Path(os.environ.get('ATLAS_HOME',Path.home()/'.codex-atlas')).expanduser().resolve()
CODEX=Path(os.environ.get('CODEX_HOME',Path.home()/'.codex')).expanduser().resolve()
DRIVE=STATE/'projects'/'inbox'

def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False,allow_nan=False).encode()).hexdigest()

def load_base():
    from portfolio import inventory,load,validate_cloud
    scope=inventory()
    return dict(chats=[dict(id=k,version=digest([k,at]),source='ChatGPT',title=title,at=at)
                       for k,title,at,pid in validate_cloud(load('cloud-index.json'),scope)
                       if k in scope.get('relay',[])])

def ro(name):
    conn=sqlite3.connect((CODEX/name).as_uri()+'?mode=ro',uri=True,timeout=1)
    conn.execute('PRAGMA query_only=ON')
    conn.execute('BEGIN')
    return closing(conn)

def read_drive(base):
    result={}
    for kind,(name,key) in base.get('documents',{}).items():
        p=Path(name).expanduser()
        try:
            stamp=p.stat().st_mtime_ns
            if p.is_symlink() or not any('/'+key+'/' in r['url'] for r in base['brief']['sources']):
                continue
            if json.loads(p.read_text()).get('doc_id')==key and stamp==p.stat().st_mtime_ns and stamp<=(time.time()+30)*1e9:
                result[kind]=stamp
        except (OSError,ValueError,AttributeError):
            pass
    return result
