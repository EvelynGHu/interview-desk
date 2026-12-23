import AppKit
import Security
import LocalAuthentication
import UniformTypeIdentifiers
import WebKit

// Only the native picker or a Finder drop can issue a file token. The web view never receives
// a path or credentials. Only the selected provider's worker reads them over stdin.
@MainActor
final class RecordingBridge {
    private struct Selection {
        let url: URL
        let token = UUID().uuidString
        let size: Int
        let modified: Date
        let number: UInt64

        init?(_ input: URL) {
            guard input.isFileURL, (input.host ?? "").isEmpty || input.host == "localhost" else { return nil }
            let path = input.resolvingSymlinksInPath()
            guard path.isFileURL, RecordingBridge.extensions.contains(path.pathExtension.lowercased()),
                  let info = try? FileManager.default.attributesOfItem(atPath:path.path),
                  info[.type] as? FileAttributeType == .typeRegular,
                  let size = info[.size] as? Int, size > 0,
                  let modified = info[.modificationDate] as? Date,
                  let number = info[.systemFileNumber] as? UInt64 else { return nil }
            self.url = path
            self.size = size
            self.modified = modified
            self.number = number
        }
        func unchanged() -> Bool {
            guard let current = Selection(url) else { return false }
            return current.url == url && current.size == size && current.modified == modified && current.number == number
        }
    }
    private nonisolated static let extensions = ["m4a","mp3","wav","aac","flac","aif","aiff","caf",
                                                 "ogg","opus","webm","amr","wma","mp4","mov","3gp"]
    private var selected: Selection?
    private(set) var dropTarget: String?
    private var active: (job: String, task: ActiveCall)?
    private var keyQuery: Payload {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:(Bundle.main.bundleIdentifier ?? "InterviewDeskPlus") + ".audio.xfyun",
         kSecAttrAccount as String:"xfyun-asr-llm"]
    }

    var hasActiveJob: Bool { active != nil }
    func cancel() { active?.task.cancel() }
    private func configured() -> Bool {
        var q = keyQuery
        let context = LAContext()
        context.interactionNotAllowed = true
        q[kSecUseAuthenticationContext as String] = context
        q[kSecReturnAttributes as String] = true
        let result = SecItemCopyMatching(q as CFDictionary, nil)
        return result == errSecSuccess || result == errSecInteractionNotAllowed
    }
    private func readCredentials() -> [String:String]? {
        var q = keyQuery
        q[kSecReturnData as String] = true
        var answer: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &answer) == errSecSuccess,
              let data = answer as? Data else { return nil }
        return try? JSONDecoder().decode([String:String].self, from:data)
    }
    private func settings(remove: Bool) -> Payload {
        let alert = NSAlert()
        alert.messageText = remove ? "移除讯飞密钥？" : "连接讯飞录音文件转写大模型"
        alert.informativeText = remove ? "仅移除本机钥匙串里的这组凭证。已提交的订单和本机转写记录会保留。" :
            "请使用讯飞开放平台同一应用的中英文版凭证。仅存入本机钥匙串，保存时不会上传录音或扣费。"
        let labels = ["APPID", "APIKey", "APISecret"]
        let stack = NSStackView(frame:NSRect(x:0,y:0,width:345,height:110))
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 10
        var fields = [NSSecureTextField]()
        if !remove {
            for label in labels {
                let field = NSSecureTextField(frame:.zero)
                field.placeholderString = label
                field.setAccessibilityLabel(label)
                field.widthAnchor.constraint(equalToConstant:345).isActive = true
                fields.last?.nextKeyView = field
                fields.append(field)
                stack.addArrangedSubview(field)
            }
            alert.accessoryView = stack
            alert.window.initialFirstResponder = fields.first
        }
        defer { fields.forEach { $0.stringValue = "" } }
        alert.addButton(withTitle:remove ? "移除" : "保存到钥匙串")
        alert.addButton(withTitle:"取消").keyEquivalent = "\u{1b}"
        guard alert.runModal() == .alertFirstButtonReturn else { return ["ok":true, "configured":configured()] }
        var q = keyQuery
        let status: OSStatus
        if remove {
            status = SecItemDelete(q as CFDictionary)
        } else {
            let values = fields.map { $0.stringValue.trimmingCharacters(in:.whitespacesAndNewlines) }
            guard values.allSatisfy({ (4...256).contains($0.utf8.count) && $0.utf8.allSatisfy({ $0>32 && $0<127 }) }),
                  let raw = try? JSONEncoder().encode(["appId":values[0],"apiKey":values[1],"apiSecret":values[2]])
            else { return failure("请完整填写 APPID、APIKey 和 APISecret。") }
            let changes: Payload = [kSecValueData as String:raw]
            let result = SecItemUpdate(q as CFDictionary, changes as CFDictionary)
            if result == errSecItemNotFound {
                q[kSecValueData as String] = raw
                q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
                status = SecItemAdd(q as CFDictionary, nil)
            } else { status = result }
        }
        guard status == errSecSuccess || (remove && status == errSecItemNotFound)
        else { return failure("未能更新讯飞密钥，请检查本机钥匙串。") }
        return ["ok":true,"configured":!remove]
    }
    private func pick() -> Payload {
        let picker = NSOpenPanel()
        picker.title = "选择采访录音"
        picker.prompt = "选择录音"
        picker.message = "选好后可以核对转写和整理方式。现在不会上传。"
        picker.canChooseDirectories = false
        picker.allowsMultipleSelection = false
        picker.allowedContentTypes = Self.extensions.compactMap { UTType(filenameExtension:$0) }
        guard picker.runModal() == .OK, let url = picker.url else { return ["ok":true,"cancelled":true] }
        return choose([url])
    }
    func choose(_ files: [URL]) -> Payload {
        guard files.count == 1 else { return failure("请一次拖入一个录音文件。") }
        guard let audio = Selection(files[0]) else { return failure("请选择可读取的录音文件，如 M4A、MP3 或 WAV。") }
        selected = audio
        return ["ok":true,"token":audio.token,"file":audio.url.lastPathComponent,"size":audio.size]
    }
    func handle(_ p: Payload, runner: DeskRunner, reply: @escaping @MainActor (Any?,String?) -> Void) {
        guard let action = p["action"] as? String,
              Set(p.keys).isSubset(of:["op","action","project","id","name","job","engine","provider","confirm","token","text"])
        else { reply(failure("请重新选择录音任务。"),nil); return }
        if action == "dropTarget" {
            dropTarget = (p["token"] as? String).flatMap { UUID(uuidString:$0)?.uuidString.lowercased() }
            if p["token"] == nil { selected = nil } // Dialog closed, not just switching tabs.
            reply(["ok":true],nil)
            return
        }
        if action == "pick" { reply(pick(), nil); return }
        if action == "configure" || action == "removeKey" { reply(settings(remove:action == "removeKey"), nil); return }
        if action == "cancel" {
            guard let current = active, current.job == p["job"] as? String else {
                reply(failure("本次处理已结束，请查看录音记录。"),nil); return
            }
            cancel()
            reply(["ok":true],nil)
            return
        }
        let long = ["start","resume","organize"].contains(action)
        let job = p["job"] as? String ?? ""
        guard (long || ["list","get","forget"].contains(action)),
              action == "list" || UUID(uuidString:job) != nil
        else { reply(failure("无法识别录音任务。"),nil); return }
        var req = p
        if long {
            guard active == nil else { reply(failure("还有录音正在处理，请等待完成。"),nil); return }
            guard (p["confirm"] as? NSNumber) === kCFBooleanTrue,
                  let provider = p["provider"] as? String, ["none","codex","claude"].contains(provider) || DomesticProvider(rawValue:provider) != nil
            else { reply(failure("请先确认转写及整理方式。"),nil); return }
            let engine = p["engine"] as? String
            if action == "start" && engine != "text" {
                guard ["xfyun","local"].contains(engine ?? ""), let item = selected,
                      item.token == p["token"] as? String, item.unchanged() else {
                    reply(failure("文件已变化，请重新选择录音。"), nil); return
                }
                req["path"] = item.url.path
            }
            if let service = DomesticProvider(rawValue:provider) {
                guard let cfg = service.credentials() else {
                    reply(failure("请先配置\(service.name)密钥并允许读取钥匙串。"),nil); return
                }
                req["modelAccess"] = cfg
            }
            if action == "resume" || (action == "start" && engine == "xfyun") {
                guard let credentials = readCredentials() else {
                    reply(failure("请先设置讯飞密钥并允许读取钥匙串。"),nil); return
                }
                req["credentials"] = credentials
            }
        }
        guard let input = try? JSONSerialization.data(withJSONObject:req)
        else { reply(failure("请检查本次录音的选项。"),nil); return }
        let task = long ? ActiveCall() : nil
        if let task {
            active = (job, task)
            if action == "start" { selected = nil }
        }
        DispatchQueue.global(qos:.userInitiated).async {
            let response = runner.call(input, task:task, recording:true)
            DispatchQueue.main.async { [weak self] in
                var result = response
                if long { self?.active = nil }
                if action == "list" {
                    result["configured"] = self?.configured() ?? false
                    result["active"] = self?.active?.job ?? ""
                }
                reply(result,nil)
            }
        }
    }

    #if BRIDGE_TEST
    static func selfTest(_ folder:URL) throws {
        let audio = folder.appendingPathComponent("test.wav")
        try Data([0,1]).write(to:audio)
        let selection = Selection(audio)
        precondition(selection?.unchanged() == true)
        let bridge = RecordingBridge()
        let result = bridge.choose([audio])
        precondition(result["file"] as? String == "test.wav" && result["size"] as? Int == 2)
        precondition(Set(result.keys) == ["ok","token","file","size"])
        precondition(bridge.choose([audio,audio])["ok"] as? Bool == false)
        precondition(bridge.choose([folder])["ok"] as? Bool == false)
        precondition(bridge.choose([URL(string:"https://example.org/audio.wav")!])["ok"] as? Bool == false)
        precondition(bridge.selected?.token == result["token"] as? String)
        precondition(bridge.choose([audio])["token"] as? String != result["token"] as? String)
        try Data([0,1,2]).write(to:audio)
        precondition(selection?.unchanged() == false)
        precondition(bridge.selected?.unchanged() == false)
        precondition(Selection(folder.appendingPathComponent("harness.py")) == nil)
    }
    #endif
}

