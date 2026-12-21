# 采访台

- 用户要求安装时遵循 [INSTALL.md](INSTALL.md)，按用户的操作系统选择原生应用或本机浏览器版。只看演示时直接打开 [示例 PDF](docs/example.pdf)。
- 使用临时目录和 `examples/demo.py` 测试。不要把真实采访资料、联系方式、本机配置或登录信息放进仓库。展示用图片只能来自模拟选题。
- 修改后运行 `python3 -B skills/interview-desk/scripts/selftest.py`、`python3 -B -m unittest discover -s tests`。修改应用时在 Mac 上另运行 `bash app/build.sh --selftest`。安装器使用文件清单，增删运行文件时要同步检查 `tools/install.py`。
- 涉及跨端进度时，额外检查 desktop/test_launch.py、mobile/tests 和手机端的状态逻辑。手机配对和服务器地址必须由使用者自行配置，不要提交个人配置或真实站点地址。
- 复制、生成和发送是三个不同动作。验收期间不要联系任何人。
