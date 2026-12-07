import AppKit
import WebKit
import UniformTypeIdentifiers

// The startup indicator follows Work Log's accent, not the macOS system accent.
final class LaunchProgress: NSView {
    var accent = NSColor.systemBlue
    var track = NSColor.gray
    private var timer: Timer?
    private let started = Date()
    override func viewDidMoveToSuperview() {
        super.viewDidMoveToSuperview(); timer?.invalidate(); timer = nil
        if superview != nil { timer = Timer.scheduledTimer(withTimeInterval: 1.0 / 30, repeats: true) { [weak self] _ in self?.needsDisplay = true } }
    }
    override func draw(_ dirtyRect: NSRect) {
        track.setFill(); NSBezierPath(roundedRect: bounds, xRadius: 1.5, yRadius: 1.5).fill()
        let phase = CGFloat((1 - cos(Date().timeIntervalSince(started) * .pi / 1.2)) / 2)
        accent.setFill(); NSBezierPath(roundedRect: NSRect(x: phase * max(0, bounds.width - 35), y: 0, width: 35, height: bounds.height), xRadius: 1.5, yRadius: 1.5).fill()
    }
    deinit { timer?.invalidate() }
}

final class JournalApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    let testing = ProcessInfo.processInfo.environment["WORKJOURNAL_TEST_MODE"] == "1"
    let server = Process()
    var window: NSWindow!
    var web: WKWebView!
    var children: [NSWindow] = []
    var printer: WKWebView?
    var printWindow: NSWindow?
    var printDestination: URL?
    var exportTimer: Timer?
    var exportBusy = false
    var activePrintOperation: NSPrintOperation?
    var origin = "http://127.0.0.1:43171"
    var dataURL: URL!
    var launchOverlay: NSView?
    var launchLogo: NSImageView?
    var launchProgress: LaunchProgress?
    var accentColor = NSColor(calibratedRed: 70/255.0, green: 100/255.0, blue: 83/255.0, alpha: 1)
    func parsedAccent(_ value: String) -> NSColor? {
        guard value.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil, let number = UInt32(value.dropFirst(), radix: 16) else { return nil }
        return NSColor(calibratedRed: CGFloat((number >> 16) & 255)/255, green: CGFloat((number >> 8) & 255)/255, blue: CGFloat(number & 255)/255, alpha: 1)
    }
    var english = false
    var darkMode = false
    func nativeText(_ zh: String, _ en: String) -> String { english ? en : zh }
    func appearanceURL(_ name: String) -> URL { (testing ? dataURL : dataURL.deletingLastPathComponent()).appendingPathComponent("appearance").appendingPathComponent(name) }
    func applyAppearance() {
        let appearance = NSAppearance(named: darkMode ? .darkAqua : .aqua)
        NSApp.appearance = appearance; window?.appearance = appearance
        window?.backgroundColor = darkMode ? NSColor(calibratedWhite: 18/255.0, alpha: 1) : .white
        launchOverlay?.layer?.backgroundColor = window?.backgroundColor.cgColor
        let rgb = accentColor.usingColorSpace(.sRGB) ?? accentColor
        let lightness = (max(rgb.redComponent, max(rgb.greenComponent, rgb.blueComponent)) + min(rgb.redComponent, min(rgb.greenComponent, rgb.blueComponent))) / 2
        launchProgress?.accent = darkMode ? (accentColor.blended(withFraction: 0.45, of: .white) ?? accentColor) : lightness > 0.6 ? (accentColor.blended(withFraction: 0.55, of: .black) ?? accentColor) : accentColor
        launchProgress?.track = NSColor(calibratedWhite: darkMode ? 56/255.0 : 230/255.0, alpha: 1)
        launchProgress?.needsDisplay = true
        if #available(macOS 12.0, *) { web?.underPageBackgroundColor = window?.backgroundColor ?? .white }
    }
    func trace(_ text: String) { if testing { FileHandle.standardError.write(Data((text + "\n").utf8)) } }

    func applicationDidFinishLaunching(_ notification: Notification) {
        trace("native: application launched")
        let env = ProcessInfo.processInfo.environment
        let port = Int(env["WORKJOURNAL_PORT"] ?? "43171") ?? 43171
        origin = "http://127.0.0.1:\(port)"
        dataURL = env["WORKJOURNAL_DATA_DIR"].map { URL(fileURLWithPath: $0) }
            ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("WorkJournal/data")
        english = (try? String(contentsOf: appearanceURL("language.txt"), encoding: .utf8)) == "en"
        darkMode = (try? String(contentsOf: appearanceURL("mode.txt"), encoding: .utf8)) == "dark"
        if let saved = try? String(contentsOf: appearanceURL("color.txt"), encoding: .utf8), let color = parsedAccent(saved.trimmingCharacters(in: .whitespacesAndNewlines)) { accentColor = color }
        if let image = NSImage(contentsOf: appearanceURL("icon.png")) { NSApp.applicationIconImage = image }
        NSApp.appearance = NSAppearance(named: darkMode ? .darkAqua : .aqua)
        let menu = NSMenu(), appItem = NSMenuItem(), appMenu = NSMenu()
        appMenu.addItem(withTitle: nativeText("退出Work Log", "Quit Work Log"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu; menu.addItem(appItem)
        let editItem = NSMenuItem(), editMenu = NSMenu(title: nativeText("编辑", "Edit"))
        for (title, action, key) in [(nativeText("撤销", "Undo"), "undo:", "z"), (nativeText("剪切", "Cut"), "cut:", "x"), (nativeText("复制", "Copy"), "copy:", "c"), (nativeText("粘贴", "Paste"), "paste:", "v"), (nativeText("全选", "Select All"), "selectAll:", "a")] {
            editMenu.addItem(withTitle: title, action: Selector(action), keyEquivalent: key)
        }
        editItem.submenu = editMenu; menu.addItem(editItem); NSApp.mainMenu = menu
        let config = WKWebViewConfiguration()
        if testing { config.websiteDataStore = .nonPersistent() }
        config.userContentController.add(self, name: "journal")
        let bridge = """
        window.workJournalDesktop=true;window.workJournalPlatform="mac";
        window.__workLogErrors=[];window.addEventListener('error',e=>window.__workLogErrors.push(e.message));window.addEventListener('unhandledrejection',e=>window.__workLogErrors.push(String(e.reason)));
        const listeners=new Set();
        window.chrome={webview:{postMessage:m=>{if(m.type==='app-ready')window.__workLogReady=true;window.webkit.messageHandlers.journal.postMessage(m)},addEventListener:(t,f)=>{if(t==='message')listeners.add(f)}}};
        window.__journalNativeResult=m=>listeners.forEach(f=>f({data:m}));
        """
        config.userContentController.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        if testing { config.userContentController.addUserScript(WKUserScript(source: "window.workJournalNativePointerTest=true;", injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self; web.uiDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 850), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        applyAppearance()
        window.title = "Work Log"; window.minSize = NSSize(width: 380, height: 440)
        window.titleVisibility = .hidden; window.titlebarAppearsTransparent = true; window.styleMask.insert(.fullSizeContentView)
        let host = NSView(frame: NSRect(x: 0, y: 0, width: 1280, height: 850))
        web.frame = host.bounds; web.autoresizingMask = [.width, .height]; host.addSubview(web)
        let overlay = NSView(frame: host.bounds); overlay.autoresizingMask = [.width, .height]; overlay.wantsLayer = true
        overlay.layer?.backgroundColor = (window.backgroundColor).cgColor
        let logo = NSImageView(); launchLogo = logo; logo.image = NSApp.applicationIconImage
        logo.widthAnchor.constraint(equalToConstant: 64).isActive = true; logo.heightAnchor.constraint(equalToConstant: 64).isActive = true
        let title = NSTextField(labelWithString: "Work Log"); title.font = .systemFont(ofSize: 22, weight: .medium)
        let status = NSTextField(labelWithString: nativeText("正在打开", "Opening")); status.font = .systemFont(ofSize: 12); status.textColor = .secondaryLabelColor
        let progress = LaunchProgress(); launchProgress = progress; progress.widthAnchor.constraint(equalToConstant: 150).isActive = true; progress.heightAnchor.constraint(equalToConstant: 3).isActive = true
        let stack = NSStackView(views: [logo, title, status, progress]); stack.orientation = .vertical; stack.spacing = 14; stack.translatesAutoresizingMaskIntoConstraints = false
        overlay.addSubview(stack); NSLayoutConstraint.activate([stack.centerXAnchor.constraint(equalTo: overlay.centerXAnchor), stack.centerYAnchor.constraint(equalTo: overlay.centerYAnchor)])
        host.addSubview(overlay); launchOverlay = overlay; applyAppearance()
        window.contentView = host; window.center()
        window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
        Task { await start(port: port) }
    }

    @MainActor func start(port: Int) async {
        do {
            try FileManager.default.createDirectory(at: dataURL, withIntermediateDirectories: true)
            guard let resources = Bundle.main.resourceURL else { throw failure(nativeText("安装文件不完整", "The installation is incomplete.")) }
            let appRoot = resources.appendingPathComponent("app"), token = UUID().uuidString
            server.executableURL = resources.appendingPathComponent("runtime/node")
            server.arguments = [appRoot.appendingPathComponent("server/index.js").path]
            server.currentDirectoryURL = appRoot
            var env = ProcessInfo.processInfo.environment
            env["PORT"] = String(port); env["DATA_DIR"] = dataURL.path
            env["PARENT_PID"] = String(ProcessInfo.processInfo.processIdentifier); env["INSTANCE_TOKEN"] = token
            // Do not inherit Node injection flags from a developer's shell.
            env.removeValue(forKey: "NODE_OPTIONS"); server.environment = env
            server.standardOutput = FileHandle.nullDevice; server.standardError = FileHandle.nullDevice
            try server.run()
            let session = URLSession(configuration: { let c = URLSessionConfiguration.ephemeral; c.timeoutIntervalForRequest = 1; return c }())
            defer { session.invalidateAndCancel() }
            var ready = false
            for _ in 0..<100 {
                if !server.isRunning { throw failure(nativeText("本机服务无法启动，请检查是否已有Work Log正在运行。", "The local service could not start. Check whether Work Log is already running.")) }
                if let (bytes, _) = try? await session.data(from: URL(string: origin + "/api/status")!),
                   let status = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any], status["instance"] as? String == token { ready = true; break }
                try await Task.sleep(nanoseconds: 100_000_000)
            }
            guard ready else { throw failure(nativeText("启动超时，请关闭后重新打开。", "Startup timed out. Close Work Log and try again.")) }
            trace("native: backend ready")
            web.load(URLRequest(url: URL(string: origin)!))
            if testing { await smoke() }
        } catch { failStartup(error) }
    }
    func failure(_ text: String) -> NSError { NSError(domain: "WorkJournal", code: 1, userInfo: [NSLocalizedDescriptionKey: text]) }
    func failStartup(_ error: Error) {
        trace("native failure: \(error)")
        if testing { try? String(describing: error).write(to: dataURL.appendingPathComponent("smoke-error.txt"), atomically: true, encoding: .utf8) }
        else { let a = NSAlert(); a.messageText = nativeText("无法打开Work Log", "Unable to open Work Log"); a.informativeText = error.localizedDescription; a.runModal() }
        NSApp.terminate(nil)
    }
    func local(_ url: URL?) -> Bool { guard let url = url else { return false }; return url.scheme == "http" && url.host == "127.0.0.1" && url.port == URL(string: origin)?.port }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) { if server.isRunning { server.terminate() } }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if webView === printer { decisionHandler(action.request.url?.absoluteString == "about:blank" || local(action.request.url) ? .allow : .cancel); return }
        let blob = action.request.url?.absoluteString.hasPrefix("blob:" + origin + "/") == true
        guard local(action.request.url) || blob else { decisionHandler(.cancel); return }
        decisionHandler(action.shouldPerformDownload ? .download : .allow)
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let attachment = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") == true
        decisionHandler(response.canShowMIMEType && !attachment ? .allow : .download)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let name = (suggestedFilename as NSString).lastPathComponent
        if testing { completionHandler(dataURL.appendingPathComponent(name)); return }
        let panel = NSSavePanel(); panel.nameFieldStringValue = name
        panel.begin { result in completionHandler(result == .OK ? panel.url : nil) }
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel(); panel.allowsMultipleSelection = parameters.allowsMultipleSelection; panel.canChooseDirectories = false
        panel.begin { result in completionHandler(result == .OK ? panel.urls : nil) }
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard local(action.request.url) else { return nil }
        let viewer = WKWebView(frame: .zero, configuration: configuration); viewer.navigationDelegate = self; viewer.uiDelegate = self
        let child = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 900, height: 700), styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        child.title = nativeText("附件 · Work Log", "Attachment · Work Log"); child.contentView = viewer; child.isReleasedWhenClosed = false
        children.removeAll { !$0.isVisible }; children.append(child); child.center(); child.makeKeyAndOrderFront(nil); return viewer
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, local(message.frameInfo.request.url), message.webView === web,
              let body = message.body as? [String: Any] else { return }
        if testing, body["type"] as? String == "test-pointer-click" {
            Task { await testPointerClick(body) }; return
        }
        if body["type"] as? String == "app-ready" { launchOverlay?.removeFromSuperview(); launchOverlay = nil; launchLogo = nil; launchProgress = nil; return }
        if body["type"] as? String == "set-preferences", let mode = body["mode"] as? String, let language = body["language"] as? String, ["dark", "light"].contains(mode), ["en", "zh-CN"].contains(language) {
            darkMode = mode == "dark"; english = language == "en"
            try? FileManager.default.createDirectory(at: appearanceURL("mode.txt").deletingLastPathComponent(), withIntermediateDirectories: true)
            try? mode.write(to: appearanceURL("mode.txt"), atomically: true, encoding: .utf8)
            try? language.write(to: appearanceURL("language.txt"), atomically: true, encoding: .utf8)
            applyAppearance()
            if let items = NSApp.mainMenu?.items, items.count > 1 {
                items[0].submenu?.items.first?.title = nativeText("退出Work Log", "Quit Work Log")
                items[1].submenu?.title = nativeText("编辑", "Edit")
                let labels = [("撤销", "Undo"), ("剪切", "Cut"), ("复制", "Copy"), ("粘贴", "Paste"), ("全选", "Select All")]
                for (i, label) in labels.enumerated() { items[1].submenu?.items[i].title = nativeText(label.0, label.1) }
            }
            return
        }
        if body["type"] as? String == "set-theme" {
            if let value = body["color"] as? String, let color = parsedAccent(value),
               let encoded = body["png"] as? String, encoded.count < 150000,
               let data = Data(base64Encoded: encoded), let icon = NSImage(data: data) {
                accentColor = color; NSApp.applicationIconImage = icon; launchLogo?.image = icon
                try? FileManager.default.createDirectory(at: appearanceURL("color.txt").deletingLastPathComponent(), withIntermediateDirectories: true)
                try? data.write(to: appearanceURL("icon.png"), options: .atomic)
                try? value.write(to: appearanceURL("color.txt"), atomically: true, encoding: .utf8)
                applyAppearance()
            }
            return
        }
        guard body["type"] as? String == "export-report", let html = body["html"] as? String, let title = body["title"] as? String else { return }
        guard !exportBusy else { return }; exportBusy = true
        guard html.utf8.count < 12_000_000 else { finishExport(false, "所选内容过多，请分批导出。"); return }
        if testing { renderPDF(html, destination: dataURL.appendingPathComponent("report.pdf")); return }
        let panel = NSSavePanel(); panel.allowedContentTypes = [.pdf]
        panel.nameFieldStringValue = String(title.prefix(80)).replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: ":", with: "_") + ".pdf"
        panel.beginSheetModal(for: window) { result in
            if result == .OK, let url = panel.url { self.renderPDF(html, destination: url) }
            else { self.finishExport(false, "已取消导出") }
        }
    }
    func renderPDF(_ html: String, destination: URL) {
        printDestination = destination
        let config = WKWebViewConfiguration(); config.defaultWebpagePreferences.allowsContentJavaScript = false
        printer = WKWebView(frame: NSRect(x: 0, y: 0, width: 794, height: 1123), configuration: config)
        printWindow = NSWindow(contentRect: printer!.frame, styleMask: [], backing: .buffered, defer: false)
        printWindow?.isReleasedWhenClosed = false
        printWindow?.contentView = printer; printer?.navigationDelegate = self
        printer?.loadHTMLString(html, baseURL: URL(string: origin))
        exportTimer = Timer.scheduledTimer(withTimeInterval: 25, repeats: false) { _ in self.finishExport(false, "PDF 排版超时，请重试") }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        trace("native: navigation finished \(webView.url?.absoluteString ?? "none")")
        guard webView === printer, let destination = printDestination else { return }
        let info = NSPrintInfo(); info.paperSize = NSSize(width: 595.276, height: 841.89)
        info.topMargin = 0; info.bottomMargin = 0; info.leftMargin = 0; info.rightMargin = 0
        info.horizontalPagination = .fit; info.verticalPagination = .automatic
        info.isHorizontallyCentered = false; info.isVerticallyCentered = false
        info.jobDisposition = .save; info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = destination
        let operation = webView.printOperation(with: info); operation.showsPrintPanel = false; operation.showsProgressPanel = false
        activePrintOperation = operation
        operation.runModal(for: window, delegate: self, didRun: #selector(printFinished(_:success:contextInfo:)), contextInfo: nil)
    }
    @objc func printFinished(_ operation: NSPrintOperation, success: Bool, contextInfo: UnsafeMutableRawPointer?) {
        let ok = success && printDestination.map { FileManager.default.fileExists(atPath: $0.path) } == true
        // Keep WebKit's print view alive until AppKit has unwound its completion callback.
        DispatchQueue.main.async {
            self.activePrintOperation = nil
            self.finishExport(ok, ok ? "PDF 已保存" : "PDF 导出未完成，请重试")
        }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { if webView === printer { finishExport(false, "PDF 排版失败，请重试") } }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { if webView === printer { finishExport(false, "PDF 排版失败，请重试") } }
    func finishExport(_ success: Bool, _ message: String) {
        exportTimer?.invalidate(); exportTimer = nil; exportBusy = false
        printer?.stopLoading(); printer = nil; printWindow?.close(); printWindow = nil; printDestination = nil
        if let bytes = try? JSONSerialization.data(withJSONObject: ["type": "report-result", "success": success, "message": message]), let encoded = String(data: bytes, encoding: .utf8) {
            web.evaluateJavaScript("window.__journalNativeResult(\(encoded))", completionHandler: nil)
        }
    }
    @MainActor func waitScript(_ expression: String) async throws {
        for attempt in 0..<450 {
            if let result = try? await web.evaluateJavaScript(expression), result as? Bool == true { return }
            if attempt % 100 == 0 {
                let state = try? await web.evaluateJavaScript("JSON.stringify({ready:window.__workLogReady,errors:window.__workLogErrors,form:!!document.querySelector('#record-form'),theme:getComputedStyle(document.documentElement).getPropertyValue('--green')})")
                trace("native: waiting \(expression) \(String(describing: state))")
            }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        throw failure("Desktop test timed out: " + expression)
    }
    // Test-only AppKit event delivery. This exercises WebKit's trusted input
    // path; it never invokes DOM click(), requestSubmit(), or an onsubmit handler.
    @MainActor func testPointerClick(_ body: [String: Any]) async {
        guard testing else { return }
        let request = body["requestId"] as? String ?? "missing"
        var result: [String: Any] = ["type": "test-pointer-result", "requestId": request, "success": false]
        if let x = (body["x"] as? NSNumber)?.doubleValue, let y = (body["y"] as? NSNumber)?.doubleValue,
           let width = (body["viewportWidth"] as? NSNumber)?.doubleValue, let height = (body["viewportHeight"] as? NSNumber)?.doubleValue,
           x.isFinite, y.isFinite, width.isFinite, height.isFinite, width > 0, height > 0,
           x >= 0, y >= 0, x < width, y < height {
            window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
            let localX = CGFloat(x / width) * web.bounds.width
            let localY = CGFloat(y / height) * web.bounds.height
            let point = web.convert(NSPoint(x: localX, y: web.isFlipped ? localY : web.bounds.height - localY), to: nil)
            let timestamp = ProcessInfo.processInfo.systemUptime
            if let down = NSEvent.mouseEvent(with: .leftMouseDown, location: point, modifierFlags: [], timestamp: timestamp, windowNumber: window.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: 1),
               let up = NSEvent.mouseEvent(with: .leftMouseUp, location: point, modifierFlags: [], timestamp: timestamp + 0.06, windowNumber: window.windowNumber, context: nil, eventNumber: 2, clickCount: 1, pressure: 0) {
                window.sendEvent(down)
                try? await Task.sleep(nanoseconds: 60_000_000)
                window.sendEvent(up)
                try? await Task.sleep(nanoseconds: 80_000_000)
                result["success"] = true
                result["windowPoint"] = [Double(point.x), Double(point.y)]
                result["webFlipped"] = web.isFlipped
                result["windowKey"] = window.isKeyWindow
            } else { result["error"] = "AppKit did not create mouse events" }
        } else { result["error"] = "Invalid test pointer coordinates" }
        if let bytes = try? JSONSerialization.data(withJSONObject: result), let encoded = String(data: bytes, encoding: .utf8) {
            _ = try? await web.evaluateJavaScript("window.__journalNativeResult(\(encoded))")
        }
    }
    @MainActor func saveTestEvidence() async {
        guard testing, web != nil else { return }
        let script = """
        JSON.stringify({result:window.__desktopTestResult,diagnostics:window.__desktopTestDiagnostics,errors:window.__workLogErrors,url:location.href,readyState:document.readyState,visibility:document.visibilityState,focused:document.hasFocus(),userAgent:navigator.userAgent,viewport:{width:innerWidth,height:innerHeight},openDialogs:[...document.querySelectorAll('dialog[open]')].map(e=>e.outerHTML),taskForm:document.querySelector('#task-form')?.outerHTML})
        """
        if let value = try? await web.evaluateJavaScript(script), let json = value as? String {
            try? json.write(to: dataURL.appendingPathComponent("smoke-dom-diagnostics.json"), atomically: true, encoding: .utf8)
        }
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            let configuration = WKSnapshotConfiguration(); configuration.afterScreenUpdates = true
            web.takeSnapshot(with: configuration) { image, error in
                if let tiff = image?.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff), let png = bitmap.representation(using: .png, properties: [:]) {
                    try? png.write(to: self.dataURL.appendingPathComponent("smoke-native.png"))
                } else if let error = error { self.trace("native: screenshot failed \(error)") }
                continuation.resume()
            }
        }
    }
    @MainActor func smoke() async {
        do {
            try await waitScript("window.__workLogReady === true && !!document.querySelector('#record-form')")
            trace("native: frontend ready; running smoke")
            let path = ProcessInfo.processInfo.environment["WORKJOURNAL_TEST_SCRIPT"]!
            let script = try String(contentsOfFile: path, encoding: .utf8)
            _ = try await web.evaluateJavaScript(script + "\n;void 0;")
            try await waitScript("!!window.__desktopTestDone")
            let result = try await web.evaluateJavaScript("JSON.stringify(window.__desktopTestResult)") as? String ?? "{}"
            try result.write(to: dataURL.appendingPathComponent("smoke-result.json"), atomically: true, encoding: .utf8)
            await saveTestEvidence()
            NSApp.terminate(nil)
        } catch { await saveTestEvidence(); failStartup(error) }
    }
}

let application = NSApplication.shared
let delegate = JournalApp()
application.setActivationPolicy(.regular)
application.delegate = delegate
application.run()

