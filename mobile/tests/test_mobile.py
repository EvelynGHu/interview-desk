"""No deployment, user data, generated binaries, or network required."""
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'mac'))
sys.path.insert(0, str(ROOT / 'server'))
import init
import server
import sync


class Mobile(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.store = self.home / 'Library/Application Support/InterviewDeskCommunity/Phone'
        self.env = {**os.environ, 'HOME': str(self.home),
                    'INTERVIEW_DESK_ROOT': str(self.home / 'mock'),
                    'DESK_ORIGIN': 'https://localhost:8443/'}

    def cli(self, file, *args, ok=True):
        p = subprocess.run([sys.executable, '-B', '-S', str(ROOT / 'mac' / file), *args],
                           cwd=self.home, env=self.env, input='{"action":"sync"}',
                           capture_output=True, text=True, timeout=10)
        self.assertEqual(p.returncode == 0, ok)
        return p.stdout

    def test_disabled_and_cannot_replace_credentials(self):
        self.assertTrue(json.loads(self.cli('sync.py', 'mock'))['disabled'])
        self.assertFalse(self.store.exists())
        output = self.cli('init.py')
        config = init.access(self.store)
        self.assertEqual(config['origin'], 'https://localhost:8443')
        self.assertNotIn(config['owner'], output)
        self.assertNotIn(config['key'], output)
        self.assertEqual((self.store / 'owner.sha').read_text().strip(),
                         hashlib.sha256(config['owner'].encode()).hexdigest())
        self.cli('init.py', ok=False)
        self.assertEqual(init.access(self.store), config)
        self.assertTrue(json.loads(self.cli('sync.py', 'mock'))['disabled'])
        self.cli('init.py', '--enable')
        self.assertTrue((self.store / 'enabled').is_file())
        self.assertTrue(json.loads(self.cli('sync.py', 'other'))['disabled'])
        self.cli('init.py', '--disable')
        self.assertTrue(json.loads(self.cli('sync.py', 'mock'))['disabled'])
        self.assertEqual(init.access(self.store), config)

    def test_bad_origins(self):
        self.assertEqual(init.origin_for('https://LOCALHOST:443/'), 'https://localhost')
        for value in ['', 'http://localhost', 'https://localhost:0', 'https://localhost:99999',
                      'https://localhost/user', 'https://a@localhost', 'https://localhost?x']:
            with self.subTest(value=value), self.assertRaises(ValueError):
                init.origin_for(value)

    def test_local_requests_use_same_origin_as_server(self):
        self.cli('init.py')
        phone = sync.Phone(self.store)
        with patch('sync.http.client.HTTPSConnection') as connect:
            response = connect.return_value.getresponse.return_value
            response.status = 200
            response.read.return_value = b'{"ok":true,"rev":0,"devices":0}'
            self.assertEqual(phone.api('head')['rev'], 0)
            self.assertEqual(connect.call_args.args, ('localhost', 8443))
        with patch.object(server.ThreadingHTTPServer, '__init__', return_value=None):
            listener = server.Server(None, web=ROOT/'ui', data=self.store,
                                     origin=self.env['DESK_ORIGIN'])
            self.assertEqual(listener.origin, phone.origin)
            self.assertEqual(listener.authority, 'localhost:8443')
        for name in server.PUBLIC_FILES:
            self.assertTrue((ROOT/'ui'/name).is_file())

    def test_home_screen_session(self):
        (self.home / 'owner.sha').write_text(server.digest('mock'))
        store = server.Store(self.home)
        def code():
            return store.dispatch(dict(op='pair'), True, '')[0]['code']
        first = store.dispatch(dict(op='claim', code=code()), False, '')[1]
        safari = server.session_hash(first)
        second = dict(op='claim', code=code(), independent=True)
        with self.assertRaises(server.Problem):
            store.dispatch(dict(second, independent='true'), False, safari)
        home = server.session_hash(store.dispatch(second, False, safari)[1])
        self.assertNotEqual(safari, home)
        with self.assertRaises(server.Problem):
            store.dispatch(second, False, safari)
        store.dispatch(dict(op='head'), False, home)
        store.dispatch(dict(op='logout'), False, home)
        with self.assertRaises(server.Problem):
            store.dispatch(dict(op='head'), False, home)
        store.dispatch(dict(op='head'), False, safari)
        store.dispatch(dict(op='claim', code=code()), False, safari)
        with self.assertRaises(server.Problem):
            store.dispatch(dict(op='head'), False, safari)

    def test_interview_assets(self):
        for page, prefix in ((ROOT/'ui/index.html', ''), (ROOT.parent/'connect/drive.html', '../mobile/ui/')):
            html = page.read_text(encoding='utf-8')
            self.assertIn(f'href="{prefix}field.css"', html)
            for script in ('roster.js', 'field.js'):
                self.assertLess(html.index(f'src="{prefix}{script}"'), html.index('phone.js"'))
        for asset in ('roster.js', 'field.js', 'field.css'):
            handler = Mock(path='/' + asset)
            handler.server.web = ROOT / 'ui'
            server.Handler.serve_file(handler)
            mime = 'text/css' if asset.endswith('.css') else 'text/javascript'
            handler.reply.assert_called_once_with(200, (ROOT/'ui'/asset).read_bytes(), mime + '; charset=utf-8')

    def test_home_screen_icon(self):
        handler = Mock(path='/icon.png?v=2')
        handler.server.web = ROOT / 'ui'
        server.Handler.serve_file(handler)
        png = (ROOT / 'ui/icon.png').read_bytes()
        handler.reply.assert_called_once_with(200, png, 'image/png')
        self.assertTrue(png.startswith(b'\x89PNG\r\n\x1a\n'))
        self.assertEqual(struct.unpack('>2I2B', png[16:26]), (180, 180, 8, 2))


if __name__ == '__main__':
    unittest.main()
