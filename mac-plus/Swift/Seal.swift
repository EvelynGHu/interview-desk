import Foundation
import CryptoKit
// Only the operation and revision are command line arguments. All private bytes use pipes.
func work() throws -> Data {
    guard CommandLine.arguments.count == 3 else { throw CocoaError(.fileReadCorruptFile) }
    let op=CommandLine.arguments[1]
    let data=FileHandle.standardInput.readDataToEndOfFile()
    guard data.count>=32 else { throw CocoaError(.fileReadCorruptFile) }
    let key=SymmetricKey(data:data.prefix(32))
    let aad=Data(("InterviewDesk-v1/"+CommandLine.arguments[2]).utf8)
    let body=Data(data.dropFirst(32))
    if op=="seal" {
        let box=try AES.GCM.seal(body,using:key,authenticating:aad)
        return box.combined!
    }
    guard op=="open" else{throw CocoaError(.fileReadCorruptFile)}
    return try AES.GCM.open(AES.GCM.SealedBox(combined:body),using:key,authenticating:aad)
}
do {FileHandle.standardOutput.write(try work())}catch{exit(1)}
