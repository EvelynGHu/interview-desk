import Cocoa
import WebKit
import Foundation

typealias Payload = [String: Any]

func failure(_ message: String) -> Payload {
    ["ok": false, "error": message]
}

final class ActiveCall: @unchecked Sendable {
    private let lock = NSLock()
    private var child: Process?
    private var cancelled = false
    func attach(_ process: Process) {
        lock.lock()
        defer { lock.unlock() }
        child = process
        if cancelled && process.isRunning { process.terminate() }
    }
    func cancel() {
        lock.lock()
        defer { lock.unlock() }
        cancelled = true
        if let process = child, process.isRunning { process.terminate() }
    }
}

/// The app never takes a filesystem path or an executable from web content.
struct DeskRunner {
    let script: URL
    let projects: URL
    private static let processEnvironment = ProcessInfo.processInfo.environment
    private static let home = FileManager.default.homeDirectoryForCurrentUser
    private static let searchPath: [String] = {
        let userPath = (processEnvironment["PATH"] ?? "").split(separator: ":")
            .map(String.init).filter { $0.hasPrefix("/") && $0 != "/usr/bin" }
        return ["/opt/homebrew/bin", "/usr/local/bin",
                "/Library/Frameworks/Python.framework/Versions/Current/bin"]
            + userPath + ["/usr/bin", "/bin", "/usr/sbin", "/sbin"]
    }()

    // Finder and a shell can have different PATH values. Probe the Python runtime only once.
    fileprivate static let python: URL? = {
        let override = processEnvironment["INTERVIEW_DESK_PYTHON"]
        let paths = override.map { [$0] } ?? searchPath.map { $0 + "/python3" }
        var checked = Set<String>()
        for path in paths where path.hasPrefix("/") && checked.insert(path).inserted {
            guard FileManager.default.isExecutableFile(atPath: path) else { continue }
            let test = Process()
            test.executableURL = URL(fileURLWithPath: path)
            test.currentDirectoryURL = URL(fileURLWithPath: "/", isDirectory: true)
            test.standardInput = FileHandle.nullDevice
            test.standardOutput = FileHandle.nullDevice
            test.standardError = FileHandle.nullDevice
            test.arguments = ["-I", "-S", "-B", "-c",
                              "import sys, fcntl; sys.exit(sys.version_info < (3, 10))"]
            do {
                try test.run()
                test.waitUntilExit()
                if test.terminationStatus == 0 { return test.executableURL }
            } catch { continue }
        }
        return nil
    }()

    static func installed(in bundle: Bundle) throws -> DeskRunner {
        let script = bundle.resourceURL!.appendingPathComponent("scripts/harness.py")
        let projects: URL
        if let custom = processEnvironment["INTERVIEW_DESK_ROOT"] {
            guard custom.hasPrefix("/"), custom != "/" else {
                throw NSError(domain: "org.interviewdesk.local", code: 1, userInfo: [
                    NSLocalizedDescriptionKey: "INTERVIEW_DESK_ROOT 需要一个可写目录的绝对路径。"
                ])
            }
            projects = URL(fileURLWithPath: custom, isDirectory: true).standardizedFileURL
        } else {
            projects = home.appendingPathComponent(
                "Library/Application Support/InterviewDeskCommunity/采访工作", isDirectory: true)
        }
        try FileManager.default.createDirectory(at: projects, withIntermediateDirectories: true,
                                               attributes: [.posixPermissions: 0o700])
        return DeskRunner(script: script, projects: projects)
    }

    // Forward only settings used by the app and the assistant launchers.
    private static let childEnvironment: [String: String] = {
        var env = ["HOME": home.path, "PATH": searchPath.joined(separator: ":"),
                   "TMPDIR": FileManager.default.temporaryDirectory.path,
                   "PYTHONUTF8": "1", "PYTHONNOUSERSITE": "1"]
        for key in ["INTERVIEW_DESK_CODEX", "INTERVIEW_DESK_CLAUDE"] {
            env[key] = processEnvironment[key]
        }
        return env
    }()

