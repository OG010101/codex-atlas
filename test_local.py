"""Integration test with two disposable SQLite files and no desktop account."""
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

from board import Snapshot
from desk import Desk
from triad import render
from work import history


class LocalTest(unittest.TestCase):
    def test_english_decisions(self):
        from triad import decision
        self.assertEqual(decision('Decided: Start on Friday'), 'Start on Friday')
        self.assertEqual(decision('Approved: Summer program'), 'Summer program')
        for text in ['Decided: Maybe Friday', 'Approved: Is this final?', 'Decided: Not approved', 'Approved: password', 'We discussed Friday']:
            self.assertEqual(decision(text), '')

    def test_discovery_and_decision(self):
        with TemporaryDirectory(dir=Path(__file__).parent) as tmp:
            root = Path(tmp)
            pid, tid = str(uuid4()), str(uuid4())
            with sqlite3.connect(root/'state_5.sqlite') as db:
                db.executescript("""
                    CREATE TABLE projects(id,name,created_at_ms);
                    CREATE TABLE project_roots(project_id,path);
                    CREATE TABLE threads(id,project_id,cwd,name,created_at,thread_source,archived,agent_path,source);
                """)
                db.execute('INSERT INTO projects VALUES(?,?,0)',(pid,'Обсерватория'))
                db.execute('INSERT INTO project_roots VALUES(?,?)',(pid,tmp))
            with sqlite3.connect(root/'thread_history_1.sqlite') as h:
                h.executescript("""
                    CREATE TABLE thread_items(thread_id,created_at_ms,item_type,rollout_ordinal,item_json,turn_id,item_id);
                    CREATE TABLE thread_turns(thread_id,turn_id,status,started_at,completed_at,final_agent_item_id,first_user_item_id,rollout_ordinal);
                """)
            with patch('direct.CODEX',root), patch('portfolio.HOME',root), patch('work.REG',root/'created.json'), \
                 patch('triad.DAVE',root), patch('triad.ROUTING',root/'routing.json'):
                snapshot=Snapshot(root,extend=render)
                self.assertEqual(snapshot.tick()['chats'],[])
                now=int(time.time())
                with sqlite3.connect(root/'state_5.sqlite') as db:
                    db.execute("INSERT INTO threads VALUES(?,?,?,?,?,'user',0,NULL,'vscode')",(tid,pid,tmp,'Наблюдения',now))
                with sqlite3.connect(root/'thread_history_1.sqlite') as h:
                    h.execute("INSERT INTO thread_turns VALUES(?,1,'completed',?,?,2,1,1)",(tid,now,now))
                    text=json.dumps(dict(content=[dict(type='text',text='Решили: открываем зал в субботу')]))
                    h.execute("INSERT INTO thread_items VALUES(?,?,'userMessage',1,?,1,1)",(tid,now*1000,text))
                    h.execute("INSERT INTO thread_items VALUES(?,?,'agentMessage',2,?,1,2)",(tid,now*1000,json.dumps(dict(text='Зал готов.'))))
                data=snapshot.tick()
                Desk().enrich([data])
                self.assertEqual(data['chats'][0]['excerpt'],'Зал готов.')
                self.assertEqual(data['brief']['accepted'][0]['text'],'открываем зал в субботу')
                self.assertEqual(len(history(tid)['items']),2)
                self.assertEqual(data['chats'][0]['url'],'codex://threads/'+tid)
