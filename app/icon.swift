import Foundation
import CoreGraphics
import ImageIO

// Original reporter's notebook. Coordinates are measured from the top left.
func ink(_ value: Int, alpha: CGFloat = 1) -> CGColor {
    CGColor(red: CGFloat(value >> 16) / 255, green: CGFloat((value >> 8) & 255) / 255,
            blue: CGFloat(value & 255) / 255, alpha: alpha)
}
func draw(_ size: Int, to path: URL, touchIcon: Bool = false) {
    let space = CGColorSpaceCreateDeviceRGB()
    let alpha: CGImageAlphaInfo = touchIcon ? .noneSkipLast : .premultipliedLast
    let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
                        bytesPerRow: 0, space: space, bitmapInfo: alpha.rawValue)!
    // iOS supplies the rounded mask. Exclude the Mac icon's transparent margins.
    let inset: CGFloat = touchIcon ? 96 : 0
    let scale = CGFloat(size) / (1024 - 2 * inset)
    ctx.scaleBy(x: scale, y: -scale)
    ctx.translateBy(x: -inset, y: inset - 1024)
    func box(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ rad: CGFloat) -> CGPath {
        CGPath(roundedRect: CGRect(x: x, y: y, width: w, height: h),
               cornerWidth: rad, cornerHeight: rad, transform: nil)
    }
    func fill(_ shape: CGPath, _ color: CGColor) {
        ctx.addPath(shape)
        ctx.setFillColor(color)
        ctx.fillPath()
    }
    func strip(_ path: CGPath, _ color: CGColor, width: CGFloat) {
        ctx.addPath(path)
        ctx.setStrokeColor(color)
        ctx.setLineWidth(width)
        ctx.setLineCap(.round)
        ctx.strokePath()
    }
    func shade(_ rect: CGPath, _ a: CGColor, _ b: CGColor, _ x: CGFloat, _ y: CGFloat) {
        ctx.saveGState()
        ctx.addPath(rect)
        ctx.clip()
        let palette = CGGradient(colorsSpace: space, colors: [a, b] as CFArray, locations: [0,1])!
        ctx.drawLinearGradient(palette, start: CGPoint(x: 500, y: x), end: CGPoint(x: 500, y: y),
                               options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        ctx.restoreGState()
    }
    let bg = touchIcon ? CGPath(rect: CGRect(x: 0, y: 0, width: 1024, height: 1024), transform: nil)
                       : box(96, 96, 832, 832, 191)
    if !touchIcon {
        ctx.saveGState()
        ctx.setShadow(offset: CGSize(width: 0, height: -15 * scale), blur: 25 * scale,
                      color: ink(0x041413, alpha: 0.35))
        fill(bg, ink(0x103937))
        ctx.restoreGState()
    }
    shade(bg, ink(0x20565B), ink(0x0A2D31), 96, 930)
    if !touchIcon {
        strip(box(99, 99, 826, 826, 189), ink(0xE0FFF8, alpha: 0.18), width: 5)
    }
    let dark = ink(0x123E41), amber = ink(0xE2683B)
    ctx.saveGState()
    ctx.translateBy(x: 516, y: 520)
    ctx.rotate(by: -.pi / 26)
    ctx.translateBy(x: -516, y: -520)
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -17 * scale), blur: 21 * scale,
                  color: ink(0x041616, alpha: 0.58))
    fill(box(294, 262, 466, 562, 54), ink(0xD2BFA1))
    ctx.restoreGState()
    fill(box(294, 254, 466, 558, 54), ink(0xE7DCC6))
    fill(box(719, 361, 90, 94, 19), amber)
    shade(box(288, 237, 476, 560, 54), ink(0xFFFFF7), ink(0xFCF2DB), 232, 791)
    for x in [369, 471, 573, 675].map(CGFloat.init) {
        fill(box(x-26, 267, 52, 52, 26), dark)
        fill(box(x-16, 197, 32, 109, 16), ink(0x96B2AF))
        fill(box(x-13, 195, 27, 101, 14), ink(0xECF8F1))
    }
    let line: CGFloat = size <= 32 ? 35 : 30
    fill(box(455, 373, 144, 218, 72), dark)
    let stand = CGMutablePath()
    stand.move(to: CGPoint(x: 405, y: 517))
    stand.addCurve(to: CGPoint(x: 527, y: 641), control1: CGPoint(x: 405, y: 592),
                   control2: CGPoint(x: 455, y: 641))
    stand.addCurve(to: CGPoint(x: 649, y: 517), control1: CGPoint(x: 599, y: 641),
                   control2: CGPoint(x: 649, y: 592))
    strip(stand, dark, width: line)
    fill(box(510, 631, 34, 77, 14), dark)
    fill(box(452, 690, 150, line, line/2), dark)
    if size >= 48 {
        for y in [441, 480, 519].map(CGFloat.init) {
            fill(box(437, y, 68, 17, 9), ink(0xFBF6E8))
        }
        fill(box(632, 365, 52, 52, 26), amber)
    }
    ctx.restoreGState()
    let dest = CGImageDestinationCreateWithURL(path as CFURL, "public.png" as CFString, 1, nil)!
    CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
    precondition(CGImageDestinationFinalize(dest))
}
// Regenerate with: swift app/icon.swift --touch-icon mobile/ui/icon.png
if CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--touch-icon" {
    draw(180, to: URL(fileURLWithPath: CommandLine.arguments[2]), touchIcon: true)
    exit(0)
}
let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
for pts in [16, 32, 128, 256, 512] {
    for factor in 1...2 {
        let suffix = factor == 2 ? "@2x" : ""
        let name = "icon_\(pts)x\(pts)\(suffix).png"
        draw(pts * factor, to: folder.appendingPathComponent(name))
    }
}

// macOS ICNS container of PNG renditions. No external imaging tools or dependencies.
func encoded(_ n: Int) -> Data {
    var x = UInt32(n).bigEndian
    return Data(bytes: &x, count: 4)
}
var body = Data()
for (kind, basename) in [
    ("icp4", "16x16"), ("ic11", "16x16@2x"),
    ("icp5", "32x32"), ("ic12", "32x32@2x"),
    ("ic07", "128x128"), ("ic13", "128x128@2x"),
    ("ic08", "256x256"), ("ic14", "256x256@2x"),
    ("ic09", "512x512"), ("ic10", "512x512@2x")
] {
    let png = try Data(contentsOf: folder.appendingPathComponent("icon_" + basename + ".png"))
    body += Data(kind.utf8) + encoded(png.count + 8) + png
}
let icns = Data("icns".utf8) + encoded(body.count + 8) + body
try icns.write(to: folder.deletingLastPathComponent().appendingPathComponent("Desk.icns"), options: .atomic)
