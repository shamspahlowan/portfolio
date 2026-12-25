// Prints the facts page to the CV file. Mac only. Run `npm run cv` while `npm run dev` is on.
import WebKit

final class Printer: NSObject, WKNavigationDelegate {
  let out = URL(fileURLWithPath: CommandLine.arguments[1])
  let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 595, height: 842))
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 595, height: 842), styleMask: [], backing: .buffered, defer: false)

  func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) {
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { // the fonts
      let info = NSPrintInfo()
      info.paperSize = NSSize(width: 595, height: 842)
      (info.topMargin, info.bottomMargin, info.leftMargin, info.rightMargin) = (36, 36, 42, 42)
      info.isVerticallyCentered = false
      info.jobDisposition = .save
      info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = self.out
      let job = web.printOperation(with: info)
      job.showsPrintPanel = false
      job.showsProgressPanel = false
      job.view?.frame = web.bounds
      job.runModal(for: self.window, delegate: self, didRun: #selector(self.done), contextInfo: nil)
    }
  }
  func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    print("Can't open the facts page. Is `npm run dev` on? \(error.localizedDescription)")
    exit(1)
  }
  @objc func done(_ job: NSPrintOperation, success: Bool, contextInfo: UnsafeMutableRawPointer?) {
    print(success ? "Saved \(out.path)" : "Printing failed")
    exit(success ? 0 : 1)
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let printer = Printer()
printer.window.contentView = printer.web
printer.web.navigationDelegate = printer
printer.web.load(URLRequest(url: URL(string: "http://localhost:4323/facts/")!))
app.run()
