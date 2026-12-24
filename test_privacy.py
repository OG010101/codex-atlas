import unittest, threading, json
from http.client import HTTPConnection
from unittest.mock import Mock, patch
from server import MapServer, Handler

class Privacy(unittest.TestCase):
    def setUp(self):
        s=self.s=MapServer(('127.0.0.1',0),Handler)
        s.snapshot=Mock()
        s.snapshot.read.side_effect=ValueError()
        threading.Thread(target=s.serve_forever,daemon=True).start()
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)

    def call(self,path,body=None,key='',**extra):
        c=HTTPConnection(*self.s.server_address,timeout=3)
        headers={'X-Map':'1','Origin':'http://127.0.0.1:'+str(self.s.server_port),
                 'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',**extra}
        if key:headers['Authorization']='Bearer '+key
        c.request('GET' if body is None else 'POST',path,None if body is None else json.dumps(body),headers)
        r=c.getresponse()
        data=r.read()
        c.close()
        return r,data

    def test_locked(self):
        self.s.cloud=Mock()
        self.s.cloud.allowed={'demo'}
        card=self.s.group({'chats':[dict(id='demo',source='ChatGPT',at=0)]})['chats'][0]
        self.assertTrue(card['snapshotOnly'])
        self.s.cloud.meta.assert_not_called()
        self.assertFalse(self.call('/')[0].getheader('Set-Cookie'))
        for p in ['/api','/map.js','/desk.js','/layout.js']:
            self.assertEqual(self.call(p)[0].status,403)
        for p in ['/history','/answer','/work','/send']:
            self.assertEqual(self.call(p,{},Cookie='board_session=old')[0].status,403)
        self.s.snapshot.read.assert_not_called()

    def test_login(self):
        def login(code):
            r,b=self.call('/login',{'code':code})
            return json.loads(b)['key'] if r.status==200 else None
        code=self.s.access.issue()
        self.assertFalse(login('wrong'))
        key=login(code)
        self.assertTrue(key)
        self.assertFalse(login(code))
        self.assertEqual(self.call('/map.js',key=key)[0].status,200)
        self.assertEqual(self.call('/map.js',key=key,Origin='https://example.org')[0].status,403)
        self.assertEqual(self.call('/map.js',key=key,Host='example.org')[0].status,403)
        self.assertEqual(self.call('/history',{},key,**{'Sec-Fetch-Site':'cross-site'})[0].status,403)
        self.assertEqual(self.call('/work',{'action':'decide'},key)[0].status,403)
        self.assertEqual(self.call('/lock',{},key)[0].status,204)
        self.assertEqual(self.call('/map.js',key=key)[0].status,403)
        with patch('access.time.monotonic',return_value=100):
            code=self.s.access.issue()
            key=login(code)
            late=self.s.access.issue()
        with patch('access.time.monotonic',return_value=701):
            self.assertFalse(login(late))
            self.assertEqual(self.call('/map.js',key=key)[0].status,200)
        with patch('access.time.monotonic',return_value=100+43200):
            self.assertEqual(self.call('/map.js',key=key)[0].status,403)

    def test_resume(self):
        r,b=self.call('/login',{'code':self.s.access.issue()})
        cookie=r.getheader('Set-Cookie') or ''
        self.assertIn('HttpOnly',cookie)
        self.assertIn('SameSite=Strict',cookie)
        self.assertIn('Max-Age=43200',cookie)
        cookie=cookie.split(';')[0]
        session=json.loads(b)
        proof={'proof':session['proof']}
        path='/session/restore'
        self.assertEqual(self.call(path,proof)[0].status,403)
        self.assertEqual(self.call(path,{},Cookie=cookie)[0].status,403)
        self.assertEqual(self.call(path,proof,Cookie=cookie,Origin='https://example.org')[0].status,403)
        r,data=self.call(path,proof,Cookie=cookie)
        self.assertEqual(r.status,200)
        self.assertEqual(json.loads(data)['key'],session['key'])
        self.assertEqual(self.call('/lock',{},session['key'])[0].status,204)
        self.assertEqual(self.call(path,proof,Cookie=cookie)[0].status,403)
        from access import Access
        self.s.access=Access()
        self.assertEqual(self.call(path,proof,Cookie=cookie)[0].status,403)

    def test_trusted_browser(self):
        from access import Access
        from pathlib import Path
        from tempfile import TemporaryDirectory
        with TemporaryDirectory(dir=Path(__file__).parent) as tmp:
            file=Path(tmp)/'trusted'
            first=Access(file)
            session,cookie=first.login(first.issue(),remember=True,trust=True)
            self.assertNotIn(cookie,file.read_text())
            self.assertNotIn(session['proof'],file.read_text())
            with patch('access.time.time',return_value=session['expires']/1000-86400):
                second=Access(file)
                self.assertIsNone(second.restore(cookie,'wrong'))
                fresh=second.restore(cookie,session['proof'])
                self.assertGreater(fresh['expires'],session['expires'])
                self.assertNotEqual(fresh['key'],session['key'])
                second.revoke()
                self.assertIsNone(Access(file).restore(cookie,session['proof']))
