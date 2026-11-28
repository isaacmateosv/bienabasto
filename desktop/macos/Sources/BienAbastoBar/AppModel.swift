import AppKit
import ServiceManagement
import SwiftUI

@MainActor
final class AppModel: ObservableObject {
    // Configuración
    @AppStorage("serverURL") var serverURL: String = ""
    @AppStorage("email") var email: String = ""
    @AppStorage("notifications") var notificationsOn: Bool = true
    @AppStorage("refreshMinutes") var refreshMinutes: Int = 5

    // Estado
    @Published var me: Me?
    @Published var dashboard: Dashboard?
    @Published var shopping: [ShoppingLine] = []
    @Published var lastUpdate: Date?
    @Published var error: String?
    @Published var busy = false
    @Published var launchAtLogin = SMAppService.mainApp.status == .enabled

    private var timer: Timer?
    private var token: String? { didSet { token == nil ? Keychain.delete(account: "token") : Keychain.save(token!, account: "token") } }
    private var notified: Set<Int> {
        get { Set(UserDefaults.standard.array(forKey: "notifiedAlerts") as? [Int] ?? []) }
        set { UserDefaults.standard.set(Array(newValue.suffix(500)), forKey: "notifiedAlerts") }
    }

    var connected: Bool { token != nil && client != nil }
    var term: (String) -> String { { [weak self] k in self?.me?.workspace.terms[k] ?? k } }

    /// Número que se muestra junto al ícono: lo que requiere acción.
    var badge: Int {
        guard let d = dashboard else { return 0 }
        return d.counts.out + d.counts.low + d.counts.forecast + (d.counts.expired ?? 0) + (d.counts.expiring ?? 0)
    }
    var urgent: Bool { (dashboard?.counts.out ?? 0) + (dashboard?.counts.expired ?? 0) > 0 }

    private var client: APIClient? {
        guard let url = APIClient.normalize(serverURL) else { return nil }
        return APIClient(baseURL: url, token: token)
    }

    init() {
        token = Keychain.read(account: "token")
        Notifier.shared.setup()
        Notifier.shared.openPath = { [weak self] path in self?.open(path) }
        if connected {
            Task { await refresh() }
            schedule()
        }
    }

    // MARK: - Sesión

    func connect(server: String, email: String, password: String) async {
        guard let url = APIClient.normalize(server) else { error = APIError.invalidURL.errorDescription; return }
        busy = true
        defer { busy = false }
        do {
            let device = Host.current().localizedName ?? "Mac"
            let r = try await APIClient(baseURL: url, token: nil).login(email: email, password: password, device: "\(device) (\(L("barra de menú")))")
            serverURL = url.absoluteString
            self.email = email
            token = r.token
            error = nil
            notified = []
            Notifier.shared.requestPermission()
            await refresh(notifyNew: false)  // no notificar lo que ya estaba pendiente al conectar
            schedule()
        } catch {
            self.error = error.localizedDescription
        }
    }

    func disconnect() {
        if let c = client { Task { let _: Empty? = try? await c.request("/auth/logout", method: "POST") } }
        token = nil
        me = nil; dashboard = nil; shopping = []; lastUpdate = nil
        timer?.invalidate()
    }

    // MARK: - Datos

    func schedule() {
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: TimeInterval(max(refreshMinutes, 1) * 60), repeats: true) { [weak self] _ in
            Task { await self?.refresh() }
        }
    }

    func refresh(notifyNew: Bool = true) async {
        guard let c = client else { return }
        do {
            async let meReq: Me = c.request("/me")
            async let dashReq: Dashboard = c.request("/dashboard")
            async let listReq: ShoppingList = c.request("/shopping")
            async let alertsReq: [AlertItem] = c.request("/alerts")
            let (m, d, l, alerts) = try await (meReq, dashReq, listReq, alertsReq)
            me = m; dashboard = d; shopping = l.lines; lastUpdate = Date(); error = nil
            handleAlerts(alerts, notifyNew: notifyNew)
        } catch APIError.unauthorized {
            error = APIError.unauthorized.errorDescription
            token = nil
            timer?.invalidate()
        } catch {
            self.error = L("Sin conexión con el servidor: {e}", ["e": error.localizedDescription])
        }
    }

    private func handleAlerts(_ alerts: [AlertItem], notifyNew: Bool) {
        let fresh = alerts.filter { !notified.contains($0.id) }
        notified = notified.union(alerts.map(\.id))
        guard notifyNew, notificationsOn, !fresh.isEmpty, let ws = me?.workspace.name else { return }
        let expiry: Set<String> = ["expiring", "expired"]
        let kinds = Set(fresh.map(\.kind))
        let title = kinds.isSubset(of: expiry) ? L("{ws}: productos por vencer", ["ws": ws])
            : kinds.isDisjoint(with: expiry) ? L("{ws}: hay que reabastecer", ["ws": ws]) : L("{ws}: avisos de inventario", ["ws": ws])
        let body = fresh.count == 1 ? fresh[0].message
            : L("{n} avisos: ", ["n": fresh.count]) + fresh.prefix(4).map { $0.message.components(separatedBy: ":").first ?? "" }.joined(separator: ", ")
        let path = kinds.isSubset(of: expiry) ? "/#/panel" : "/#/compras"
        Notifier.shared.post(title: title, body: body, path: path, id: "alerts-\(fresh.map(\.id).max() ?? 0)")
    }

    // MARK: - Acciones

    func toggle(_ line: ShoppingLine) async {
        guard let c = client else { return }
        do {
            let l: ShoppingList = try await c.request("/shopping/lines/\(line.id)", method: "PATCH", body: ["checked": !line.checked])
            shopping = l.lines
        } catch { self.error = error.localizedDescription }
    }

    func consumeOne(_ batch: ExpiringBatch) async {
        guard let c = client else { return }
        do {
            let _: Item = try await c.request("/items/\(batch.itemId)/movements", method: "POST",
                                              body: ["kind": "out", "amount": 1, "batch_id": batch.batchId])
            await refresh(notifyNew: false)
        } catch { self.error = error.localizedDescription }
    }

    func copyShoppingList() {
        let pending = shopping.filter { !$0.checked }
        var groups: [String: [ShoppingLine]] = [:]
        for l in pending { groups[l.supplier ?? L("Sin {x}", ["x": term("supplier").lowercased()]), default: []].append(l) }
        var text = "\(term("shopping_list")) – \(me?.workspace.name ?? "")\n"
        for (g, ls) in groups.sorted(by: { $0.key < $1.key }) {
            text += "\n\(g):\n" + ls.map { "- \($0.name ?? ""): \(fmtQty($0.quantity)) \($0.unit ?? "")" }.joined(separator: "\n") + "\n"
        }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
    }

    func open(_ path: String = "/") {
        guard let base = APIClient.normalize(serverURL), let url = URL(string: base.absoluteString + path) else { return }
        NSWorkspace.shared.open(url)
    }

    func setLaunchAtLogin(_ on: Bool) {
        do {
            if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
        } catch {
            self.error = L("No se pudo cambiar el inicio automático: {e}", ["e": error.localizedDescription])
        }
        launchAtLogin = SMAppService.mainApp.status == .enabled
    }
}
