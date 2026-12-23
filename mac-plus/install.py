"""Local installation only. All paths belong to the current Mac user."""
import base64
import hashlib
import json
import os
import platform
import plistlib
from pathlib import Path
import re
import shlex
import shutil
import stat
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
HOME = Path.home()
APP = HOME / "Applications/采访台增强版.app"
DATA = HOME / "Library/Application Support/InterviewDeskPlus"
PROJECTS = DATA / "采访工作"
XHS = DATA / "小红书助手"
SCRIPTS = APP / "Contents/Resources/scripts"
HOST = "org.interviewdesk.plus"
NATIVE = HOME / "Library/Application Support/Google/Chrome/NativeMessagingHosts" / (HOST+".json")
EXT = "nelapkofoniocmllkjocaagffbnnienj"
VERSION = "1.19.1"
ORIGIN = "chrome-extension://" + EXT + "/"

def check(yes, message):
    if not yes:
        raise ValueError(message)

def fresh(*paths):
    for path in paths:
        check(not os.path.lexists(path),f"目标已存在，未覆盖。请保留原件并检查 {path}")

def private(folder):
    st = folder.lstat()
    check(stat.S_ISDIR(st.st_mode) and st.st_uid==os.getuid() and not (st.st_mode & 0o077),
          "请核对增强版数据目录权限。")

def write(file, content, mode=0o600):
    with file.open("xb") as f:
        os.fchmod(f.fileno(),mode)
        f.write(content if isinstance(content,bytes) else content.encode())

def encode(obj):
    return json.dumps(obj,ensure_ascii=False,indent=2)+"\n"

def build(temp):
    target=temp/"采访台增强版.app"
    contents=target/"Contents"
    resources=contents/"Resources"
    binary=contents/"MacOS/InterviewDeskPlus"
    helper=contents/"Helpers/DeskSeal"
    binary.parent.mkdir(parents=True)
    helper.parent.mkdir()
    shutil.copytree(HERE/"Resources",resources,ignore=shutil.ignore_patterns(".DS_Store","__pycache__","*.pyc"))
    developer = Path("/Applications/Xcode.app/Contents/Developer")
    compiler=developer/"Toolchains/XcodeDefault.xctoolchain/usr/bin/swiftc"
    sdk=developer/"Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk"
    if not (compiler.is_file() and sdk.is_dir()):
        compiler=Path(subprocess.check_output(["/usr/bin/xcrun","--find","swiftc"],text=True).strip())
        sdk=Path(subprocess.check_output(["/usr/bin/xcrun","--sdk","macosx","--show-sdk-path"],text=True).strip())
    def swift(output,*names):
        subprocess.run([compiler,"-swift-version","5","-target",platform.machine()+"-apple-macosx13.0",
                        "-sdk",sdk,"-module-cache-path",temp/"swiftcache",
                        *(HERE/"Swift"/n for n in names),"-o",output],check=True)
    swift(binary,"main.swift","Recordings.swift","Connect.swift","ResearchBrowser.swift")
    swift(helper,"Seal.swift")
    swift(temp/"icon","icon.swift")
    (temp/"Desk.iconset").mkdir()
    subprocess.run([temp/"icon",temp/"Desk.iconset"],check=True)
    shutil.copyfile(temp/"Desk.icns",resources/"Desk.icns")
    info=dict(CFBundleIdentifier="org.interviewdesk.plus",CFBundleExecutable=binary.name,
              CFBundleName=target.stem,CFBundleDisplayName=target.stem,CFBundleIconFile="Desk.icns",
              CFBundleDevelopmentRegion="zh_CN",CFBundleInfoDictionaryVersion="6.0",
              CFBundlePackageType="APPL",CFBundleShortVersionString=VERSION,CFBundleVersion="1",
              LSMinimumSystemVersion="13.0",NSPrincipalClass="NSApplication",NSHighResolutionCapable=True,
              NSLocalNetworkUsageDescription="仅在你打开同一 Wi-Fi 访问时允许手机连接。",
              NSDocumentsFolderUsageDescription="访问你在本机选择的资料和同步文件夹。",
              DeskPython=sys.executable)
    write(contents/"Info.plist",plistlib.dumps(info))
    for item in (helper,target):
        subprocess.run(["/usr/bin/codesign","--force","--sign","-","--timestamp=none",item],check=True)
    subprocess.run(["/usr/bin/codesign","--verify","--deep","--strict",target],check=True)
    return target

