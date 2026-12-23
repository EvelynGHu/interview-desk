import Foundation
import AppKit
import ImageIO
import UniformTypeIdentifiers

/// The Web view uses an ephemeral data store. Only these settings persist on this Mac,
/// outside the project directory and the phone and drive snapshots.
struct AppearanceStore {
    let folder: URL

    init(support: URL = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support", isDirectory: true), app: String) {
        folder = support.resolvingSymlinksInPath()
            .appendingPathComponent(app, isDirectory: true)
            .appendingPathComponent("Appearance", isDirectory: true)
    }

    private static func validImage(_ image: String) -> Bool {
        if image.isEmpty { return true }
        let prefix = "data:image/jpeg;base64,"
        guard image.utf8.count <= 1_200_000, image.hasPrefix(prefix),
              let bytes = Data(base64Encoded: String(image.dropFirst(prefix.count))),
              bytes.starts(with: [0xff, 0xd8]), bytes.suffix(2) == Data([0xff, 0xd9]),
              let source = CGImageSourceCreateWithData(bytes as CFData, nil),
              CGImageSourceGetType(source) as String? == UTType.jpeg.identifier,
              CGImageSourceGetStatus(source) == .statusComplete,
              CGImageSourceCopyPropertiesAtIndex(source, 0, nil) != nil else { return false }
        return true
    }

    private static func valid(_ value: Payload, layout: Bool) -> Bool {
        func number(_ key: String, in range: ClosedRange<Int>) -> Bool {
            guard let n = value[key] as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(),
                  let integer = n as? Int else { return false }
            return range.contains(integer)
        }
        if layout {
            return value.count == 4 && number("x", in: 0...100000) && number("y", in: 0...100000)
                && ["floating", "folded"].allSatisfy { key in
                    guard let flag = value[key] as? NSNumber else { return false }
                    return CFGetTypeID(flag) == CFBooleanGetTypeID()
                }
        }
        guard value.count == 5, let theme = value["theme"] as? String,
              ["pine", "ocean", "sand", "plum"].contains(theme),
              let font = value["font"] as? String, ["default", "serif", "sans"].contains(font),
              number("shade", in: 55...94), number("blur", in: 0...12),
              let image = value["image"] as? String else { return false }
        return validImage(image)
    }

    func call(_ payload: Payload) -> Payload {
        let fm = FileManager.default
        let layout = payload["op"] as? String == "stickyLayout"
        let file = folder.appendingPathComponent(layout ? "sticky-layout.json" : "appearance.json")
        let invalid = failure(layout ? "请检查便利贴位置。" : "外观设置无效，请重新选择配色或背景图。")
        do {
            guard file.resolvingSymlinksInPath().path == file.path else {
                return failure("请检查本机外观设置目录，不能使用符号链接。")
            }
            let exists = fm.fileExists(atPath: file.path)
            if exists {
                let attrs = try fm.attributesOfItem(atPath: file.path)
                guard attrs[.type] as? FileAttributeType == .typeRegular else { return invalid }
                if payload["action"] as? String == "load",
                   (attrs[.size] as? Int ?? 0) > 1_201_024 { return invalid }
            }
            switch payload["action"] as? String {
            case "load":
                guard exists else { return ["ok": true, "value": NSNull()] }
                guard let value = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? Payload,
                      Self.valid(value, layout: layout) else { return invalid }
                return ["ok": true, "value": value]
            case "save":
                guard let value = payload["value"] as? Payload, Self.valid(value, layout: layout) else { return invalid }
                let data = try JSONSerialization.data(withJSONObject: value, options: [.withoutEscapingSlashes])
                try fm.createDirectory(at: folder, withIntermediateDirectories: true,
                                       attributes: [.posixPermissions: 0o700])
                try data.write(to: file, options: .atomic)
                try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
            case "reset":
                if exists { try fm.removeItem(at: file) }
            default:
                return invalid
            }
            return ["ok": true]
        } catch {
            return failure("无法读写本机外观设置，请检查存储空间和目录权限。")
        }
    }

    @MainActor
    static func chooseImage(in window: NSWindow, multiple: Bool, completion: @escaping @MainActor ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.title = multiple ? "选择研究截图" : "选择背景图片"
        var imageTypes: [UTType] = [.jpeg, .png, .heic, .heif, .webP]
        if let avif = UTType(filenameExtension: "avif", conformingTo: .image) { imageTypes.append(avif) }
        panel.allowedContentTypes = multiple ? [.jpeg, .png, .webP] : imageTypes
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.allowsMultipleSelection = multiple
        panel.beginSheetModal(for: window) { response in
            guard response == .OK, let url = panel.url, url.isFileURL else { completion(nil); return }
            completion(multiple ? panel.urls.filter { $0.isFileURL } : [url])
        }
    }

