# 深度编辑与段落关联测试

在 Mac 上使用 Python 3.10 以上、Node.js 22 和 Playwright 的 Chromium。从仓库根目录运行以下命令，已有依赖时可跳过前四行。

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" --no-save playwright
"$deps/node_modules/.bin/playwright" install chromium
export NODE_PATH="$deps/node_modules"
node mac-plus/tests/test_edit_links_ui.cjs
node mac-plus/tests/test_recover_links_ui.cjs
node mac-plus/tests/test_mark_jump_ui.cjs
node mac-plus/tests/test_deep_replace_ui.cjs
```

四项测试默认读取 `mac-plus/Resources`。也可以在命令末尾加上 `.app` 的路径，用环境变量 `PYTHON` 指定解释器。安装依赖后，测试在离线浏览器和临时目录中使用虚构采访，检查编辑、重开、手动解除关联和旧版标点变更后的恢复。

跳转测试覆盖单击关联文字、多条来源选择、重开已关闭的文档和从稿件回到原文。也会检查拖选、点击空白和纯正文预览不会误跳，搜索、输入和撤销后仍保留手动高亮与下划线。

替换测试覆盖当前栏与跨栏替换、撤销、只读栏保护、批量删除确认、格式和批注保留、自动保存，以及窄窗口和叠放栏中的选区字数。
