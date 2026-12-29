import Cocoa
import Security
import LocalAuthentication
import WebKit
import Foundation

typealias Payload = [String: Any]

func failure(_ message: String) -> Payload {
    ["ok": false, "error": message]
}

// Provider, model and key are resolved natively on each confirmed request.
// The web view sees only the public model ID and the connection status.
enum DomesticProvider: String, CaseIterable {
    case deepseek, kimi, doubao, qwen
    var name: String {
        switch self {
        case .deepseek: return "DeepSeek"
        case .kimi: return "Kimi"
        case .doubao: return "豆包"
        case .qwen: return "通义千问"
        }
    }
    var defaultModel: String {
        switch self {
        case .deepseek: return "deepseek-flash"
        case .kimi: return "kimi-k3.1-pro"
        case .doubao: return "doubao-seed-2-2-turbo-261215"
        case .qwen: return "qwen-plus"
        }
    }
    func validModel(_ id: String) -> Bool {
        // Reject URLs, paths, pasted credentials and parameters in the model field.
        guard (2...128).contains(id.utf8.count),
              id.range(of: #"^[a-zA-Z0-9._-]+$"#, options:.regularExpression) != nil else { return false }
        let value = id.lowercased()
        switch self {
        case .deepseek: return value.hasPrefix("deepseek-")
        case .kimi: return value.hasPrefix("kimi-") || value.hasPrefix("moonshot-")
        case .doubao: return value.hasPrefix("doubao-") || value.hasPrefix("ep-")
        case .qwen: return value.hasPrefix("qwen")
        }
    }
    private var keyQuery: Payload {
        // Preserve the installed app's original DeepSeek Keychain service and account.
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:(Bundle.main.bundleIdentifier ?? "InterviewDeskPlus") + ".public." + rawValue,
         kSecAttrAccount as String:self == .deepseek ? "deepseek-flash" : rawValue]
    }
    private func model(in attributes: Payload) -> String? {
        if let bytes = attributes[kSecAttrGeneric as String] as? Data {
            guard let value = String(data:bytes,encoding:.utf8), validModel(value) else { return nil }
            return value
        }
        return defaultModel
    }
    private func status() -> Payload {
        var q = keyQuery
        q[kSecReturnAttributes as String] = true
        let context = LAContext()
        context.interactionNotAllowed = true
        q[kSecUseAuthenticationContext as String] = context
        var result: CFTypeRef?
        let code = SecItemCopyMatching(q as CFDictionary, &result)
        let configured = code == errSecSuccess || code == errSecInteractionNotAllowed
        return ["ok":true, "configured":configured, "model":model(in:result as? Payload ?? [:]) ?? defaultModel]
    }
    func credentials() -> [String:String]? {
        var q = keyQuery
        q[kSecReturnData as String] = true
        q[kSecReturnAttributes as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess,
              let attributes = result as? Payload, let id = model(in:attributes),
              let data = attributes[kSecValueData as String] as? Data,
              let key = String(data:data,encoding:.utf8), !key.isEmpty else { return nil }
        return ["provider":rawValue,"model":id,"token":key]
    }
    @MainActor func configure(_ action: String) -> Payload {
        let original = status()
        if action == "status" { return original }
        guard action == "save" || action == "remove" else { return failure("无法识别设置。") }
        let hasKey = original["configured"] as? Bool == true
        let removing = action == "remove"
        let panel = NSAlert()
        panel.messageText = removing ? "移除\(name)密钥？" : "设置\(name)"
        let hint = self == .doubao ? "使用火山方舟北京区密钥。模型 ID 也可改为 ep- 开头的接入点 ID。" :
            self == .qwen ? "使用阿里云百炼北京地域密钥。" :
            self == .kimi ? "使用月之暗面国内开放平台密钥。" : "使用 DeepSeek 开放平台密钥。"
        panel.informativeText = removing ? "只移除这台 Mac 上的密钥和模型选择，已有采访资料会保留。" :
            hint + "密钥和模型 ID 保存在本机钥匙串，保存时不发请求。提交文字后按你的 API 账户计费。"
        let token = NSSecureTextField(frame:.zero)
        let modelField = NSTextField(frame:.zero)
        defer { token.stringValue = "" }
        if !removing {
            let stack = NSStackView(frame:NSRect(x:0,y:0,width:348,height:80))
            stack.orientation = .vertical
            stack.alignment = .leading
            stack.spacing = 6
            token.placeholderString = hasKey ? "API Key（留空沿用现有密钥）" : "API Key"
            token.setAccessibilityLabel("API Key")
            modelField.setAccessibilityLabel("模型 ID")
            modelField.placeholderString = defaultModel
            modelField.stringValue = original["model"] as? String ?? defaultModel
            token.nextKeyView = modelField
            for field in [token as NSTextField, modelField] {
                field.widthAnchor.constraint(equalToConstant:348).isActive = true
            }
            stack.addArrangedSubview(token)
            stack.addArrangedSubview(NSTextField(labelWithString:self == .doubao ? "模型 ID 或接入点 ID" : "模型 ID"))
            stack.addArrangedSubview(modelField)
            panel.accessoryView = stack
            panel.window.initialFirstResponder = token
        }
        panel.addButton(withTitle:removing ? "移除" : "保存到钥匙串")
        panel.addButton(withTitle:"取消").keyEquivalent = "\u{1b}"
        guard panel.runModal() == .alertFirstButtonReturn else { return original }
        var q = keyQuery
        if removing {
            let code = SecItemDelete(q as CFDictionary)
            guard code == errSecSuccess || code == errSecItemNotFound else { return failure("未能移除密钥，请检查本机钥匙串。") }
            return ["ok":true,"configured":false,"model":defaultModel]
        }
        let value = token.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
        let id = modelField.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
        guard validModel(id), id != value else { return failure("请填写\(name)支持的模型 ID，不要在模型栏填写密钥或网址。") }
        var fields: Payload = [kSecAttrGeneric as String:Data(id.utf8)]
        if !value.isEmpty || !hasKey {
            guard (12...512).contains(value.utf8.count), value.utf8.allSatisfy({$0>32 && $0<127}) else { return failure("请检查 API 密钥格式。") }
            fields[kSecValueData as String] = Data(value.utf8)
        }
        var code = SecItemUpdate(q as CFDictionary,fields as CFDictionary)
        if code == errSecItemNotFound && !value.isEmpty {
            q.merge(fields) { _,new in new }
            q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            code = SecItemAdd(q as CFDictionary,nil)
        }
        guard code == errSecSuccess else { return failure("未能更新钥匙串，原设置可能未改变。") }
        return ["ok":true,"configured":true,"model":id]
    }
    static func from(_ p: Payload) -> DomesticProvider? {
        if p["provider"] == nil { return .deepseek }
        return DomesticProvider(rawValue:p["provider"] as? String ?? "")
    }
    static func approved(_ p: Payload) -> DomesticProvider? {
        guard Set(p.keys).isSubset(of:["op","provider","job","prompt","confirm"]),
              p["op"] as? String == "publicAI", (p["confirm"] as? NSNumber) === kCFBooleanTrue,
              let job = p["job"] as? String,
              ["rank","draft","invite","outline","rewrite","chat","analysis"].contains(job),
              p["provider"] != nil || ["rank","draft","invite"].contains(job),
              let prompt = p["prompt"] as? String, !prompt.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
              prompt.utf8.count <= 400000 else { return nil }
        return from(p)
    }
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

    var python: URL {
        let path = Bundle.main.object(forInfoDictionaryKey: "DeskPython") as? String
        return URL(fileURLWithPath: path ?? "/dev/null")
    }

    static func installed(in bundle: Bundle) -> DeskRunner {
        let fm = FileManager.default
        let script = bundle.bundleURL.appendingPathComponent("Contents/Resources/scripts/harness.py")
        let directory = fm.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/InterviewDeskPlus/采访工作", isDirectory: true)
        return DeskRunner(script: script, projects: directory)
    }

    /// Runs on a serial background queue so updates retain the order of the user's clicks.
    func call(_ input: Data, task: ActiveCall? = nil, phone: Bool = false, chrome: Bool = false, docs: Bool = false, recording: Bool = false, domestic: Bool = false) -> Payload {
        let program = domestic ? script.deletingLastPathComponent().appendingPathComponent("domestic.py") : recording ? script.deletingLastPathComponent().appendingPathComponent("recordings.py") : docs ? script.deletingLastPathComponent().appendingPathComponent("google_docs.py") : phone ? Bundle.main.bundleURL.appendingPathComponent("Contents/Resources/phone/sync.py")
            : (task == nil ? script : script.deletingLastPathComponent().appendingPathComponent("assistant.py"))
        let fm = FileManager.default
        guard fm.isExecutableFile(atPath: python.path) else {
            return failure("找不到安装时使用的 Python 3.10 或以上版本，请检查原有安装。")
        }
        guard fm.isReadableFile(atPath: program.path) else {
            return failure("找不到采访台的本地工具。请先让 Codex 检查采访工作台的安装。")
        }
        let child = Process()
        child.executableURL = python
        child.arguments = domestic ? ["-I", "-B", "-S", program.path] : (phone || docs || recording) ? ["-I", "-B", "-S", program.path, projects.path] :
            (task == nil ? ["-B", program.path, projects.path] : ["-B", program.path])
        child.environment = [
            "HOME": fm.homeDirectoryForCurrentUser.path,
            "PATH": "/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin",
            "TMPDIR": fm.temporaryDirectory.path,
            "PYTHONUTF8": "1", "PYTHONNOUSERSITE": "1"
        ]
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
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + (recording ? (task == nil ? 30 : 86400) : docs ? 150 : phone ? 52 : (task == nil ? (chrome ? 52 : 30) : 570)), execute: deadline)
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

/// Admit every request in click order. Only public page reads may outlive their
/// turn on the project queue. They share one native port with private operations.
private struct DeskOperations: Sendable {
    let serial = DispatchQueue(label: "com.interviewdesk.operations", qos: .userInitiated)
    private let lookups = DispatchQueue(label: "com.interviewdesk.public-pages", qos: .userInitiated)
    private let reading = DispatchGroup()

    func submit(_ op: String, run: @escaping @Sendable () -> Payload,
                reply: @escaping @Sendable (Payload) -> Void) {
        serial.async {
            if op == "publicSearch" || op == "publicProfile" {
                reading.enter()
                lookups.async {
                    ProcessInfo.processInfo.performActivity(options: .userInitiatedAllowingIdleSystemSleep,
                                                            reason: "读取小红书公开页面") {
                        let result = run()
                        reading.leave()
                        reply(result)
                    }
                }
                return
            }
            if op.hasPrefix("xhs"), reading.wait(timeout: .now()) == .timedOut {
                // No delayed sends and no ambiguous transport failure. Python
                // has not received any dispatch or created a pending receipt.
                switch op {
                case "xhsDispatch":
                    reply(["ok":true, "status":"not_sent", "code":"busy",
                           "reason":"正在读取小红书公开页面，未发送邀约。请等读取结束后重新确认。"])
                    return
                case "xhsWatchCheck", "xhsLocalCheck":
                    reply(["ok":true, "code":"busy"])
                    return
                case "xhsStatus", "xhsProbe":
                    reply(failure("正在读取小红书公开页面，请稍后再检查连接。"))
                    return
                default: break  // Local receipts and other edits use no Chrome port.
                }
            }
            reply(run())
        }
    }
}

@MainActor
final class DeskBridge: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    private let entry: URL
    private let runner: DeskRunner
    private(set) var hasUnsavedChanges = false
    private let recordings = RecordingBridge()
    func recordingDrop(for url: URL?) -> RecordingBridge? { trusted(url) ? recordings : nil }
    func cancelRecording() { recordings.cancel() }
    private var activeCall: ActiveCall?
    // Default closed until this app's own on-disk preference has been loaded.
    private var manualMode = true
    private var updatingRoutes = false
    private var reader: ResearchBrowser?
    func cancelBrowser() {
        reader?.cancelReading()
    }
    func cancelAsk() { activeCall?.cancel() }
    private let operations = DeskOperations()
    private let connection = ConnectSession()
    private let appearance = AppearanceStore(app: "InterviewDeskPlus")
    private let connectionQueue = DispatchQueue(label: "com.interviewdesk.connect", qos: .utility)
    private let docsQueue = DispatchQueue(label: "com.interviewdesk.docs", qos: .userInitiated)
    private let phoneQueue = DispatchQueue(label: "com.interviewdesk.phone", qos: .utility)
    private var offerPairing = CommandLine.arguments.contains("--pair-phone")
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
        if op == "aiRoutes" {
            guard !updatingRoutes else { replyHandler(failure("正在保存工作模式，请稍候。"),nil); return }
            if payload["manual"] as? Bool == true && (activeCall != nil || recordings.hasActiveJob) {
                replyHandler(failure("请先等待或停止正在进行的处理，再切换到纯手动模式。"),nil)
                return
            }
            updatingRoutes = true
            let input = try? JSONSerialization.data(withJSONObject: payload)
            operations.serial.async { [runner] in
                let result = input.map { runner.call($0) } ?? failure("请检查工作模式设置。")
                DispatchQueue.main.async { [weak self] in
                    if result["ok"] as? Bool == true {
                        self?.manualMode = (result["manual"] as? Bool) ?? true
                    }
                    self?.updatingRoutes = false
                    replyHandler(result,nil)
                }
            }
            return
        }
        if manualMode || updatingRoutes {
            let action = payload["action"] as? String ?? ""
            let rawText = action == "start" && payload["engine"] as? String == "text" && payload["provider"] as? String == "none"
            let readLocal = ["list","get","forget","dropTarget","cancel"].contains(action)
            if ["ask","publicAI","browse","applyResearch","saveResearchHistory"].contains(op) ||
                (op == "recording" && !rawText && !readLocal) {
                replyHandler(failure("当前为纯手动模式。需要使用助手时，请先在「工作模式」中开启。"), nil)
                return
            }
        }
        if op == "appearance" || op == "stickyLayout" {
            operations.serial.async { [appearance] in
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
        if op == "xhsSetup" {
            let folder = FileManager.default.homeDirectoryForCurrentUser
                .appendingPathComponent("Library/Application Support/InterviewDeskPlus/小红书助手/Chrome", isDirectory: true)
            guard FileManager.default.fileExists(atPath: folder.appendingPathComponent("manifest.json").path) else {
                replyHandler(failure("小红书助手尚未安装在本机。"), nil)
                return
            }
            NSWorkspace.shared.activateFileViewerSelecting([folder])
            replyHandler(["ok":true],nil)
            return
        }
        if op == "openChrome" {
            guard let raw = payload["url"] as? String, raw.utf8.count < 128,
                  raw.range(of: #"^https://www\.xiaohongshu\.com/chat/[a-f0-9]{24}$"#,options: .regularExpression) != nil,
                  let url = URL(string:raw),
                  let chrome = NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.Chrome") else {
                replyHandler(failure("请核对 Chrome 和小红书会话地址。"),nil)
                return
            }
            NSWorkspace.shared.open([url], withApplicationAt:chrome, configuration:.init()) { running,error in
                let ok = running != nil && error == nil
                DispatchQueue.main.async {
                    let response:Payload = ok ? ["ok":true] : failure("无法打开 Chrome，请检查应用。")
                    replyHandler(response,nil)
                }
            }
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
        if op == "recording" {
            recordings.handle(payload, runner: runner, reply: replyHandler)
            return
        }
        if op == "modelKey" {
            guard Set(payload.keys).isSubset(of:["op","action","provider"]), let provider = DomesticProvider.from(payload)
            else { replyHandler(failure("请重新选择服务商。"),nil);return }
            replyHandler(provider.configure(payload["action"] as? String ?? ""),nil)
            return
        }
        if op == "publicAI" {
            guard activeCall == nil else {replyHandler(failure("请先等上一项任务完成。"),nil);return}
            guard let provider = DomesticProvider.approved(payload) else {
                replyHandler(failure("请核对已选模型和提交文字，文字过长时请先缩短。"),nil);return
            }
            guard let cfg = provider.credentials() else {
                replyHandler(failure("请先配置\(provider.name)密钥并允许读取钥匙串。"),nil);return
            }
            var request = payload
            request["provider"] = provider.rawValue
            request["modelAccess"] = cfg
            guard let encoded = try? JSONSerialization.data(withJSONObject:request) else {
                replyHandler(failure("无法读取提交内容。"),nil);return
            }
            let task = ActiveCall()
            activeCall = task
            DispatchQueue.global(qos:.userInitiated).async { [runner] in
                let response = runner.call(encoded,task:task,domestic:true)
                DispatchQueue.main.async { [weak self] in
                    self?.activeCall = nil
                    replyHandler(response,nil)
                }
            }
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
                    let result = connection.call(input, python: runner.python, projects: runner.projects)
                    DispatchQueue.main.async { replyHandler(result, nil) }
                }
            }
            return
        }
        if op == "googleDocs" {
            docsQueue.async { [runner] in
                let outcome = runner.call(input, docs: true)
                DispatchQueue.main.async { replyHandler(outcome, nil) }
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
        let showPairing = op == "state" && offerPairing
        if showPairing { offerPairing = false }
        operations.submit(op, run: { [runner] in
            runner.call(input, chrome: ["xhsDispatch","xhsProbe","publicSearch","publicProfile"].contains(op))
        }) { result in
            DispatchQueue.main.async {
                var reply=result
                if showPairing { reply["showPairing"] = true }
                replyHandler(reply, nil)
            }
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
        // The page chains search terms in JavaScript. Allow WebKit to slow
        // down in the background without suspending the next promise callback.
        if #available(macOS 14.0, *) { config.preferences.inactiveSchedulingPolicy = .throttle }
        bridge = DeskBridge(entry: entry, runner: .installed(in: .main))
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "desk")
        let web = RecordingWebView(frame: .zero, configuration: config)
        if !web.registeredDraggedTypes.contains(.fileURL) {
            web.registerForDraggedTypes(web.registeredDraggedTypes + [.fileURL])
        }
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
        window.title = "采访台增强版"
        window.isReleasedWhenClosed = false
        window.tabbingMode = .disallowed
        window.center()
        window.setFrameAutosaveName("InterviewDeskPlusWindow")
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
        web.loadFileURL(entry, allowingReadAccessTo: entry.deletingLastPathComponent())
    }

    func applicationWillTerminate(_ notification: Notification) {
        bridge?.cancelRecording()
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
// Simulate a slow reader without touching the extension, an account or a project.
private func testPublicLookupQueue() {
    let ops = DeskOperations()
    let started = DispatchSemaphore(value: 0), release = DispatchSemaphore(value: 0)
    let first = DispatchSemaphore(value: 0), second = DispatchSemaphore(value: 0)
    ops.submit("publicSearch", run: {
        started.signal()
        precondition(release.wait(timeout: .now()+5) == .success)
        return [:]
    }) { _ in first.signal() }
    precondition(started.wait(timeout: .now()+5) == .success)
    ops.submit("publicProfile", run: {
        precondition(first.wait(timeout: .now()) == .success)
        return [:]
    }) { _ in second.signal() }
    for op in ["write", "state", "xhsCandidate", "xhsDispatch", "xhsLocalCheck", "xhsWatchCheck", "xhsProbe", "xhsStatus"] {
        let replied = DispatchSemaphore(value: 0)
        ops.submit(op, run: {
            precondition(["write", "state", "xhsCandidate"].contains(op))
            return ["ran":true]
        }) { result in
            switch op {
            case "xhsDispatch":
                precondition(result["ok"] as? Bool == true && result["status"] as? String == "not_sent")
                fallthrough
            case "xhsLocalCheck", "xhsWatchCheck": precondition(result["code"] as? String == "busy")
            case "xhsStatus", "xhsProbe": precondition(result["ok"] as? Bool == false)
            default: precondition(result["ran"] as? Bool == true)
            }
            replied.signal()
        }
        precondition(replied.wait(timeout: .now()+2) == .success)
    }
    release.signal()
    precondition(second.wait(timeout: .now()+5) == .success)
    let ready = DispatchSemaphore(value: 0)
    ops.submit("xhsDispatch", run: { ["ran":true] }) { result in
        precondition(result["ran"] as? Bool == true)
        ready.signal()
    }
    precondition(ready.wait(timeout: .now()+2) == .success)
    print("PASS public reads, project edits and exclusive Chrome operations")
}
testPublicLookupQueue()
let synthetic:Payload = ["op":"publicAI","job":"rank","prompt":"json 模拟公开资料","confirm":true]
precondition(DomesticProvider.approved(synthetic) == .deepseek)
precondition(DomesticProvider.approved(synthetic.merging(["private":"secret"]){_,v in v}) == nil)
precondition(DomesticProvider.approved(synthetic.merging(["confirm":false]){_,v in v}) == nil)
precondition(DomesticProvider.approved(synthetic.merging(["provider":"untrusted"]){_,v in v}) == nil)
for provider in DomesticProvider.allCases {
    precondition(provider.validModel(provider.defaultModel))
    precondition(!provider.validModel("https://example.org/model"))
    precondition(!provider.validModel("sk-example"))
    for job in ["rank","draft","invite","outline","rewrite","chat","analysis"] {
        let test = synthetic.merging(["job":job, "provider":provider.rawValue]){_,v in v}
        precondition(DomesticProvider.approved(test) == provider)
        precondition(DomesticProvider.approved(test.merging(["modelAccess":"blocked"]){_,v in v}) == nil)
    }
}
precondition(DomesticProvider.doubao.validModel("ep-01234-name"))
precondition(ResearchBrowser.source(URL(string: "https://news.example.org/articles/1?token=test#access")) ==
             "https://news.example.org/articles/1")
for blockedURL in ["file:///tmp", "http://news.example.org/", "https://user@news.example.org/",
                   "https://127.0.0.1/", "https://0x7f.1/", "https://[::1]/", "https://desk.local/"] {
    precondition(!ResearchBrowser.allowed(URL(string: blockedURL)))
}
let base = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try MainActor.assumeIsolated { try RecordingBridge.selfTest(base) }
AppearanceStore.selfTest(in: base)
let runner = DeskRunner(script: base.appendingPathComponent("harness.py"), projects: base.appendingPathComponent("采访工作"))
let sample = String(repeating: "采访资料 🌿", count: 30000)
let request: Payload = ["op": "echo", "text": sample, "person": ["id": "p01"]]
let result = runner.call(try JSONSerialization.data(withJSONObject: request))
precondition(result["ok"] as? Bool == true && result["text"] as? String == sample)
precondition(result["root"] as? String == runner.projects.path)
let error = runner.call(Data("{}".utf8))
precondition(error["ok"] as? Bool == false && error["error"] as? String == "模拟错误")
precondition(externalURL("https://docs.google.com/document/d/sample") != nil)
precondition(externalURL("javascript:alert(1)") == nil && externalURL("file:///etc/") == nil)
print("PASS native subprocess, UTF-8, long payload, error reply, link checks")
#else
MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = DeskApp()
    app.setActivationPolicy(.regular)
    app.delegate = delegate
    withExtendedLifetime(delegate) { app.run() }
}
#endif