def wrapper(file,script):
    write(file,'#!/bin/sh\numask 077\nexec '+shlex.quote(sys.executable)+' -I -B -S '+shlex.quote(str(script))+' "$@"\n',0o700)

def install():
    fresh(APP,DATA)
    print("正在本机编译增强版，请等待编译和签名校验完成。",flush=True)
    APP.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=APP.parent) as tmp:
        staged=build(Path(tmp))
        fresh(APP,DATA)
        DATA.mkdir(parents=True,mode=0o700)
        PROJECTS.mkdir(mode=0o700)
        write(DATA/"location.json",encode(dict(app=str(APP),root=str(PROJECTS),python=sys.executable)))
        wrapper(DATA/"watch",SCRIPTS/"watch_config.py")
        # copytree refuses any pre-existing name, including dangling symlinks.
        shutil.copytree(staged,APP)
    print("安装完成。请在访达中打开", APP)
    print("初始工作目录为空。选用小红书时，再双击「连接小红书.command」。")

def check_install():
    private(DATA)
    private(PROJECTS)
    check(not APP.is_symlink() and (APP/"Contents/MacOS/InterviewDeskPlus").is_file(), "请先安装增强版。")

def profile(raw):
    m=re.fullmatch(r"https://(?:www\.)?xiaohongshu\.com/user/profile/([a-fA-F0-9]{24})/?(?:[?#][^\s]*)?",raw.strip())
    check(m,"请复制 Chrome 里自己主页的完整 HTTPS 地址。不接受会话、笔记或短链。")
    return m.group(1).lower()

def validate_extension():
    manifest=json.loads((HERE/"Chrome/manifest.json").read_text())
    actual=hashlib.sha256(base64.b64decode(manifest["key"])).hexdigest()[:32].translate(
        str.maketrans("0123456789abcdef","abcdefghijklmnop"))
    check(actual==EXT and manifest["host_permissions"]==["https://www.xiaohongshu.com/*"] and
          set(manifest["permissions"])=={"scripting","nativeMessaging","alarms"} and
          manifest["background"]=={"service_worker":"worker.js"} and
          HOST in (HERE/"Chrome/worker.js").read_text() and EXT in (SCRIPTS/"xhs_transport.py").read_text(),
          "请使用与本机增强版匹配的原版扩展。")

def bind():
    check_install()
    fresh(NATIVE,XHS)
    validate_extension()
    print("仅在本机注册增强版与 Chrome 的连接。不读密码或 Cookie，不发送消息。")
    user=profile(input("粘贴本人小红书主页地址，建议去掉问号和后面的参数\n").strip())
    if input("核对本人主页账号尾号 "+user[-4:]+"，输入「确认」才保存并注册\n").strip()!="确认":
        return
    NATIVE.parent.mkdir(parents=True,exist_ok=True)
    check(NATIVE.parent.resolve()==NATIVE.parent and NATIVE.parent.stat().st_uid==os.getuid(),
          "请核对 Chrome 本机扩展配置目录。")
    fresh(NATIVE,XHS)
    XHS.mkdir(mode=0o700)
    chrome=XHS/"Chrome"
    chrome.mkdir(mode=0o700)
    for name in ("manifest.json","worker.js","page.js","public.js"):
        write(chrome/name,(HERE/"Chrome"/name).read_bytes())
    write(XHS/"account.txt",user+"\n")
    wrapper(XHS/"host", SCRIPTS/"xhs_transport.py")
    write(NATIVE,encode(dict(name=HOST,description="采访台增强版的小红书连接",
                            type="stdio",path=str(XHS/"host"),allowed_origins=[ORIGIN])))
    print("在 Chrome 扩展管理中自行启用开发者模式，加载已解压的扩展程序。请选择下方目录，勿选安装包目录。")
    print(chrome)
    print("扩展 ID 应为",EXT)

if __name__=="__main__":
    os.umask(0o077)
    try:
        check(sys.platform=="darwin" and int(platform.mac_ver()[0].split(".")[0])>=13 and sys.version_info>=(3,10),
              "需要 macOS 13 或以上及 Python 3.10 或以上。")
        if sys.argv[1:]==["install"]:
            install()
        elif sys.argv[1:]==["bind"]:
            bind()
        elif sys.argv[1:]==["schedule"]:
            check_install()
            subprocess.run([DATA/"watch","setup"],check=True)
        else:
            raise ValueError("可选操作为 install、bind、schedule。")
    except (ValueError,OSError,subprocess.CalledProcessError,KeyboardInterrupt,EOFError) as e:
        raise SystemExit(f"操作未完成。{e}") from None
