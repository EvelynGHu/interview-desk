import Cocoa
import WebKit

/// An ordinary website gets its own WKWebView, never the local desk's script
/// handler, file access, or project state. Only an explicit capture and return
/// passes rendered material back to the trusted application for review.
@MainActor
final class ResearchBrowser: NSObject, WKNavigationDelegate, WKUIDelegate, NSWindowDelegate {
    private static let limit = 6
    private let sheet = NSWindow(contentRect: .zero, styleMask: [.titled, .closable, .resizable],
                                 backing: .buffered, defer: false)
    private let web: WKWebView
    private let address = NSTextField(labelWithString: "")
    private let status = NSTextField(labelWithString: "")
    private let capture = NSButton(title: "收录这一屏", target: nil, action: nil)
    private let series = NSButton(title: "连续收录 3 屏", target: nil, action: nil)
    private let undo = NSButton(title: "撤回上一屏", target: nil, action: nil)
    private let done = NSButton(title: "带回采访台", target: nil, action: nil)
    private var pages: [Payload] = []
    private var thumbnails: [Data] = []
    private var completion: (([Payload]) -> Void)?
    private var ready = false
    private var collecting: Task<Void, Never>?
    private var busy: Bool { collecting != nil }
    private var continuous = false
    private var generation = 0
    private var urlChange: NSKeyValueObservation?