// Keep file URLs on the AppKit side. Only intercept file drags while a recording
// target is visible. WebKit keeps its regular behavior for text and all other views.
@MainActor
final class RecordingWebView: WKWebView {
    private var receiving: String?
    private var recordings: RecordingBridge? { (uiDelegate as? DeskBridge)?.recordingDrop(for:url) }

    private func report(_ target: String, _ phase: String, _ file: Payload = [:]) {
        guard recordings?.dropTarget == target else { return }
        callAsyncJavaScript("window.dispatchEvent(new CustomEvent('desk-recording-drop',{detail:{target,phase,file}}))",
                            arguments:["target":target,"phase":phase,"file":file],
                            in:nil, in:.page, completionHandler:nil)
    }
    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        guard let target = recordings?.dropTarget, sender.draggingSourceOperationMask.contains(.copy),
              sender.draggingPasteboard.availableType(from:[.fileURL]) != nil else {
            receiving = nil
            return super.draggingEntered(sender)
        }
        receiving = target
        report(target,"enter")
        return .copy
    }
    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        guard let target = receiving else { return super.draggingUpdated(sender) }
        return recordings?.dropTarget == target && sender.draggingSourceOperationMask.contains(.copy) ? .copy : []
    }
    override func draggingExited(_ sender: NSDraggingInfo?) {
        guard let target = receiving else { super.draggingExited(sender); return }
        receiving = nil
        report(target,"exit")
    }
    override func prepareForDragOperation(_ sender: NSDraggingInfo) -> Bool {
        guard let target = receiving else { return super.prepareForDragOperation(sender) }
        return recordings?.dropTarget == target
    }
    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        guard let target = receiving else { return super.performDragOperation(sender) }
        guard let recordings, recordings.dropTarget == target else { return false }
        let files = sender.draggingPasteboard.readObjects(forClasses:[NSURL.self],
                                                         options:[.urlReadingFileURLsOnly:true]) as? [URL]
        let result = recordings.choose(files ?? [])
        report(target,"drop",result)
        return result["ok"] as? Bool == true
    }
    override func concludeDragOperation(_ sender: NSDraggingInfo?) {
        if receiving == nil { super.concludeDragOperation(sender) }
    }
    override func draggingEnded(_ sender: NSDraggingInfo) {
        guard let target = receiving else { super.draggingEnded(sender); return }
        receiving = nil
        report(target,"exit")
    }
}
