# 在本机浏览器使用采访台

Windows、Linux 和 macOS 都可以运行。需要 Python 3.10 或更新版本和新版浏览器。无需安装额外的 Python 包、注册账号或配置 AI 服务。

## 打开与退出

1. 下载项目并完整解压，保留 `app`、`skills`、`desktop` 等目录的相对位置。
2. **Windows** 双击根目录的 `Start-Interview-Desk.cmd`。若提示找不到 Python，请从 [Python 官网](https://www.python.org/downloads/windows/) 安装 Python 3.10 或更新版本，启用 Python 启动器或将 Python 加入 PATH，再试一次。
3. **Linux 或 macOS** 在解压后的项目根目录打开终端，运行 `sh start-desktop.sh`。Mac 用户也可使用[原生应用](../INSTALL.md)。
4. 浏览器打开后点「新选题」。使用期间保留启动窗口。看到「已存到本机」后关闭标签页，在启动窗口按 Ctrl+C 退出。下次按同样方式启动即可继续。

如果浏览器没有自动打开，先按 Ctrl+C 停止。在项目根目录用 PowerShell 运行 `.\Start-Interview-Desk.cmd --manual`，Linux 或 Mac 使用 `sh start-desktop.sh --manual`。在本机浏览器输入启动窗口显示的地址，再按提示输入一次性启动码。请勿分享启动码。不要直接双击 `app/web/index.html`。

## 资料在哪里

| 系统 | 默认目录 |
| --- | --- |
| Windows | `%LOCALAPPDATA%\InterviewDeskCommunity\采访工作` |
| Linux | `~/.local/share/InterviewDeskCommunity/采访工作` |
| macOS | `~/Library/Application Support/InterviewDeskCommunity/采访工作`，与社区版原生应用共用 |

每个选题分一个文件夹。记录保存在本机的 Markdown 和 JSON 文件中，未额外加密。退出程序后可备份整个目录。Windows 中的 `.desk.lock` 用来协调多个窗口的读写，请保留。建议同一时间只在一个窗口改同一份文字。

启动前可设置 `INTERVIEW_DESK_ROOT` 指向另一个本机文件夹的绝对路径。用 `INTERVIEW_DESK_PYTHON` 可指定 Python 可执行文件的完整路径。

## 访问范围

- 只监听本机 `127.0.0.1` 的随机端口。每次启动都会更换凭据。页面保留在当前浏览器标签页，复制地址到其他设备无法使用。
- 浏览器版支持名单、选题卡、约访话术、访纲、资料、采访记录、私人笔记和进度。它不调用 AI、不同步到手机，也不会代发消息。点击资料中的公开 HTTPS 链接会在新标签页访问相应网站。
- 如果浏览器不允许写入剪贴板，请选中文字后手动复制。保存失败时先保留未存的文字，再刷新核对。

## 本机自检

在项目根目录运行 `py -3 -I -B -S -X utf8 desktop/test_launch.py`。Linux、macOS 将开头的 `py -3` 换为 `python3`。测试只用临时目录和模拟资料，不打开浏览器。
