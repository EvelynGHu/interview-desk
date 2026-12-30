# 给 Codex 的采访台安装手册

> **© 2026 EvelynGHu · 仅限个人非商业使用。** 机构、团队或商业使用须另行授权。详见[使用许可](LICENSE)。

先确认要在哪台设备上运行。已有文件夹时直接进入项目根目录。

- **Windows** 参照[桌面浏览器版手册](desktop/README.md)，检查 Python 3.10 或更新版本，双击 `Start-Interview-Desk.cmd`。无需 Swift 或额外的 Python 包。
- **Linux** 参照同一手册，运行 `sh start-desktop.sh`。
- **手机** 可在电脑顶栏「设备同步」选择[同一 Wi-Fi 扫码或我的网盘](connect/README.md)。Mac 原生版还可用「手机访问」[配对私人服务器](mobile/README.md)。已有配对和配置请保留。用户只要求安装时不要开启局域网访问、设置网盘或部署服务器。
- **Mac 增强版 1.47.0** 支持多栏对照、跨栏查找替换、选区字数统计、跨文档关联、摘录与出处、采访复盘、说话人分色、录音转写、纯手动模式和按任务选模型。需要 macOS 13 或更新版本、Python 3.10 或以上及 Swift 编译工具。请在仓库根目录运行 `bash mac-plus/安装采访台增强版.command`，详见[增强版安装与使用说明](mac-plus/README.md)。增强版的应用、工作目录和配置均独立。首次安装后不会导入原有选题。已有增强版时请保留原应用及数据，安装程序不会覆盖它们。
- **Mac 社区版** 可用本机浏览器版，或按下文安装社区版原生应用和 Skill。`bash install.sh --update` 只更新社区版。

Mac 增强版可在「工作模式」里选择 Claude Code 或 Codex 进行网页检索、深度研究和截图分析。使用 Claude Code 需在本机安装并登录，联网检索还需支持 WebSearch。Google 文档连接依赖 Codex。

