"""Mac side of Interview Desk sync. No network call receives unsealed project data."""
import base64
import fcntl
import hashlib
import http.client
import io
import json
import os
from pathlib import Path
import re
import ssl
import subprocess
import sys
import tempfile
import time
from contextlib import closing
from urllib.parse import urlsplit
HERE=Path(__file__).resolve().parent
SCRIPTS=HERE.parent/'scripts' if HERE.name=='phone' else HERE.parents[1]/'skills/interview-desk/scripts'
sys.path[:0]=[str(HERE),str(SCRIPTS)]
from init import STORE, COMMUNITY, access, ensure_private
import snapshots
EMPTY=dict(v=1,projects=[])
HELPER=HERE/'DeskSeal' if (HERE/'DeskSeal').is_file() else HERE.parent.parent/'Helpers/DeskSeal'

class Failure(Exception): pass
def encode(o):
    return json.dumps(o,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
def save(path,obj):
    with tempfile.NamedTemporaryFile(mode='wb',dir=path.parent,delete=False) as f:
        f.write(encode(obj))
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name,path)

class Phone:
    def __init__(self,folder=STORE):
        self.folder=folder
        try:
            self.auth=access(folder)
            self.origin=self.auth['origin']
            self.url=urlsplit(self.origin)
        except (OSError,ValueError):
            raise Failure('请核对这台 Mac 的手机配对设置。') from None
        self.key=base64.urlsafe_b64decode(self.auth['key']+'=')
        self.base=folder/'latest.json'

    def api(self,op,**params):
        payload=encode(dict(op=op,**params))
        if len(payload)>24*1024*1024+4096:
            raise Failure('已超过同步容量，请先保留本地版本。')
        ctx=ssl.create_default_context()
        if not ctx.cert_store_stats()['x509_ca'] and Path('/etc/ssl/cert.pem').is_file():
            ctx.load_verify_locations('/etc/ssl/cert.pem')
        with closing(http.client.HTTPSConnection(self.url.hostname,self.url.port or 443,timeout=10,context=ctx)) as conn:
            conn.request('POST','/api',payload,{'Authorization':'Bearer '+self.auth['owner'],'Content-Type':'application/json'})
            response=conn.getresponse()
            data=json.loads(response.read(24*1024*1024+4096))
            if not data.get('ok') or response.status!=200:
                raise Failure({'auth':'配对凭据已失效。','conflict':'手机有新改动，请重新同步。','rate':'请求较密，请稍后重试。'}.get(data.get('code'),'服务器未确认，稍后重试。'))
            return data

    def crypto(self,op,rev,payload):
        proc=subprocess.run([str(HELPER),op,str(rev)],input=self.key+payload,stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL,timeout=8,check=False)
        if proc.returncode: raise Failure('无法验证加密资料，已保留本机数据。')
        return proc.stdout

    def wrap(self,rev,data):
        payload=self.crypto('seal',rev,encode(data))
        return dict(rev=rev,blob=base64.b64encode(payload).decode())
    def unwrap(self,obj):
        if obj['rev']==0 and not obj['blob']:return EMPTY
        data=json.loads(self.crypto('open',obj['rev'],base64.b64decode(obj['blob'],validate=True)))
        snapshots.validate(data)
        return data
    def backup(self,obj):
        directory=self.folder/'backups'
        directory.mkdir(mode=0o700,exist_ok=True)
        ensure_private(directory,directory=True)
        save(directory/(str(time.time_ns())+'.json'),obj)
        for path in sorted(directory.glob('*.json'))[:-20]:
            if path.stem.isdigit(): path.unlink()
    def pair(self):
        sys.path.extend([str(HERE.parent/'vendor'), str(self.folder/'vendor')])
        try:
            import segno
        except ImportError:
            raise Failure('缺少生成配对码的 segno，请按手机安装手册安装。') from None
        link=self.api('pair')
        if not re.fullmatch('[A-Za-z0-9_-]{43}',link['code']):raise Failure('请重试配对。')
        url=self.origin+'/#link='+link['code']+'.'+self.auth['key']
        image=io.BytesIO()
        segno.make_qr(url,error='M',boost_error=False).save(image,kind='png',scale=8,border=4)
        return dict(qr='data:image/png;base64,'+base64.b64encode(image.getvalue()).decode(),expires=link['expires'])

    def run(self,root,req):
        action=req['action']
        if action=='revoke':
            self.api('revoke')
            return dict(ok=True,devices=0,changed=False)
        if action not in ('sync','pair','preferMac','preferPhone'): raise Failure('未知同步操作。')
        head=self.api('head')
        rev=head['rev']
        if os.path.lexists(self.base):ensure_private(self.base)
        previous=json.loads(self.base.read_bytes()) if self.base.exists() else {'rev':0,'blob':''}
        if rev<previous['rev']:raise Failure('服务器版本较早，已暂停同步，请核对备份。')
        latest=self.unwrap(previous)
        held=self.unwrap(previous['held']) if 'held' in previous else EMPTY
        base=snapshots.phone_base(latest,held)
        local=snapshots.capture(root)
        remoteBox=self.api('read') if previous['rev']!=rev else previous
        rev=remoteBox['rev']
        if rev<previous['rev']:raise Failure('同步版本异常。')
        remote=latest if rev==previous['rev'] else self.unwrap(remoteBox)
        out=dict(ok=True,devices=head['devices'],rev=rev,changed=False)
        token=hashlib.sha256(encode([local,rev,previous['rev']])).hexdigest()
        decision={'preferMac':'local','preferPhone':'remote'}.get(action)
        if decision and req.get('token')!=token:decision=None
        try:
            merged=snapshots.merge(base,local,remote,prefer=decision)
        except snapshots.Conflict:
            return dict(out,conflict=True,token=token)
        active,deferred=snapshots.phone_view(root,local,merged,base)
        if active!=local or decision:
            self.backup(self.wrap(rev,local))
        if decision and remote!=local:self.backup(remoteBox)
        if merged!=remote or not rev:
            box=self.wrap(rev+1,merged)
            if self.api('write',rev=rev,blob=box['blob'])['rev']!=rev+1:
                raise Failure('未确认保存结果，请刷新后重试。')
            out['rev']=rev+1
        else:
            box=dict(rev=rev,blob=remoteBox['blob'])
        if active!=local:
            snapshots.install(root,local,active)
            out['changed']=True
        # A local encrypted merge baseline, never included in a server write.
        if deferred['projects']:
            box['held']=previous['held'] if held==deferred else self.wrap(box['rev'],deferred)
        if previous!=box:save(self.base,box)
        if action=='pair':out.update(self.pair())
        return out

