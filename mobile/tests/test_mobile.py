"""No deployment, user data, generated binaries, or network required."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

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
        self.assertTrue(server.ICON.startswith(b'\x89PNG'))
        for name in set(server.PUBLIC_FILES) - {'icon.png'}:
            self.assertTrue((ROOT/'ui'/name).is_file())


if __name__ == '__main__':
    unittest.main()