    /// Runs on a serial background queue so updates retain the order of the user's clicks.
    func call(_ input: Data, task: ActiveCall? = nil, phone: Bool = false) -> Payload {
        let program = phone ? script.deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("phone/sync.py")
            : (task == nil ? script : script.deletingLastPathComponent().appendingPathComponent("assistant.py"))
        let fm = FileManager.default
        guard let python = Self.python else {
            return failure("请安装 Python 3.10 或更高版本，或用 INTERVIEW_DESK_PYTHON 指定可执行文件的绝对路径。")
        }
        guard fm.isReadableFile(atPath: program.path) else {
            return failure("找不到采访台的本地工具。请先让 Codex 检查采访工作台的安装。")
        }
        let child = Process()
        child.executableURL = python
        child.arguments = (phone ? ["-I"] : []) + ["-B", "-S", program.path] + (task == nil ? [projects.path] : [])
        child.environment = Self.childEnvironment
        child.currentDirectoryURL = script.deletingLastPathComponent()
        let source = Pipe(), sink = Pipe()
        child.standardInput = source
        child.standardOutput = sink
        child.standardError = FileHandle.nullDevice
        do {
            try child.run()
            task?.attach(child)
        } catch {
            return failure("无法启动本地采访工具，请检查运行环境。")
        }
        let deadline = DispatchWorkItem { [weak child] in
            if let child, child.isRunning { child.terminate() }
        }
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + (phone ? 52 : (task == nil ? 30 : 570)), execute: deadline)
        defer {
            deadline.cancel()
            try? source.fileHandleForWriting.close()
            try? sink.fileHandleForReading.close()
        }
        do {
            try source.fileHandleForWriting.write(contentsOf: input)
            try source.fileHandleForWriting.close()
            let data = try sink.fileHandleForReading.readToEnd() ?? Data()
            child.waitUntilExit()
            guard let answer = try? JSONSerialization.jsonObject(with: data) as? Payload,
                  child.terminationStatus == 0 || answer["ok"] as? Bool == false else {
                return failure("未能确认操作结果。请刷新查看原记录，再决定是否重试。")
            }
            return answer
        } catch {
            if child.isRunning { child.terminate() }
            return failure("与本地采访工具的连接已中断。请先核对本次操作是否生效。")
        }
    }
}

func externalURL(_ raw: String) -> URL? {
    guard let url = URL(string: raw), url.scheme?.lowercased() == "https",
          url.user == nil, url.password == nil,
          let host = url.host?.lowercased(), host.contains("."), !host.hasSuffix(".local"),
          !host.hasSuffix(".localhost"), !host.contains(":"), host.contains(where: { $0.isLetter })
    else { return nil }
    return url
}