def main(root,req):
    os.umask(0o077)
    marker=STORE/'enabled'
    if not os.path.lexists(marker):
        return dict(ok=True,disabled=True)
    if COMMUNITY.is_symlink():
        raise Failure('请使用实际的应用数据目录。')
    ensure_private(STORE,directory=True)
    fd=os.open(STORE,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if not os.path.lexists(marker):
            return dict(ok=True,disabled=True)
        ensure_private(marker)
        phone=Phone()
        if root.is_symlink() or root.resolve()!=Path(phone.auth['root']):
            return dict(ok=True,disabled=True)
        return phone.run(root,req)
    finally:
        os.close(fd)

if __name__=='__main__':
    try:
        result=main(Path(sys.argv[1]),json.load(sys.stdin))
    except Failure as e: result=dict(ok=False,error=str(e))
    except snapshots.Conflict: result=dict(ok=False,error='编辑期间数据有变化，请刷新后重试。')
    except ssl.SSLCertVerificationError: result=dict(ok=False,error='无法验证站点证书，请检查站点证书链和 Python 信任证书。')
    except (OSError,http.client.HTTPException): result=dict(ok=False,error='暂时连不上手机站点，请稍后重试。')
    except Exception: result=dict(ok=False,error='资料校验未通过，已暂停同步并保留两端原稿。')
    print(json.dumps(result,ensure_ascii=False))
