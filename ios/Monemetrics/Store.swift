import Foundation
import Security
import SwiftUI

/// The Monemetrics token, kept in the Keychain on this phone only.
enum Keychain {
    private static let service = "com.capemountco.monemetrics.ios"
    private static let account = "token"

    static func read() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data,
              let text = String(data: data, encoding: .utf8),
              !text.isEmpty
        else { return nil }
        return text
    }

    static func save(_ token: String) {
        let base: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(base as CFDictionary)
        guard !token.isEmpty else { return }
        var add = base
        add[kSecValueData as String] = Data(token.utf8)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }
}

/// The trades, from the backend's history only (GET /api/kalshi/history).
/// This app never calls the trading step or sells: trading runs on the
/// server, and extra callers there cause rate-limit failures.
@MainActor
final class Store: ObservableObject {
    static let defaultBase = "https://edart-api.lovable.app"
    /// Automatic refreshes come at most this often.
    static let refreshEvery: TimeInterval = 60

    @Published private(set) var trades: [Trade] = []
    /// When the current setup (the trading rules now in force) began, as
    /// the backend says; nil when it doesn't.
    @Published private(set) var setupSince: Date?
    @Published private(set) var loading = false
    @Published private(set) var error: String?
    @Published private(set) var updated: Date?
    @Published private(set) var hasToken: Bool = Keychain.read() != nil
    /// The token in use came built into this app (not pasted in More).
    @Published private(set) var usingBuiltInToken = UserDefaults.standard.bool(forKey: Store.builtInFlag)
    @Published var now = Date()

    /// Info.plist key the iPhone build fills from the MONEMETRICS_VIEW_TOKEN
    /// Actions secret; empty when that secret isn't set.
    static let bundledTokenKey = "MonemetricsBundledToken"
    private static let builtInFlag = "tokenIsBuiltIn"
    /// Set when the built-in token was removed in More, so it isn't put back.
    private static let builtInRemovedFlag = "builtInTokenRemoved"

    init() {
        Store.installBundledTokenIfNeeded()
        hasToken = Keychain.read() != nil
        usingBuiltInToken = hasToken && UserDefaults.standard.bool(forKey: Store.builtInFlag)
    }

    /// With no token in the Keychain, save the built-in one there (once).
    private static func installBundledTokenIfNeeded() {
        guard Keychain.read() == nil,
              !UserDefaults.standard.bool(forKey: builtInRemovedFlag),
              let raw = Bundle.main.object(forInfoDictionaryKey: bundledTokenKey) as? String
        else { return }
        let token = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !token.isEmpty, !token.hasPrefix("$(") else { return }
        Keychain.save(token)
        if Keychain.read() != nil {
            UserDefaults.standard.set(true, forKey: builtInFlag)
        }
    }

    /// Trades have loaded at least once with the current token, so the
    /// figures on screen are real.
    var hasData: Bool { hasToken && updated != nil }

    /// LIVE: a successful fetch in the last two minutes.
    var isLive: Bool {
        guard hasToken, error == nil, let updated else { return false }
        return now.timeIntervalSince(updated) < 120
    }

    /// How many days of history to ask for: enough to reach back to the
    /// setup's start.
    private(set) var days = 2

    var base: String {
        get { UserDefaults.standard.string(forKey: "apiBase") ?? Store.defaultBase }
        set {
            let trimmed = newValue.trimmingCharacters(in: .whitespacesAndNewlines)
                .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if trimmed.isEmpty || trimmed == Store.defaultBase {
                UserDefaults.standard.removeObject(forKey: "apiBase")
            } else {
                UserDefaults.standard.set(trimmed, forKey: "apiBase")
            }
            objectWillChange.send()
        }
    }

    /// Save a pasted token, or with "", remove the token. Either way the
    /// built-in one stops being used, and what was loaded is cleared.
    func setToken(_ token: String) {
        let trimmed = token.trimmingCharacters(in: .whitespacesAndNewlines)
        Keychain.save(trimmed)
        hasToken = Keychain.read() != nil
        if usingBuiltInToken && trimmed.isEmpty {
            UserDefaults.standard.set(true, forKey: Store.builtInRemovedFlag)
        }
        UserDefaults.standard.set(false, forKey: Store.builtInFlag)
        usingBuiltInToken = false
        trades = []
        setupSince = nil
        updated = nil
        error = nil
        days = 2
    }

    /// Refresh unless the last one was under a minute ago.
    func refreshIfDue() async {
        now = Date()
        if let updated, Date().timeIntervalSince(updated) < Store.refreshEvery { return }
        await load()
    }

    /// Refresh now (pull to refresh, Save in More).
    func load() async {
        now = Date()
        guard let token = Keychain.read() else {
            hasToken = false
            error = nil
            return
        }
        hasToken = true
        guard var parts = URLComponents(string: base + "/api/kalshi/history") else {
            error = "That service address doesn’t look right. Check it in More."
            return
        }
        parts.queryItems = [
            URLQueryItem(name: "days", value: String(days)),
            URLQueryItem(name: "tz", value: TimeZone.current.identifier),
        ]
        guard let url = parts.url else { return }
        var request = URLRequest(url: url, timeoutInterval: 45)
        request.setValue(token, forHTTPHeaderField: "x-edart-token")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        loading = true
        defer { loading = false }
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            switch status {
            case 200..<300:
                let answer = try JSONDecoder().decode(HistoryAnswer.self, from: data)
                trades = answer.trades.sorted { ($0.time ?? .distantPast) > ($1.time ?? .distantPast) }
                setupSince = answer.setupSince
                error = nil
                updated = Date()
                // A setup older than what was asked for: ask again, far
                // enough back (once; at most a year).
                if let since = answer.setupSince {
                    let need = min(365, Int((Date().timeIntervalSince(since) / 86_400).rounded(.up)) + 1)
                    if need > days {
                        days = need
                        loading = false
                        await load()
                        return
                    }
                }
            case 401, 403:
                error = "The service didn’t accept the token. Check it in More."
            case 404:
                error = "This service has no trade history yet."
            default:
                error = "The service answered \(status). Trying again in a minute."
            }
        } catch is DecodingError {
            self.error = "The service sent something this app can’t read."
        } catch {
            self.error = "Couldn’t reach the service. Trying again in a minute."
        }
        now = Date()
    }

    /// When counting starts: the setup's start, else local midnight. Only
    /// this setup's trades count; older ones would skew every figure.
    var setupStart: Date {
        if let since = setupSince, since <= now { return since }
        return Calendar.current.startOfDay(for: now)
    }

    /// Every trade since the current setup began, newest first.
    var current: [Trade] {
        let start = setupStart
        return trades.filter { ($0.time ?? .distantPast) >= start }
    }

    /// This setup's trades made today.
    var today: [Trade] {
        let start = max(setupStart, Calendar.current.startOfDay(for: now))
        return trades.filter { ($0.time ?? .distantPast) >= start }
    }
}
