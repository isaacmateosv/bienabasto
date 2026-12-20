import Foundation

// MARK: - Modelos (subconjunto de la API REST del servidor)

struct ItemStatus: Decodable {
    let level: String            // ok | forecast | low | out
    let reason: String
    let suggested: Double
    let expiryLevel: String?     // none | expiring | expired
    let nextExpiry: String?
    let usableQty: Double?
}

struct Item: Decodable, Identifiable {
    let id: Int
    let name: String
    let unit: String
    let quantity: Double
    let status: ItemStatus
}

struct ExpiringBatch: Decodable, Identifiable {
    let batchId: Int
    let itemId: Int
    let name: String
    let unit: String
    let quantity: Double
    let expiresOn: String
    let days: Int
    var id: Int { batchId }
}

struct Counts: Decodable {
    let ok: Int
    let forecast: Int
    let low: Int
    let out: Int
    let expiring: Int?
    let expired: Int?
}

struct Dashboard: Decodable {
    let total: Int
    let counts: Counts
    let attention: [Item]
    let expiring: [ExpiringBatch]?
    let shoppingPending: Int
}

struct ShoppingLine: Decodable, Identifiable {
    let id: Int
    let name: String?
    let quantity: Double
    let unit: String?
    let checked: Bool
    let supplier: String?
}

struct ShoppingList: Decodable {
    let lines: [ShoppingLine]
}

struct AlertItem: Decodable, Identifiable {
    let id: Int
    let kind: String
    let message: String
}

struct Workspace: Decodable {
    let name: String
    let terms: [String: String]
}

struct User: Decodable {
    let name: String
    let email: String
}

struct Me: Decodable {
    let user: User
    let workspace: Workspace
}

struct LoginResponse: Decodable {
    let token: String
    let user: User
    let workspace: Workspace
}

// MARK: - Cliente

enum APIError: LocalizedError {
    case unauthorized
    case server(String)
    case invalidURL

    var errorDescription: String? {
        switch self {
        case .unauthorized: return L("La sesión expiró o fue cerrada. Vuelve a conectar.")
        case .server(let m): return m
        case .invalidURL: return L("La dirección del servidor no es válida.")
        }
    }
}

struct APIClient {
    let baseURL: URL
    var token: String?

    static func normalize(_ raw: String) -> URL? {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.isEmpty { return nil }
        if !s.lowercased().hasPrefix("http://") && !s.lowercased().hasPrefix("https://") { s = "https://" + s }
        while s.hasSuffix("/") { s.removeLast() }
        guard let url = URL(string: s), url.host != nil else { return nil }
        return url
    }

    private static let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .convertFromSnakeCase
        return d
    }()

    func request<T: Decodable>(_ path: String, method: String = "GET", body: [String: Any]? = nil) async throws -> T {
        guard let url = URL(string: baseURL.absoluteString + "/api" + path) else { throw APIError.invalidURL }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue(I18n.lang, forHTTPHeaderField: "X-Lang")  // mensajes del servidor en el idioma del sistema
        req.setValue("BienAbastoBar/\(AppInfo.version) (macOS)", forHTTPHeaderField: "User-Agent")
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if code == 401 && token != nil { throw APIError.unauthorized }
        guard (200..<300).contains(code) else {
            let detail = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["detail"] as? String
            throw APIError.server(detail ?? L("Error del servidor ({code})", ["code": code]))
        }
        return try Self.decoder.decode(T.self, from: data)
    }

    func login(email: String, password: String, device: String) async throws -> LoginResponse {
        try await request("/auth/login", method: "POST",
                          body: ["email": email, "password": password, "device_name": device])
    }
}

struct Empty: Decodable {}

enum AppInfo {
    static var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "dev"
    }
}

func fmtQty(_ x: Double) -> String {
    x.formatted(.number.precision(.fractionLength(0...4)).grouping(.never))
}
