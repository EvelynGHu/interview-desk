"""Synthetic CLI processes only. No user data or network needed."""
import base64
import json
from pathlib import Path
import shlex
import sys
import subprocess
from tempfile import TemporaryDirectory
import time
import unittest
from unittest.mock import patch
from importlib.util import module_from_spec, spec_from_file_location

HERE = Path(__file__).resolve().parents[1] / "skills/interview-desk/scripts"
JPEG = base64.b64encode(b"\xff\xd8\xff\xe0" + b"mock screenshot" + b"\xff\xd9").decode()
FAKE = r"""
import json, os, sys, pathlib, time, subprocess
prompt = sys.stdin.read()
args = sys.argv[1:]
root = pathlib.Path(__file__).parent
deep = "--output-schema" in args
assert prompt not in args
if not deep:
    assert os.listdir('.') == []
assert 'HOME' in os.environ
assert 'OPENAI_API_KEY' not in os.environ and 'ANTHROPIC_API_KEY' not in os.environ
assert 'CLAUDE_CODE_OAUTH_TOKEN' not in os.environ
if sys.platform == 'darwin' and args[0] == '-p':
    import pwd
    assert os.environ.get('USER') == pwd.getpwuid(os.getuid()).pw_name
else:
    assert 'USER' not in os.environ
assert 'INTERVIEW_DESK_CODEX' not in os.environ and 'INTERVIEW_DESK_CLAUDE' not in os.environ
legacy = (pathlib.Path(__file__).parent / "older").exists()
if args == ['exec','--help']:
    assert not prompt
    print('--ephemeral --sandbox --skip-git-repo-check --ignore-user-config --json --enable --disable')
    if not legacy:
        print('--no-subagents --config --output-schema <FILE>')
        if not (root / 'no-images').exists():
            print('--image <FILE>...')
    sys.exit(0)
if args == ['features','list']:
    assert not prompt
    print('shell_tool stable true')
    if not (pathlib.Path(__file__).parent / "incompatible").exists():
        print('unified_exec stable true')
    if legacy:
        print('multi_agent stable true')
    else:
        print('skip_host_skill_discovery under development false')
    print('plugins removed false')
    for flag in ['browser_use', 'view_image', 'computer_use', 'apps', 'hooks']:
        print(flag + ' stable true')
    sys.exit(0)
fields = ['answer', 'research', 'channel', 'invite', 'outline', 'private']
if deep:
    assert 'model_reasoning_effort="high"' in args
    assert all(x in args for x in ['browser_use','view_image','computer_use','apps','hooks'])
    assert pathlib.Path.cwd().stat().st_mode & 0o077 == 0
    schema = pathlib.Path(args[args.index('--output-schema')+1])
    expected = dict(type='object',properties={x:{'type':'string'} for x in fields},
                    required=fields,additionalProperties=False)
    assert json.loads(schema.read_text()) == expected
    images = [pathlib.Path(args[i+1]) for i,a in enumerate(args) if a == '--image']
    for f in [schema]+images:
        assert f.resolve().parent == pathlib.Path.cwd()
        assert f.stat().st_mode & 0o077 == 0
        assert str(f) not in prompt
    assert len(os.listdir('.')) == 1 + len(images)
    assert all(f.read_bytes().startswith(b'\xff\xd8\xff') for f in images)
    (root / 'work').write_text(str(pathlib.Path.cwd()))
if prompt == 'authentication':
    print('Not logged in. DO_NOT_ECHO',file=sys.stderr)
    sys.exit(1)
if prompt in ('blocked-network', 'blocked-permission'):
    why = ('Request blocked before it reached the API (HTTP 403) · the network this request came from is not allowed'
           if prompt == 'blocked-network' else 'permission denied')
    print(json.dumps(dict(type='result', subtype='success', is_error=True, api_error_status=403,
                          result=why+' DO_NOT_ECHO')))
    sys.exit(1)
if prompt == 'timeout':
    marker = pathlib.Path(__file__).parent/'ready'
    sub = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(25)'])
    marker.write_text(str(sub.pid))
    time.sleep(25)
if args[0]=='exec':
    assert '--ephemeral' in args and 'read-only' in args and '--ignore-user-config' in args
    assert 'plugins' not in args and 'shell_tool' in args and 'unified_exec' in args
    if legacy:
        assert '--no-subagents' not in args and 'multi_agent' in args
        assert 'skip_host_skill_discovery' not in args
    else:
        assert '--no-subagents' in args and 'skip_host_skill_discovery' in args
    assert 'mcp_servers={}' in args
    assert ('web_search="live"' if deep or prompt=='search' else 'web_search="disabled"') in args
    assert args[-1]=='-'
    print(json.dumps({'type':'error','severity':'warning'}))
    print(json.dumps({'type':'item.completed','item':{'type':'error','severity':'warning'}}))
    print(json.dumps({'type':'item.completed','item':{'type':'agent_message','phase':'commentary','text':'NOT THE FINAL'}}))
    if prompt=='failed':
        print(json.dumps({'type':'turn.failed','error':{'message':'rate limit reached'}}))
    elif prompt=='empty':
        print(json.dumps({'type':'turn.completed'}))
    else:
        text = prompt+' 已处理'
        if deep and prompt != 'plain':
            result = dict.fromkeys(fields, '')
            result.update(answer='报告', research=f'附件 {len(images)} 张', outline='提纲', private='追问')
            if prompt == 'wrong': result['research'] = []
            if prompt == 'missing': del result['outline']
            if prompt == 'extra': result['instructions'] = 'not a draft'
            if prompt == 'blank': result['answer'] = '   '
            text = json.dumps(result)
            if prompt == 'duplicate': text = text[:-1] + ', "channel":"other"}'
        print(json.dumps({'type':'item.completed','item':{'type':'agent_message','phase':'final_answer','text':text}}))
        if prompt!='partial':
            print(json.dumps({'type':'turn.completed'}))
else:
    assert args[0]=='-p' and args[args.index('--tools')+1]==''
    assert '--no-session-persistence' in args and '--restricted' in args
    if prompt=='failed':
        print(json.dumps({'type':'result','subtype':'error','is_error':True,'result':'DO_NOT_ECHO'}))
    else:
        print(json.dumps({'type':'result','subtype':'success','is_error':False,'result':prompt+' 已处理'}))
"""


