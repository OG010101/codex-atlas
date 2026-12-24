import unittest
from unittest.mock import patch
from uuid import uuid4


class DemoTest(unittest.TestCase):
    def test_offline_workspace(self):
        from demo import Demo
        with patch('sqlite3.connect', side_effect=AssertionError), patch('socket.socket.connect',side_effect=AssertionError):
            app = Demo()
            data = app.read()
            self.assertGreaterEqual(len(data['projects']), 2)
            request = dict(action='start',group=data['id'],title='Test',text='Draft',files=[],
                           request=str(uuid4()),confirmed=True)
            result = app.action(request)
            self.assertEqual(result, app.action(request))
            self.assertEqual(app.history(result['id'])['items'][0]['text'], 'Draft')
            new_project = app.action(dict(action='newProject',title='Studio',confirmed=True,request=str(uuid4())))
            self.assertIn(new_project['group'],[p['id'] for p in app.read()['projects']])
            chat = app.read()['chats'][0]
            app.action(dict(action='send',id=chat['id'],version=chat['version'],text='Continue',
                            files=[],confirmed=True,request=str(uuid4())))
            self.assertEqual(len(app.history(chat['id'])['items']),4)
            self.assertFalse(any(c['id']==result['id'] for c in Demo().read()['chats']))