@MainActor
final class DeskBridge: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    private let entry: URL
    private let runner: DeskRunner
    private(set) var hasUnsavedChanges = false
    private var activeCall: ActiveCall?
    private var reader: ResearchBrowser?
    func cancelBrowser() { reader?.cancelReading() }
    func cancelAsk() { activeCall?.cancel() }
    private let queue = DispatchQueue(label: "com.interviewdesk.operations", qos: .userInitiated)
    private let connection = ConnectSession()
    private let appearance = AppearanceStore(app: "InterviewDeskCommunity")
    private let connectionQueue = DispatchQueue(label: "com.interviewdesk.connect", qos: .utility)
    private let phoneQueue = DispatchQueue(label: "com.interviewdesk.phone", qos: .utility)
    init(entry: URL, runner: DeskRunner) {
        self.entry = entry.standardizedFileURL
        self.runner = runner
    }

    private func trusted(_ url: URL?) -> Bool {
        guard let url, url.isFileURL else { return false }
        return url.standardizedFileURL.path == entry.path
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor (Any?, String?) -> Void) {
        guard message.name == "desk", message.frameInfo.isMainFrame,
              trusted(message.webView?.url ?? message.frameInfo.request.url),
              let payload = message.body as? Payload, let op = payload["op"] as? String else {
            replyHandler(failure("无法识别采访台的请求。"), nil)
            return
        }
        if op == "appearance" || op == "stickyLayout" {
            queue.async { [appearance] in
                let result = appearance.call(payload)
                DispatchQueue.main.async { replyHandler(result, nil) }
            }
            return
        }
        if op == "dirty" {
            hasUnsavedChanges = payload["value"] as? Bool ?? true
            replyHandler(["ok": true], nil)
            return
        }
        if op == "copy" {
            guard let text = payload["text"] as? String, !text.isEmpty else {
                replyHandler(failure("没有可复制的内容。"), nil)
                return
            }
            let board = NSPasteboard.general
            board.clearContents()
            let outcome: Payload = board.setString(text, forType: .string)
                ? ["ok": true] : failure("无法写入剪贴板，请手动复制。")
            replyHandler(outcome, nil)
            return
        }
        if op == "browse" {
            guard let raw = payload["url"] as? String, raw.utf8.count <= 8192,
                  let link = URL(string: raw), ResearchBrowser.allowed(link) else {
                replyHandler(failure("请填写公开网站的完整 HTTPS 链接。"), nil)
                return
            }
            guard let window = message.webView?.window, reader == nil, window.attachedSheet == nil else {
                replyHandler(failure("请先关闭已打开的面板，再浏览资料。"), nil)
                return
            }
            let session = ResearchBrowser()
            reader = session
            session.present(link, in: window) { [weak self] pages in
                self?.reader = nil
                replyHandler(["ok": true, "pages": pages] as Payload, nil)
            }
            return
        }
        if op == "open" {
            guard let raw = payload["url"] as? String, let link = externalURL(raw) else {
                replyHandler(failure("请使用完整的 HTTPS 网页链接。"), nil)
                return
            }
            let outcome: Payload = NSWorkspace.shared.open(link)
                ? ["ok": true] : failure("无法打开链接，请检查默认浏览器。")
            replyHandler(outcome, nil)
            return
        }
        guard JSONSerialization.isValidJSONObject(payload),
              let input = try? JSONSerialization.data(withJSONObject: payload) else {
            replyHandler(failure("请检查输入内容，再试一次。"), nil)
            return
        }
        if op == "cancelAsk" {
            cancelAsk()
            replyHandler(["ok":true], nil)
            return
        }
        if op == "connect" {
            if payload["action"] as? String == "chooseFolder" {
                let picker = NSOpenPanel()
                picker.title = "选择网盘中的专用同步文件夹"
                picker.canChooseDirectories = true
                picker.canChooseFiles = false
                picker.canCreateDirectories = true
                picker.allowsMultipleSelection = false
                let selected = picker.runModal() == .OK ? picker.url?.path : nil
                replyHandler(["ok": true, "folder": selected ?? ""] as Payload, nil)
            } else {
                connectionQueue.async { [connection, runner] in
                    let result = connection.call(input, python: DeskRunner.python, projects: runner.projects)
                    DispatchQueue.main.async { replyHandler(result, nil) }
                }
            }
            return
        }
        if op == "phone" {
            phoneQueue.async { [runner] in
                let outcome = runner.call(input, phone: true)
                DispatchQueue.main.async { replyHandler(outcome,nil) }
            }
            return
        }
        if op == "ask" {
            guard activeCall == nil else { replyHandler(failure("上一条请求仍在处理，请稍后再试。"), nil); return }
            let task = ActiveCall()
            activeCall = task
            DispatchQueue.global(qos:.userInitiated).async { [runner] in
                let response = runner.call(input, task:task)
                DispatchQueue.main.async { [weak self] in
                    self?.activeCall = nil
                    replyHandler(response,nil)
                }
            }
            return
        }
        queue.async { [runner] in
            let result = runner.call(input)
            DispatchQueue.main.async { replyHandler(result, nil) }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        if trusted(action.request.url), action.targetFrame?.isMainFrame == true {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated,
               action.sourceFrame.isMainFrame, trusted(webView.url),
               let raw = action.request.url?.absoluteString, let link = externalURL(raw) {
                NSWorkspace.shared.open(link)
            }
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        cancelAsk()
        cancelBrowser()
        hasUnsavedChanges = false
        webView.reload()
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        guard let window = webView.window, frame.isMainFrame, trusted(webView.url),
              !parameters.allowsDirectories else { completionHandler(nil); return }
        AppearanceStore.chooseImage(in: window, multiple: parameters.allowsMultipleSelection, completion: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
        guard let window = webView.window, frame.isMainFrame, trusted(webView.url) else {
            completionHandler()
            return
        }
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "知道了")
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        guard let window = webView.window, frame.isMainFrame, trusted(webView.url) else {
            completionHandler(false)
            return
        }
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "确认")
        alert.addButton(withTitle: "取消").keyEquivalent = "\u{1b}"
        alert.beginSheetModal(for: window) { response in completionHandler(response == .alertFirstButtonReturn) }
    }
}

