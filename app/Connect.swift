import Foundation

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
