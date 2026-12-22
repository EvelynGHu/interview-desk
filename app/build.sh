#!/bin/bash
# Build a locally signed macOS application. No real projects enter the bundle.
set -euo pipefail

if [[ $# -gt 1 || ( $# == 1 && "$1" != "--selftest" ) ]]; then
    echo "Usage: bash app/build.sh [--selftest]" >&2
    exit 2
fi
src=$(cd "$(dirname "$0")" && pwd -P)
root=$(cd "$src/.." && pwd -P)
scripts="$root/skills/interview-desk/scripts"
dist="$root/dist"
out="$dist/采访台.app"
bundle_id=org.interviewdesk.local

[[ "$(uname -s)" == Darwin ]] || { echo "需要在 macOS 上构建采访台。" >&2; exit 1; }
compiler=$(xcrun --sdk macosx --find swiftc)
sdk=$(xcrun --sdk macosx --show-sdk-path)
arch=$(uname -m)
if [[ -L "$dist" || -L "$out" ]]; then
    echo "请在实际的 dist 目录构建，不能使用符号链接。" >&2
    exit 1
fi
if [[ -e "$out" ]]; then
    existing=$(plutil -extract CFBundleIdentifier raw "$out/Contents/Info.plist" 2>/dev/null || true)
    if [[ "$existing" != "$bundle_id" ]]; then
        echo "dist 中已有另一个同名应用，已保留原文件。" >&2
        exit 1
    fi
fi

mkdir -p "$dist"
temp=$(mktemp -d "$dist/.build.XXXXXXXX")
stage="$temp/采访台.app"
# Only remove files under the unique directory created for this invocation.
cleanup() {
    if [[ -e "$temp/previous.app" && ! -e "$out" ]]; then
        mv "$temp/previous.app" "$out" || return
    fi
    if [[ ! -e "$temp/previous.app" || -d "$out" ]]; then
        rm -rf -- "$temp"
    fi
}
trap cleanup EXIT

compile() {
    SDKROOT="$sdk" "$compiler" -target "$arch-apple-macosx13.0" -sdk "$sdk" \
        -swift-version 5 -module-cache-path "$temp/ModuleCache" "$@"
}
target="$stage/Contents"
mkdir -p "$temp/Desk.iconset" "$target/MacOS" "$target/Resources/web" "$target/Resources/scripts"
compile "$src/icon.swift" -o "$temp/icon"
"$temp/icon" "$temp/Desk.iconset"
compile "$src/main.swift" "$src/ResearchBrowser.swift" "$root/app/Connect.swift" -o "$target/MacOS/InterviewDesk"
phone="$root/mobile/mac"
mkdir -p "$target/Helpers" "$target/Resources/phone"
compile "$phone/Seal.swift" -o "$target/Helpers/DeskSeal"
codesign --force --sign - --timestamp=none "$target/Helpers/DeskSeal"
cp "$phone/"{init.py,sync.py,snapshots.py} "$target/Resources/phone/"
cp "$phone/"{phone-panel.css,phone-panel.js} "$target/Resources/web/"
cp "$temp/Desk.icns" "$target/Resources/Desk.icns"
for file in index.html app.js deskplus.js style.css; do
    cp "$src/web/$file" "$target/Resources/web/"
done
for file in desk.py desk_lock.py harness.py assistant.py; do
    cp "$scripts/$file" "$target/Resources/scripts/"
done
sed -i '' -e 's|</head>|  <link rel="stylesheet" href="phone-panel.css"><script src="phone-panel.js" defer></script></head>|' "$target/Resources/web/index.html"
bash "$root/connect/bundle.sh" "$target"
cat > "$target/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleDevelopmentRegion</key><string>zh_CN</string>
  <key>CFBundleExecutable</key><string>InterviewDesk</string>
  <key>CFBundleIconFile</key><string>Desk.icns</string>
  <key>CFBundleName</key><string>采访台</string>
  <key>CFBundleDisplayName</key><string>采访台</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleVersion</key><string>16</string>
  <key>CFBundleShortVersionString</key><string>1.9.2</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSLocalNetworkUsageDescription</key><string>开启同一 Wi-Fi 扫码时，允许配对的手机连接这台电脑。</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSPrincipalClass</key><string>NSApplication</string>
</dict></plist>
PLIST
plutil -insert CFBundleIdentifier -string "$bundle_id" "$target/Info.plist"
plutil -lint "$target/Info.plist"
codesign --force --sign - --timestamp=none "$stage"
codesign --verify --deep --strict --verbose=2 "$stage"

if [[ "${1:-}" == "--selftest" ]]; then
    compile -DBRIDGE_TEST "$src/main.swift" "$src/ResearchBrowser.swift" "$root/app/Connect.swift" -o "$temp/BridgeTest"
    test_root="$temp/Test Data/采访工作"
    INTERVIEW_DESK_ROOT="$test_root" "$temp/BridgeTest" "$stage" "$test_root"
fi

if [[ -d "$out" ]]; then
    mv "$out" "$temp/previous.app"
fi
mv "$stage" "$out"
echo "$out"