@MainActor
final class DeskApp: NSObject, NSApplicationDelegate, NSWindowDelegate {
    var window: NSWindow!
    var bridge: DeskBridge!
    private var closing = false
    func applicationDidFinishLaunching(_ notification: Notification) {
        installMenus()
        guard let entry = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web")
        else {
            let alert = NSAlert()
            alert.messageText = "采访台缺少界面文件，请让 Codex 重新打包。"
            alert.runModal()
            NSApp.terminate(nil)
            return
        }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        do {
            bridge = DeskBridge(entry: entry, runner: try .installed(in: .main))
        } catch {
            let alert = NSAlert()
            alert.messageText = "无法打开采访台的本机数据目录"
            alert.informativeText = error.localizedDescription
            alert.runModal()
            NSApp.terminate(nil)
            return
        }
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "desk")
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = bridge
        web.uiDelegate = bridge
        web.underPageBackgroundColor = NSColor(red: 0.975, green: 0.972, blue: 0.95, alpha: 1)
        web.allowsBackForwardNavigationGestures = false
        let area = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1260, height: 870)
        let width = min(1210, max(min(930, area.width), area.width - 44))
        let height = min(800, max(min(630, area.height - 38), area.height - 76))
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.contentMinSize = NSSize(width: min(930, width), height: min(630, height))
        window.contentView = web
        window.delegate = self
        window.title = "采访台"
        window.isReleasedWhenClosed = false
        window.tabbingMode = .disallowed
        window.center()
        window.setFrameAutosaveName("InterviewDeskWindow")
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
        web.loadFileURL(entry, allowingReadAccessTo: entry.deletingLastPathComponent())
    }

    func applicationWillTerminate(_ notification: Notification) {
        bridge?.cancelAsk()
        bridge?.cancelBrowser()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    private func canClose() -> Bool {
        guard !closing, bridge?.hasUnsavedChanges == true else { return true }
        let alert = NSAlert()
        alert.messageText = "还有内容没有保存。"
        alert.informativeText = "现在关闭会丢失这次修改。"
        alert.addButton(withTitle: "继续编辑").keyEquivalent = "\u{1b}"
        alert.addButton(withTitle: "放弃修改并关闭").hasDestructiveAction = true
        closing = alert.runModal() == .alertSecondButtonReturn
        return closing
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool { canClose() }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        canClose() ? .terminateNow : .terminateCancel
    }

    func installMenus() {
        let bar = NSMenu()
        func group(_ title: String) -> NSMenu {
            let entry = NSMenuItem()
            let menu = NSMenu(title: title)
            bar.addItem(entry)
            entry.submenu = menu
            return menu
        }
        let app = group("采访台")
        app.addItem(withTitle: "关于采访台", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "隐藏采访台", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "退出采访台", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = group("编辑")
        edit.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        edit.addItem(.separator())
        edit.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "复制", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        let windowMenu = group("窗口")
        windowMenu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windowMenu.addItem(withTitle: "关闭", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        NSApp.windowsMenu = windowMenu
        NSApp.mainMenu = bar
    }
}

signal(SIGPIPE, SIG_IGN)
#if BRIDGE_TEST
precondition(ResearchBrowser.source(URL(string: "https://news.example.org/articles/1?token=test#access")) ==
             "https://news.example.org/articles/1")
for blockedURL in ["file:///tmp", "http://news.example.org/", "https://user@news.example.org/",
                   "https://127.0.0.1/", "https://0x7f.1/", "https://[::1]/", "https://desk.local/"] {
    precondition(!ResearchBrowser.allowed(URL(string: blockedURL)))
}
// The self-test must never select the live data directory.
guard CommandLine.arguments.count == 3,
      let bundle = Bundle(url: URL(fileURLWithPath: CommandLine.arguments[1])),
      ProcessInfo.processInfo.environment["INTERVIEW_DESK_ROOT"] == CommandLine.arguments[2]
else { fatalError("自检需要隔离的临时项目目录。") }
let runner = try DeskRunner.installed(in: bundle)
AppearanceStore.selfTest(in: runner.projects.deletingLastPathComponent())
func testCall(_ request: Payload) throws -> Payload {
    let result = runner.call(try JSONSerialization.data(withJSONObject: request))
    guard result["ok"] as? Bool == true else {
        throw NSError(domain: "org.interviewdesk.local", code: 2, userInfo: [
            NSLocalizedDescriptionKey: result["error"] as? String ?? "采访台自检无法完成。"
        ])
    }
    return result
}
do {
    let empty = try testCall(["op": "state"])
    precondition((empty["projects"] as? [String])?.isEmpty == true)
    let title = "演示项目"
    var state = try testCall(["op": "new", "project": title, "card": "# 演示选题"])
    state = try testCall(["op": "add", "project": title, "rev": state["rev"]!,
                          "name": "示例受访者"])
    let sample = String(repeating: "采访资料 🌿", count: 9000)
    state = try testCall(["op": "write", "project": title, "rev": state["rev"]!,
                          "id": state["added"]!, "tab": "invite", "body": sample])
    let stored = try testCall(["op": "state", "project": title])
    let people = stored["people"] as? [Payload]
    let draft = people?.first?["drafts"] as? [String: String]
    precondition(draft?["invite"] == sample)
    let blocked = runner.call(Data(#"{"op":"send"}"#.utf8))
    precondition(blocked["ok"] as? Bool == false)
    // An invalid provider exercises the assistant bridge without contacting any provider.
    let request = Data(#"{"op":"ask","provider":"invalid","prompt":"演示"}"#.utf8)
    let answer = runner.call(request, task: ActiveCall())
    precondition(answer["ok"] as? Bool == false && answer["error"] is String)
    precondition(externalURL("https://example.org/article") != nil)
    precondition(externalURL("javascript:void(0)") == nil && externalURL("file:///") == nil)
    let connections = ConnectSession(resources: bundle.resourceURL!)
    let drive = runner.projects.deletingLastPathComponent().appendingPathComponent("Demo Folder")
    try FileManager.default.createDirectory(at: drive, withIntermediateDirectories: true)
    for op in ["cloudStatus", "cloudSet", "cloudRead"] {
        let input = try JSONSerialization.data(withJSONObject: ["action": op, "folder": drive.path])
        let reply = connections.call(input, python: DeskRunner.python, projects: runner.projects)
        precondition(reply["ok"] as? Bool == true)
        if op == "cloudRead" {
            let local = reply["local"] as? Payload
            precondition((local?["projects"] as? [Payload])?.count == 1)
            let driveContents = try FileManager.default.contentsOfDirectory(atPath: drive.path)
            precondition(driveContents.isEmpty)
        }
    }
    print("PASS device bridge uses an isolated drive without auto-publishing")
    print("PASS embedded Python bridge, isolated project, UTF-8, saved drafts, invalid requests and URLs")
} catch {
    FileHandle.standardError.write(Data(("自检失败。" + error.localizedDescription + "\n").utf8))
    exit(1)
}
#else
MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = DeskApp()
    app.setActivationPolicy(.regular)
    app.delegate = delegate
    withExtendedLifetime(delegate) { app.run() }
}
#endif