class MacProxy(unittest.TestCase):
    def test_use_only_configured_loopback_https_proxy(self):
        spec = spec_from_file_location("desk_assistant", HERE / "assistant.py")
        agent = module_from_spec(spec)
        spec.loader.exec_module(agent)
        with patch('urllib.request.getproxies') as proxy, patch('urllib.request.proxy_bypass', return_value=False) as bypass:
            for address in ('http://127.0.0.1:8800', 'https://[::1]:8888/', 'http://localhost:8080'):
                proxy.return_value = {'https': address}
                self.assertEqual(agent.local_https_proxy(), address)
            bypass.return_value = True
            self.assertIsNone(agent.local_https_proxy())
            bypass.assert_called_with('api.anthropic.com')
            bypass.return_value = False
            for address in ('', 'http://localhost:0', 'http://localhost:65536', 'http://remote.example:8080',
                            'http://localhost:8888@remote.example:80', 'http://user:pass@localhost:1234',
                            'socks5://localhost:8080', 'http://localhost:8888/test'):
                proxy.return_value = {'https': address}
                self.assertIsNone(agent.local_https_proxy())
            proxy.side_effect = OSError
            self.assertIsNone(agent.local_https_proxy())


class Smoke(unittest.TestCase):
    def setUp(self):
        sandbox = TemporaryDirectory()
        self.addCleanup(sandbox.cleanup)
        self.root = Path(sandbox.name)
        self.fake = self.root / "test assistant"
        script = self.root / "simulator.py"
        script.write_text(FAKE, encoding="utf-8")
        self.fake.write_text(
            f'#!/bin/sh\nexec {shlex.quote(sys.executable)} -B {shlex.quote(str(script))} "$@"\n',
            encoding="utf-8",
        )
        self.fake.chmod(0o700)

    def cmd(self, timeout=4):
        code=("import assistant as a,sys,os; "
              "os.environ['INTERVIEW_DESK_CODEX']=os.environ['INTERVIEW_DESK_CLAUDE']=sys.argv[1];"
              "a.TIMEOUT=a.DEEP_TIMEOUT=float(sys.argv[2]);a.main()")
        return [sys.executable, "-B", "-c", code, str(self.fake), str(timeout)]

    def call(self, prompt, provider='codex', search=False, timeout=4, **extra):
        args = dict(op="ask", provider=provider, prompt=prompt, search=search, **extra)
        r = subprocess.run(self.cmd(timeout),input=json.dumps(args),cwd=HERE,
                           capture_output=True, text=True, timeout=8, check=True)
        self.assertNotIn("DO_NOT_ECHO", r.stdout)
        self.assertEqual(r.stderr, '')
        return json.loads(r.stdout)

    def test_stdin_and_preview(self):
        for provider in ('codex', 'claude'):
            text="测试‘多行’\n--options \n$(echo no-shell)"
            self.assertEqual(self.call(text,provider),{"ok":True,"body":text+" 已处理"})
        self.assertTrue(self.call("search",search=True)["ok"])
        self.assertIn('Codex',self.call("search","claude",True)["error"])

    @unittest.skipUnless(sys.platform == 'darwin', 'macOS login')
    def test_mac_claude_login_with_minimal_environment(self):
        for extra in ({}, {'USER': 'untrusted-shell-user', 'CLAUDE_CODE_OAUTH_TOKEN': 'fixture'}):
            env = dict(HOME=str(self.root), PATH='/usr/bin:/bin', TMPDIR=str(self.root), **extra)
            req = dict(op='ask', provider='claude', prompt='模拟转写稿')
            reply = subprocess.run(self.cmd(), input=json.dumps(req), cwd=HERE, env=env,
                                   capture_output=True, text=True, timeout=8, check=True)
            self.assertEqual(json.loads(reply.stdout), {'ok': True, 'body': '模拟转写稿 已处理'})

    def test_failures(self):
        for provider in ('codex','claude'):
            self.assertIn("登录",self.call("authentication",provider)['error'])
            self.assertFalse(self.call("failed",provider)['ok'])
        for value in ('partial','empty',5,''):
            self.assertFalse(self.call(value)['ok'])
        self.assertFalse(self.call("malformed",search="yes")['ok'])
        self.assertFalse(self.call("malformed",command="other")['ok'])
        self.assertFalse(self.call("malformed",provider="other")['ok'])

    def test_403_is_not_an_authentication_failure(self):
        blocked = self.call('blocked-network', 'claude')['error']
        self.assertIn('当前网络', blocked)
        self.assertIn('HTTP 403', blocked)
        self.assertNotIn('请先在本机登录', blocked)
        other = self.call('blocked-permission', 'claude')['error']
        self.assertIn('访问权限', other)
        self.assertNotIn('当前网络', other)
        self.assertNotIn('登录', self.call('failed', 'claude')['error'])

    def test_feature_detection(self):
        (self.root / "older").touch()
        self.assertTrue(self.call("compatibility")["ok"])
        (self.root / "incompatible").touch()
        self.assertIn("隔离", self.call("not submitted")["error"])

    def test_research_report(self):
        req = dict(deep=True, search=True)
        sections = dict(research="附件 6 张", channel="", invite="", outline="提纲", private="追问")
        self.assertEqual(self.call("读图", images=[JPEG]*6, **req),
                         dict(ok=True,body="报告",sections=sections))
        self.assertFalse(Path((self.root / "work").read_text()).exists())
        for prompt in ("missing", "wrong", "extra", "duplicate"):
            self.assertEqual(self.call(prompt, **req), dict(ok=True,body="报告"))
        self.assertEqual(self.call("plain", **req), dict(ok=True,body="plain 已处理"))
        for prompt in ("blank", "empty", "partial", "failed"):
            self.assertFalse(self.call(prompt, **req)["ok"])

    def test_research_limits_and_capabilities(self):
        for req in (dict(deep=True), dict(deep=True, search=True, provider="claude"),
                    dict(deep=1, search=True), dict(images=[JPEG])):
            self.assertFalse(self.call("reject", **req)["ok"])
        req = dict(deep=True, search=True)
        too_large = b"\xff\xd8\xff" + b"x"*(800*1024-4) + b"\xff\xd9"
        for images in (None, [False], "/tmp/secret", ["https://example.org"], [JPEG]*7,
                       ["data:image/jpeg;base64,"+JPEG], ["AA=="], ["\u4e2d"],
                       [base64.b64encode(too_large).decode()]):
            self.assertFalse(self.call("reject", images=images, **req)["ok"])
        (self.root / "no-images").touch()
        self.assertIn("读图", self.call("reject", images=[JPEG], **req)["error"])
        self.assertFalse((self.root / "work").exists())
        self.assertEqual(self.call("文字", **req)["sections"]["research"], "附件 0 张")
        (self.root / "older").touch()
        self.assertIn("分栏", self.call("reject", **req)["error"])

    def test_research_cleans_up_after_failure(self):
        for prompt in ("authentication", "timeout"):
            marker = self.root / "work"
            self.assertFalse(self.call(prompt, deep=True, search=True, images=[JPEG], timeout=1.5)["ok"])
            self.assertFalse(Path(marker.read_text()).exists())
            marker.unlink()
        self.assert_child_stopped()

    def test_invalid_override_stays_local(self):
        # An unusable override must not fall back to an installed client.
        self.fake = Path("relative/path")
        self.assertIn("绝对路径", self.call("not submitted")["error"])

    def assert_child_stopped(self):
        pid = int((self.root/'ready').read_text())
        for _ in range(10):
            try:
                import os
                os.kill(pid,0)
            except ProcessLookupError:
                return
            time.sleep(.1)
        self.fail("Simulator left a descendant")

    def test_timeout(self):
        res = self.call("timeout",timeout=3.0)
        self.assertIn("过长",res["error"])
        self.assert_child_stopped()

    def test_termination(self):
        proc = subprocess.Popen(self.cmd(15),cwd=HERE,stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE,text=True)
        with proc:
            proc.stdin.write(json.dumps(dict(op="ask",provider="codex",prompt="timeout")))
            proc.stdin.close()
            proc.stdin = None
            for _ in range(75):
                if (self.root/'ready').exists():
                    break
                time.sleep(.04)
            self.assertTrue((self.root/'ready').exists())
            proc.terminate()
            out,err=proc.communicate(timeout=3)
            self.assertEqual(err,'')
            self.assertIn('取消',json.loads(out)['error'])
            self.assert_child_stopped()


if __name__=='__main__':
    unittest.main(verbosity=2)
