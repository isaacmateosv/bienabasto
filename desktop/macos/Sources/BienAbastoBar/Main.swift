import AppKit
import SwiftUI

struct BienAbastoBarApp: App {
    @StateObject private var model = AppModel()

    var body: some Scene {
        MenuBarExtra {
            MenuContent(model: model)
        } label: {
            MenuBarLabel(model: model)
        }
        Settings {
            SettingsView(model: model)
        }
    }
}

/// Punto de entrada. `--check` permite probar la conexión desde la terminal (CI/desarrollo):
///   BIENABASTO_URL=http://localhost:8000 BIENABASTO_EMAIL=… BIENABASTO_PASSWORD=… BienAbastoBar --check
@main
enum Entry {
    static func main() {
        if CommandLine.arguments.contains("--check") {
            runCheck()
        } else {
            BienAbastoBarApp.main()
        }
    }

    static func runCheck() {
        let env = ProcessInfo.processInfo.environment
        guard let url = APIClient.normalize(env["BIENABASTO_URL"] ?? ""),
              let email = env["BIENABASTO_EMAIL"], let password = env["BIENABASTO_PASSWORD"] else {
            print("Define BIENABASTO_URL, BIENABASTO_EMAIL e BIENABASTO_PASSWORD")
            exit(2)
        }
        let sema = DispatchSemaphore(value: 0)
        var code: Int32 = 0
        Task {
            do {
                let login = try await APIClient(baseURL: url, token: nil).login(email: email, password: password, device: "check (CLI)")
                let c = APIClient(baseURL: url, token: login.token)
                let d: Dashboard = try await c.request("/dashboard")
                let l: ShoppingList = try await c.request("/shopping")
                let a: [AlertItem] = try await c.request("/alerts")
                print("OK \(login.workspace.name): \(d.total) artículos · agotados \(d.counts.out) · bajo mínimo \(d.counts.low) · por agotarse \(d.counts.forecast) · por vencer \((d.counts.expiring ?? 0) + (d.counts.expired ?? 0))")
                print("Lista (\(l.lines.count)): " + l.lines.map { "\($0.name ?? "?") \(fmtQty($0.quantity))\($0.checked ? " ✓" : "")" }.joined(separator: ", "))
                print("Avisos (\(a.count)): " + a.map { $0.kind }.joined(separator: ", "))
                let _: Empty = try await c.request("/auth/logout", method: "POST")
            } catch {
                print("ERROR \(error.localizedDescription)")
                code = 1
            }
            sema.signal()
        }
        sema.wait()
        exit(code)
    }
}