    #if BRIDGE_TEST
    static func selfTest(in isolatedSupport: URL) {
        let store = AppearanceStore(support: isolatedSupport, app: "AppearanceTest")
        let load: Payload = ["action": "load"]
        precondition(store.call(load)["value"] is NSNull)
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 2, pixelsHigh: 2,
            bitsPerSample: 8, samplesPerPixel: 3, hasAlpha: false, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 6, bitsPerPixel: 24)!
        bitmap.bitmapData!.initialize(repeating: 100, count: 12)
        let jpg = bitmap.representation(using: .jpeg, properties: [:])!
        let image = "data:image/jpeg;base64," + jpg.base64EncodedString()
        var value: Payload = ["theme": "pine", "font": "default", "shade": 78, "blur": 2, "image": image]
        func save(_ v: Payload) -> Bool { store.call(["action": "save", "value": v])["ok"] as? Bool == true }
        precondition(save(value))
        let position: Payload = ["floating": true, "folded": false, "x": 30, "y": 80]
        precondition(store.call(["op": "stickyLayout", "action": "save", "value": position])["ok"] as? Bool == true)
        let layout = store.call(["op": "stickyLayout", "action": "load"])
        precondition((layout["value"] as? Payload)?["x"] as? Int == 30)
        precondition(store.call(["op": "stickyLayout", "action": "save", "value": value])["ok"] as? Bool == false)
        for (key, invalid) in ["theme": "missing", "blur": true, "shade": 54, "image": "https://example.org"] as Payload {
            var bad = value
            bad[key] = invalid
            precondition(!save(bad))
        }
        let loaded = AppearanceStore(support: isolatedSupport, app: "AppearanceTest").call(load)
        precondition((loaded["value"] as? Payload)?["image"] as? String == image)
        value["image"] = ""
        precondition(save(value))
        precondition(store.call(["action": "reset"])["ok"] as? Bool == true)
        precondition(store.call(load)["value"] is NSNull)
        print("PASS native appearance settings, JPEG validation, isolated persistence and reset")
    }
    #endif
}

/// One local helper for the lifetime of a window. A closed stdin also ends phone access.
final class ConnectSession: @unchecked Sendable {
    private let resources: URL
    init(resources: URL = Bundle.main.bundleURL.appendingPathComponent("Contents/Resources")) {
        self.resources = resources
    }
    private var helper: Process?
    private var writer: FileHandle?
    private var reader: FileHandle?
    private func stop() {
        try? writer?.close()
        try? reader?.close()
        helper = nil
        writer = nil
        reader = nil
    }
    deinit { stop() }
    func call(_ input: Data, python: URL?, projects: URL) -> Payload {
        guard let python = python else { return failure("未找到本机 Python 运行环境。") }
        do {
            if helper?.isRunning != true {
                stop()
                let process = Process(), source = Pipe(), sink = Pipe()
                process.executableURL = python
                process.arguments = ["-I", "-B", "-S", "-X", "utf8",
                                     resources.appendingPathComponent("connect/service.py").path,
                                     projects.path]
                process.currentDirectoryURL = resources
                process.environment = ["HOME": FileManager.default.homeDirectoryForCurrentUser.path,
                                       "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
                                       "TMPDIR": FileManager.default.temporaryDirectory.path]
                process.standardInput = source
                process.standardOutput = sink
                process.standardError = FileHandle.nullDevice
                try process.run()
                helper = process
                writer = source.fileHandleForWriting
                reader = sink.fileHandleForReading
            }
            guard let writer, let reader else { throw CocoaError(.fileReadUnknown) }
            try writer.write(contentsOf: input + Data([10]))
            var output = Data()
            repeat {
                let bytes = reader.availableData
                guard !bytes.isEmpty, output.count + bytes.count <= 128 * 1024 * 1024
                    else { throw CocoaError(.fileReadCorruptFile) }
                output.append(bytes)
            } while output.last != 10
            if let payload = try JSONSerialization.jsonObject(with: output) as? Payload {
                return payload
            }
        } catch { }
        stop()
        return failure("本机连接中断，请检查本机记录和网盘状态后重试。")
    }
}