    override init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // Separate from the non-persistent desk view.
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.mediaTypesRequiringUserActionForPlayback = .all
        web = WKWebView(frame: .zero, configuration: config)
        super.init()
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        sheet.title = "深度研究 · 浏览公开资料"
        sheet.isReleasedWhenClosed = false
        sheet.delegate = self
        sheet.tabbingMode = .disallowed
        setupControls()
        urlChange = web.observe(\.url, options: [.new]) { [weak self] _, _ in
            DispatchQueue.main.async { self?.showAddress() }
        }
    }

    // Reject file/app links, userinfo, IP literals (including browser numeric
    // IPv4 spellings), local-use names and custom ports. Check redirects too.
    nonisolated static func allowed(_ url: URL?) -> Bool {
        guard let url, url.scheme?.lowercased() == "https",
              url.user == nil, url.password == nil, url.port == nil || url.port == 443,
              let host = url.host?.lowercased(), host.count <= 253 else { return false }
        let parts = host.split(separator: ".", omittingEmptySubsequences: false)
        let local = ["local", "localhost", "localdomain", "lan", "internal", "intranet",
                     "arpa", "home", "corp", "onion", "invalid", "test"]
        guard parts.count > 1, let tld = parts.last, !local.contains(String(tld)),
              tld.count >= 2, tld.first?.isLetter == true else { return false }
        return parts.allSatisfy { part in
            !part.isEmpty && part.count <= 63 && part.first != "-" && part.last != "-" &&
            part.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }
        }
    }

    // Query parameters, fragments and path parameters can contain login or
    // share credentials. The unmodified URL stays inside WebKit.
    nonisolated static func source(_ url: URL?) -> String? {
        guard allowed(url), let url, var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
        else { return nil }
        parts.query = nil
        parts.fragment = nil
        let path = parts.percentEncodedPath
        if path.count > 1024 || parts.path.contains(";") ||
            parts.path.range(of: #"/(token|auth|session|reset|callback|verify|sso)/|[a-z0-9_-]{48}"#,
                             options: [.caseInsensitive, .regularExpression]) != nil {
            parts.percentEncodedPath = "/"
        }
        return parts.string
    }

    private func setupControls() {
        let back = NSButton(title: "返回", target: self, action: #selector(goBack))
        let reload = NSButton(title: "重新加载", target: self, action: #selector(retry))
        let cancel = NSButton(title: "取消", target: self, action: #selector(cancelReading))
        cancel.keyEquivalent = "\u{1b}"
        capture.target = self
        capture.action = #selector(collect)
        series.target = self
        series.action = #selector(collectSeveral)
        series.toolTip = "收录当前屏，再向下滚动最多两屏。途中可停止。"
        undo.target = self
        undo.action = #selector(removeLast)
        done.target = self
        done.action = #selector(accept)
        done.bezelColor = .systemTeal
        let hint = NSTextField(labelWithString: "连续收录包含本屏并自动向下翻页。请避开登录、验证码和私人信息。带回后可再核对。")
        hint.textColor = .secondaryLabelColor
        hint.font = .systemFont(ofSize: 12)
        for label in [address, status, hint] {
            label.lineBreakMode = .byTruncatingTail
            label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
            label.setContentHuggingPriority(.defaultLow, for: .horizontal)
        }
        address.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        address.setContentHuggingPriority(.init(100), for: .horizontal)
        for button in [back, reload, capture, series, undo, cancel, done] {
            button.setContentHuggingPriority(.required, for: .horizontal)
        }
        address.textColor = .secondaryLabelColor
        address.isSelectable = true
        let top = NSStackView(views: [back, reload, address, capture, series])
        let bottom = NSStackView(views: [status, undo, cancel, done])
        let view = NSView(frame: .zero)
        for row in [top, bottom] {
            row.spacing = 10
            row.alignment = .centerY
            row.detachesHiddenViews = false
            row.setHuggingPriority(.defaultLow, for: .horizontal)
        }
        for part in [top, web, hint, bottom] {
            part.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(part)
            let inset: CGFloat = part === web ? 0 : 16
            NSLayoutConstraint.activate([
                part.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: inset),
                part.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -inset)
            ])
        }
        NSLayoutConstraint.activate([
            top.topAnchor.constraint(equalTo: view.topAnchor, constant: 12),
            web.topAnchor.constraint(equalTo: top.bottomAnchor, constant: 10),
            hint.topAnchor.constraint(equalTo: web.bottomAnchor, constant: 10),
            bottom.topAnchor.constraint(equalTo: hint.bottomAnchor, constant: 6),
            bottom.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -12)
        ])
        sheet.contentView = view
        sheet.contentMinSize = NSSize(width: 670, height: 410)
    }

    func present(_ url: URL, in parent: NSWindow, completion: @escaping ([Payload]) -> Void) {
        self.completion = completion
        let area = parent.screen?.visibleFrame.size ?? parent.frame.size
        sheet.setContentSize(NSSize(width: min(1240, area.width - 60),
                                    height: min(860, area.height - 100)))
        parent.beginSheet(sheet) { [weak self] _ in self?.cancelReading() }
        update("正在打开网页…")
        web.load(URLRequest(url: url))
    }

    private func update(_ message: String) {
        capture.isEnabled = ready && !busy && pages.count < Self.limit
        series.isEnabled = continuous || (capture.isEnabled && pages.count + 1 < Self.limit)
        series.title = continuous ? "停止连续收录" : "连续收录 \(pages.count == 4 ? 2 : 3) 屏"
        undo.isEnabled = !busy && !pages.isEmpty
        done.isEnabled = undo.isEnabled
        status.stringValue = "已收录 \(pages.count)/\(Self.limit) 屏　" + message
        status.toolTip = status.stringValue
        showAddress()
    }

    private func showAddress() {
        address.stringValue = Self.source(web.url) ?? ""
    }

    @objc private func goBack() {
        if web.canGoBack { web.goBack() } else { update("已经是第一页了。") }
    }

    @objc private func retry() { web.reload() }

    @objc private func removeLast() {
        guard !busy, !pages.isEmpty else { return }
        pages.removeLast()
        thumbnails.removeLast()
        update("已撤回上一屏，可重新收录。")
    }

    @objc private func accept() { if !busy && !pages.isEmpty { finish(pages) } }
    @objc func cancelReading() { finish([]) }
    func windowShouldClose(_ sender: NSWindow) -> Bool { cancelReading(); return false }

    private func finish(_ result: [Payload]) {
        guard let reply = completion else { return }
        completion = nil
        collecting?.cancel()
        urlChange = nil
        web.navigationDelegate = nil
        web.uiDelegate = nil
        web.stopLoading()
        sheet.sheetParent?.endSheet(sheet)
        pages.removeAll()
        thumbnails.removeAll()
        reply(result)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard Self.allowed(action.request.url), !action.shouldPerformDownload else {
            decisionHandler(.cancel)
            if action.targetFrame?.isMainFrame == true && action.navigationType == .linkActivated {
                update("仅支持公开的 HTTPS 网页。")
            }
            return
        }
        if action.targetFrame == nil {
            decisionHandler(.cancel)
            // Some social sites open post details with window.open from a
            // click instead of an anchor. WebKit blocks unprompted popups.
            if action.sourceFrame.isMainFrame && action.request.httpMethod == "GET" {
                webView.load(action.request)
            }
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(Self.allowed(response.response.url) && response.canShowMIMEType ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        completionHandler(nil)
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void) {
        decisionHandler(.deny)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        generation += 1
        ready = false
        update("正在加载…")
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        ready = Self.allowed(webView.url)
        update("等图片显示完整后再收录。需要登录时请自行完成。")
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        ready = false
        update("网页未打开。请检查网络，或换一个公开链接。")
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { update("网页加载中断，可重新加载。") }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        generation += 1
        ready = false
        update("网页意外关闭，请重新加载。")
    }

    // Run in WebKit's isolated client world. Inspect text nodes displayed in
    // this viewport, not HTML, form values, links, site scripts or storage.
    // A screenshot covers image-only posts and text rendered onto a canvas.
    private static let visibleText = #"""
    (() => {
      const intersects = r => r.bottom > 0 && r.right > 0 && r.top < innerHeight &&
        r.left < innerWidth && r.width > 0 && r.height > 0;
      const visible = el => {
        if (!intersects(el.getBoundingClientRect())) return false;
        const s = getComputedStyle(el);
        return s.visibility === 'visible' && Number(s.opacity) > 0;
      };
      if (!document.body || /\/(login|signin|sign-in|passport|oauth2?|accounts?|auth|reset-password)(?:[./]|$)/i.test(location.pathname))
        return null;
      for (const el of document.querySelectorAll(
        'input,iframe,form,[role=dialog],[aria-modal=true],[class*=login i],img[alt*=二维码]')) {
        if (!visible(el)) continue;
        if (el.matches('input,iframe')) {
          if (el.matches('input[type=password],input[type=tel],input[type=email],input[autocomplete=one-time-code]') ||
              /登录|手机|验证码|密码|login|auth|captcha|password|otp/i.test(
                [el.name,el.title,el.getAttribute('src')].join(' ')) ||
              /手机号|验证码|密码|登录名|邮箱|账号|password|verification code|otp/i.test(el.placeholder||'')) return null;
        } else if (/扫码登录|二维码登录|验证码登录|密码登录|短信验证|登录二维码|sign in with/i.test(
          (el.alt || el.innerText || '').slice(0,1500))) return null;
      }
      const clean = s => s.replace(/https?:\/\/[^\s?#]+[?#][^\s]*/gi, u => u.split(/[?#]/)[0])
        .replace(/(?:[a-z0-9_]*(?:token|password|session|cookie|api_key))\s*[:=]\s*\S+/gi, '…')
        .replace(/[\u0000-\u001F\u007F]+/g, ' ').trim();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let node, out = '', count = 0;
      while (out.length < 4000 && count++ < 20000 && (node = walker.nextNode())) {
        const el = node.parentElement;
        if (!el || el.isContentEditable || el.closest('script,style,noscript,input,textarea,select,option,[hidden]') ||
            node.length > 4000 || !node.data.trim()) continue;
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect();
        if (!intersects(r) || r.height > innerHeight || !visible(el)) continue;
        const x = (Math.max(0,r.left) + Math.min(innerWidth,r.right)) / 2;
        const y = (Math.max(0,r.top) + Math.min(innerHeight,r.bottom)) / 2;
        const hit = document.elementFromPoint(x,y);
        if (hit && (hit === el || el.contains(hit))) out += clean(node.data) + '\n';
      }
      const clip = (s,n) => s.slice(0,n).replace(/[\uD800-\uDBFF]$/, '');
      return {title:clip(clean(document.title),180),text:clip(out.trim(),4000)};
    })()
    """#

    // Social feeds often scroll inside a large div. Prefer the scrollable
    // viewport under the page content to a sidebar or a hidden background.
    // Only scroll. Never follow links, press buttons or dismiss site prompts.
    private static let settle = #"""
    const root = document.scrollingElement;
    if (!root || !document.body) return 'wait';
    function scrollArea() {
      for (const x of [0.58,0.78,0.42]) {
        for (let el=document.elementFromPoint(innerWidth*x,innerHeight*0.53);
             el && el!==root; el=el.parentElement) {
          if (el.clientHeight > innerHeight*0.4 && el.clientWidth > innerWidth*0.35 &&
              el.scrollHeight > el.clientHeight + 20 &&
              /auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) return el;
        }
      }
      return root;
    }
    const target=scrollArea(), before=target.scrollTop;
    if (advance) {
      const max=target.scrollHeight-target.clientHeight;
      if (max-before < 20 || /hidden|clip/.test(getComputedStyle(target).overflowY)) return 'end';
      const goal=Math.min(max,before+Math.round(target.clientHeight*0.80));
      try { target.scrollTo({top:goal,behavior:'instant'}); }
      catch { target.scrollTop=goal; }
    }
    let last='', stable=0;
    for (let i=0;i<18;i++) {
      await new Promise(resolve=>setTimeout(resolve,160));
      if (!target.isConnected) return 'wait';
      const images=[...document.images].filter(img=>{
        const r=img.getBoundingClientRect();
        return r.top<innerHeight && r.bottom>0 && r.left<innerWidth && r.right>0 &&
          r.width>65 && r.height>45 && getComputedStyle(img).visibility==='visible';
      });
      const layout=[target.scrollTop,target.scrollHeight,...images.map(i=>i.naturalWidth)].join('/');
      stable=layout===last ? stable+1 : 0;
      last=layout;
      if (advance && target.scrollTop-before<10) continue;
      if (document.readyState!=='loading' && stable>=2 && images.every(i=>i.complete)) return 'ready';
    }
    return advance && target.scrollTop-before<10 ? 'end' : 'wait';
    """#

    @objc private func collect() { start(count: 1) }

    @objc private func collectSeveral() {
        if continuous {
            collecting?.cancel()
            series.isEnabled = false
            status.stringValue = "正在停止连续收录…"
        } else { start(count: min(3, Self.limit - pages.count)) }
    }

    private func start(count: Int) {
        guard !busy, ready, completion != nil, pages.count < Self.limit,
              let url = web.url, let source = Self.source(url) else { return }
        let revision = generation
        continuous = count > 1
        collecting = Task { @MainActor in
            var message = "页面已变化。可手动收录当前屏。"
            defer {
                collecting = nil
                continuous = false
                if completion != nil { update(Task.isCancelled ? "已停止，已收录的内容仍保留。" : message) }
            }
            @MainActor func current() -> Bool {
                !Task.isCancelled && completion != nil && revision == generation && web.url == url
            }
            for index in 0..<count {
                guard current() else { return }
                do {
                    if continuous {
                        update("连续收录 \(index + 1)/\(count)，请稍候…")
                        let state = try await web.callAsyncJavaScript(Self.settle, arguments: ["advance": index > 0],
                                                                      in: nil, contentWorld: .defaultClient) as? String
                        guard current() else { return }
                        guard state == "ready" else {
                            message = state == "end" ? "已到页尾。可点开帖子继续收录。" : "页面尚未稳定。可手动收录当前屏。"
                            return
                        }
                    }
                    let result = try await web.evaluateJavaScript(Self.visibleText, in: nil, contentWorld: .defaultClient)
                    guard current() else { return }
                    guard let page = result as? [String: String] else {
                        message = "请先关闭登录提示或完成验证，再收录公开资料。"
                        return
                    }
                    let image = try await web.takeSnapshot(configuration: nil)
                    guard current() else { return }
                    guard let (encoded, preview) = Self.jpeg(image) else {
                        message = "无法生成截图，请调整窗口大小后重试。"
                        return
                    }
                    // Ignore duplicate screens, even if a clock or small
                    // animation has changed. Manual capture permits close-ups.
                    if pages.contains(where: { $0["images"] as? [String] == [encoded] }) ||
                       (continuous && thumbnails.contains(where: { Self.sameFrame($0, preview) })) {
                        if continuous && index == 0 { continue }
                        message = "没有发现新画面。可手动滚动后单独收录。"
                        return
                    }
                    let title = page["title"] ?? ""
                    pages.append(["title": title.isEmpty ? (url.host ?? "网页") : title,
                                  "url": source, "text": page["text"] ?? "", "images": [encoded]])
                    thumbnails.append(preview)
                } catch {
                    message = "本屏未收录。请等待网页加载完成后单独收录。"
                    return
                }
            }
            message = pages.count == Self.limit ? "已达上限。可撤回或带回采访台。" :
                "已收录。可向下滚动或点开另一篇帖子。"
        }
        update("正在读取当前画面…")
    }

    private static func sameFrame(_ lhs: Data, _ rhs: Data) -> Bool {
        var difference = 0
        for (l, r) in zip(lhs, rhs) where abs(Int(l) - Int(r)) > 10 {
            difference += 1
            if difference > lhs.count / 100 { return false }
        }
        return true
    }

    private static func jpeg(_ image: NSImage) -> (String, Data)? {
        guard let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
              cg.width > 0, cg.height > 0,
              let thumb = CGContext(data: nil, width: 128, height: 96, bitsPerComponent: 8,
                                     bytesPerRow: 128, space: CGColorSpaceCreateDeviceGray(),
                                     bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return nil }
        thumb.interpolationQuality = .high
        thumb.draw(cg, in: CGRect(x: 0, y: 0, width: 128, height: 96))
        guard let pixels = thumb.data else { return nil }
        let preview = Data(bytes: pixels, count: 128 * 96)
        for width in [2304, 1600, 1100] {
            let scale = min(1, Double(width) / Double(max(cg.width, cg.height)))
            let w = Int(Double(cg.width) * scale), h = Int(Double(cg.height) * scale)
            guard let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8,
                                          bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                          bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
            context.interpolationQuality = .high
            context.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
            guard let scaled = context.makeImage() else { return nil }
            let bitmap = NSBitmapImageRep(cgImage: scaled)
            for quality in [0.86, 0.68] {
                if let data = bitmap.representation(using: .jpeg, properties: [.compressionFactor: quality]),
                   data.count <= 800 * 1024 {
                    return (data.base64EncodedString(), preview)
                }
            }
        }
        return nil
    }
}
