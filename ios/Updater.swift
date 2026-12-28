// Hot updates: newer web files from the website are used in place of the bundled ones, without reinstalling.
// A download takes effect on the next open. One that fails to start twice is thrown away; the bundled copy always works.
import Foundation

enum Updater {
    private static let site = URL(string: "https://gojomotion.github.io/Gojo-motion/hot/")!
    private static let files = ["GojoMotion.html", "ai/engine.js"]
    private static let fm = FileManager.default
    private static let prefs = UserDefaults.standard
    private static var support: URL { fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0] }
    private static var live: URL { support.appendingPathComponent("web") }
    private static var next: URL { support.appendingPathComponent("web-next") }

    private static func read(_ url: URL) -> String? { (try? String(contentsOf: url, encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines) }
    private static var bundled: String { Bundle.main.url(forResource: "version", withExtension: "txt").flatMap(read) ?? "0" }
    private static func newer(_ a: String, _ b: String) -> Bool { a.compare(b, options: .numeric) == .orderedDescending }

    /// The folder to load the app from this time.
    static func choose() -> URL {
        promote()
        let shipped = Bundle.main.bundleURL
        guard let version = read(live.appendingPathComponent("version.txt")), newer(version, bundled), version != prefs.string(forKey: "badUpdate") else { return shipped }
        let tries = prefs.integer(forKey: "updateTries")
        if tries >= 2 {
            prefs.set(version, forKey: "badUpdate")
            prefs.removeObject(forKey: "updateTries")
            try? fm.removeItem(at: live)
            return shipped
        }
        prefs.set(tries + 1, forKey: "updateTries")
        return live
    }

    static func booted() { prefs.removeObject(forKey: "updateTries") }

    /// Puts a finished download in place, beside a copy of the bundled AI files it loads.
    private static func promote() {
        guard let version = read(next.appendingPathComponent("version.txt")) else { return }
        do {
            try? fm.removeItem(at: live)
            try fm.createDirectory(at: live, withIntermediateDirectories: true)
            try fm.copyItem(at: Bundle.main.bundleURL.appendingPathComponent("ai"), to: live.appendingPathComponent("ai"))
            for name in files + ["version.txt"] {
                let to = live.appendingPathComponent(name)
                try? fm.removeItem(at: to)
                try fm.moveItem(at: next.appendingPathComponent(name), to: to)
            }
            prefs.removeObject(forKey: "updateTries")
        } catch {
            NSLog("Update to \(version) failed: \(error)")
            try? fm.removeItem(at: live)
        }
        try? fm.removeItem(at: next)
    }

    private static func fetch(_ name: String) async throws -> Data {
        var request = URLRequest(url: site.appendingPathComponent(name))
        request.cachePolicy = .reloadIgnoringLocalCacheData
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        return data
    }

    /// Looks for a newer version in the background. Offline or a broken download changes nothing.
    static func check() {
        Task.detached {
            guard let data = try? await fetch("version.txt"), let version = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines),
                  version.range(of: "^[0-9.]+$", options: .regularExpression) != nil, newer(version, bundled), version != prefs.string(forKey: "badUpdate"),
                  read(live.appendingPathComponent("version.txt")).map({ newer(version, $0) }) ?? true else { return }
            let part = support.appendingPathComponent("web-part")
            try? fm.removeItem(at: part)
            do {
                try fm.createDirectory(at: part.appendingPathComponent("ai"), withIntermediateDirectories: true)
                for name in files { try await fetch(name).write(to: part.appendingPathComponent(name)) }
                guard let page = read(part.appendingPathComponent("GojoMotion.html")), page.utf8.count > 500_000, page.hasSuffix("</html>") else { return }
                try version.write(to: part.appendingPathComponent("version.txt"), atomically: true, encoding: .utf8)
                try? fm.removeItem(at: next)
                try fm.moveItem(at: part, to: next)
            } catch {}
        }
    }
}