跨平台桌面版和 Mac 社区版提供可选的「追问 AI」和「交给 Codex」，详见[助手使用说明](README.md#在受访者页追问-ai)。这两个版本的深度研究使用支持 `--image` 和 `--output-schema` 的 Codex CLI，快速问答也支持 Claude Code。原生 Mac 版可在应用里打开网页，桌面浏览器版可粘贴或上传截图。基本功能无需配置助手。验收时只用模拟资料，无需发起模型请求或开启同步。

下文在当前用户的 Mac 上安装社区版原生应用和配套 Skill，用临时目录里的模拟选题验收。已有采访资料不参与安装或测试。仅查看示例时直接打开 [示例 PDF](docs/example.pdf) 即可。

## 1. 准备源码和环境

在目标 Mac 本机操作。用户已提供文件夹时直接进入包含 `install.sh` 的目录。私有仓库需要已获授权的 GitHub 账号。也可以用用户提供的源码压缩包，解压到可写位置。不要让用户在对话中粘贴令牌。

```bash
git clone https://github.com/EvelynGHu/interview-desk.git
cd interview-desk
```

在项目根目录检查环境。已有文件夹时跳过上面的克隆步骤。

```bash
sw_vers -productVersion
uname -m
xcrun --sdk macosx --find swiftc
xcrun swiftc --version
python3 -B -c 'import sys, fcntl; assert sys.version_info >= (3,10); print(sys.executable)'
```

- 应用要求 macOS 13 或更新版本，按当前机器架构编译。建议使用 Swift 5.9 以上版本。如缺少编译器，参考 [Apple 命令行工具安装说明](https://developer.apple.com/documentation/xcode/installing-the-command-line-tools/)，运行 `xcode-select --install`，安装结束后复查。
- 使用 Python 3.10 或更新版本，无需安装第三方包。如果只有旧版，请先准备可用的 Python 3。下文的 `python3` 均指通过检查的解释器。
- 无需管理员权限。安装前确认用户要装的组件。只需 Skill 时可跳过 Swift 检查，仍需支持 `fcntl` 的 Python。原生应用需要 Mac，远程环境里编译成功也不能代表已经安装到用户电脑。

## 2. 安装

```bash
bash install.sh
```

脚本先在临时位置构建、自检和校验本地签名，成功后再安装。首次启动默认不会导入示例。

| 目标 | 命令或路径 |
| --- | --- |
| 只装应用 | `bash install.sh --app-only` |
| 只装 Skill | `bash install.sh --skill-only` |
| 应用 | `~/Applications/采访台.app` |
| Skill | `~/.agents/skills/interview-desk` |
| 默认数据 | `~/Library/Application Support/InterviewDeskCommunity/采访工作` |

若已有 `~/.codex/skills/interview-desk`，安装器会保留旧版并停止整套安装。需要新应用时可单独装应用，先确认旧 Skill 的数据目录再决定是否迁移。若有同名应用、未知来源或本地改动，不覆盖、不删除。报告具体路径及已完成的部分。

## 3. 在临时目录验收

整套安装完成后，在项目根目录执行以下命令。只装了其中一项时，跳过另一项的校验。仅装应用时，把 `scripts` 指向 `$HOME/Applications/采访台.app/Contents/Resources/scripts`。

```bash
set -e
codesign --verify --deep --strict "$HOME/Applications/采访台.app"
scripts="$HOME/.agents/skills/interview-desk/scripts"
demo_root="$(mktemp -d)"
python3 -B examples/demo.py "$demo_root"
python3 -B "$scripts/harness.py" "$demo_root" > "$demo_root/plan.json" <<'JSON'
{"op":"plan","project":"动物保护立法（模拟采访）"}
JSON
python3 -B - "$demo_root/plan.json" <<'PY'
import json, sys
from pathlib import Path
plan = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
people = {p["id"]: p["label"] for p in plan["people"]}
assert plan["ok"] and len(people) == 7
assert people["demo01"] == "待给访纲" and people["demo02"] == "待约访"
print("通过，模拟选题有 7 个角色，访纲与邀约进度正确。")
PY
```

若用户希望看界面，在同一终端启动临时选题，先确认没有正在运行的同名应用。测试结束后退出这次启动的应用。下次从访达打开时会回到默认工作目录。

```bash
INTERVIEW_DESK_ROOT="$demo_root" "$HOME/Applications/采访台.app/Contents/MacOS/InterviewDesk"
```

日常使用时从访达打开「个人文件夹 → 应用程序 → 采访台」。在 Codex 新会话里输入 `$interview-desk`，确认能找到 Skill。未显示时重启 Codex，再检查 [Skill 安装位置](https://learn.chatgpt.com/docs/build-skills)。向用户报告应用路径、Skill 是否识别、测试结果和未验证项目。未实际打开的界面或未连接的外部服务不要写成已验证。

## 4. 可选功能

- **用模拟选题检查新版**。添加联系人时新建分类，改名后检查筛选。删除分类应保留联系人。改写资料库的一段正文并加高亮，保存后从人名返回个人页核对。拖动便利贴、收起后重开，检查位置和文字。请勿用真实采访材料验收。
- **调用助手**。确认用户选择的 `codex` 或 `claude` 命令可用且已登录。应用会启动单独任务，不继承其他聊天窗口的记录。在「追问 AI」可点「查看提交内容」，核对所选资料和最近的问答节选。
- **设备同步**。先确认用户选择的[网盘或同一 Wi-Fi 方式](connect/README.md)，并说明手机可读写的资料范围。网盘同步文件夹应与明文工作目录分开。若使用原有[私人服务器](mobile/README.md)，不要重新初始化或替换凭据。
- **指定路径**。如访达找不到解释器，在终端用 `export INTERVIEW_DESK_PYTHON="$(command -v python3)"`，再从同一终端运行应用的可执行文件。助手程序可分别用 `INTERVIEW_DESK_CODEX`、`INTERVIEW_DESK_CLAUDE` 指定绝对路径。访达启动的应用不一定继承终端设置。自定义数据目录时，给应用和 Skill 指定相同的 `INTERVIEW_DESK_ROOT` 绝对路径。
- **本机 MCP**。只在用户要求时配置。使用 stdio，限定到允许访问的选题。客户端可查看待办、读取指定对外稿和提交待审核建议。以下是临时示例的启动命令，运行后会等待客户端输入。

```bash
python3 -B "$HOME/.agents/skills/interview-desk/scripts/interview_mcp.py" \
  --root "$demo_root" --project "动物保护立法（模拟采访）"
```

## 5. 更新与移除

重复运行默认安装命令会保留已有受管版本。升级前退出应用，取得新版源码，再运行 `bash install.sh --update`。可以同时指定单个组件。安装器仅更新有收据且未被改动的安装，旧版本和收据保存在 `~/Library/Application Support/InterviewDeskCommunity/Installer/backups/`。

用户要求移除时，先确认目标为本安装器创建的应用和 Skill，只移除指定组件。采访工作目录单独保留。不要删除整个 Application Support 目录，不要关闭系统安全检查。
