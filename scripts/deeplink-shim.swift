// Deep-link shim for Cadence dev mode.
// Receives cadence:// Apple Event URLs and forwards them to the
// dev server's localhost:8429 callback endpoint, then exits.

import Cocoa

class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        // Register URL handler
        NSAppleEventManager.shared().setEventHandler(
            self,
            andSelector: #selector(handleURL(_:withReply:)),
            forEventClass: AEEventClass(kInternetEventClass),
            andEventID: AEEventID(kAEGetURL)
        )
        // If no URL arrives within 2 seconds, quit
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
            NSApplication.shared.terminate(nil)
        }
    }

    @objc func handleURL(_ event: NSAppleEventDescriptor, withReply reply: NSAppleEventDescriptor) {
        guard let urlString = event.paramDescriptor(forKeyword: AEKeyword(keyDirectObject))?.stringValue,
              urlString.hasPrefix("cadence://") else {
            NSApplication.shared.terminate(nil)
            return
        }
        // Convert cadence://auth/callback?... to http://127.0.0.1:8429/auth/callback?...
        let path = String(urlString.dropFirst("cadence://".count))
        let localURL = "http://127.0.0.1:8429/\(path)"
        if let url = URL(string: localURL) {
            let task = URLSession.shared.dataTask(with: url) { _, _, _ in
                DispatchQueue.main.async {
                    NSApplication.shared.terminate(nil)
                }
            }
            task.resume()
        } else {
            NSApplication.shared.terminate(nil)
        }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
