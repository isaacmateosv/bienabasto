import AppKit
import SwiftUI

// MARK: - Ícono de la barra de menú

struct MenuBarLabel: View {
    @ObservedObject var model: AppModel

    var body: some View {
        if !model.connected {
            Image(systemName: "shippingbox")
        } else if model.badge > 0 {
            // SF Symbol + número: se adapta solo a modo claro/oscuro y al tinte de la barra
            HStack(spacing: 2) {
                Image(systemName: model.urgent ? "exclamationmark.triangle.fill" : "shippingbox.fill")
                Text("\(model.badge)")
            }
        } else {
            Image(systemName: "shippingbox")
        }
    }
}

// MARK: - Menú

struct MenuContent: View {
    @ObservedObject var model: AppModel
    @Environment(\.openSettings) private var openSettings

    var body: some View {
        if !model.connected {
            Text(model.error ?? L("Sin conectar a un servidor"))
            Button(L("Conectar…")) { showSettings() }
        } else {
            header
            Divider()
            attentionSection
            expiringSection
            shoppingMenu
            Divider()
            Button(L("Abrir BienAbasto")) { model.open("/#/panel") }.keyboardShortcut("o")
            Button(L("Actualizar ahora")) { Task { await model.refresh(notifyNew: false) } }.keyboardShortcut("r")
        }
        Divider()
        Button(L("Ajustes…")) { showSettings() }.keyboardShortcut(",")
        Button(L("Salir de BienAbasto")) { NSApp.terminate(nil) }.keyboardShortcut("q")
    }

    private func showSettings() {
        NSApp.activate(ignoringOtherApps: true)
        openSettings()
    }

    @ViewBuilder private var header: some View {
        Text(model.me?.workspace.name ?? "BienAbasto").font(.headline)
        if let e = model.error {
            Text("⚠️ \(e)")
        } else if let d = model.dashboard {
            Text(summary(d))
        }
        if let t = model.lastUpdate {
            Text(L("Actualizado {when}", ["when": t.formatted(.relative(presentation: .named))]))
        }
    }

    private func summary(_ d: Dashboard) -> String {
        var parts: [String] = []
        if d.counts.out > 0 { parts.append(L(d.counts.out == 1 ? "{n} agotado" : "{n} agotados", ["n": d.counts.out])) }
        if d.counts.low > 0 { parts.append(L("{n} bajo mínimo", ["n": d.counts.low])) }
        if d.counts.forecast > 0 { parts.append(L("{n} por agotarse", ["n": d.counts.forecast])) }
        let exp = (d.counts.expired ?? 0) + (d.counts.expiring ?? 0)
        if exp > 0 { parts.append(L("{n} por vencer", ["n": exp])) }
        return parts.isEmpty ? L("Todo en orden ✓") : parts.joined(separator: " · ")
    }

    @ViewBuilder private var attentionSection: some View {
        if let items = model.dashboard?.attention, !items.isEmpty {
            Section(L("Requieren atención")) {
                ForEach(items.prefix(10)) { it in
                    Button("\(icon(it.status.level))  \(it.name) — \(fmtQty(it.status.usableQty ?? it.quantity)) \(it.unit)") {
                        model.open("/#/inventario?f=need")
                    }
                }
                if items.count > 10 { Text(L("y {n} más…", ["n": items.count - 10])) }
            }
        }
    }

    @ViewBuilder private var expiringSection: some View {
        if let batches = model.dashboard?.expiring, !batches.isEmpty {
            Section(L("Por vencer")) {
                ForEach(batches.prefix(8)) { b in
                    Menu("\(b.days < 0 ? "⛔️" : "⏳")  \(b.name) — \(fmtQty(b.quantity)) \(b.unit), \(daysText(b.days))") {
                        if b.days >= 0 && b.quantity >= 1 && ["unid.", "unid", "pz", "pcs", "unidad", "unit"].contains(b.unit.lowercased()) {
                            Button("\(model.term("consume")) 1 \(b.unit)") { Task { await model.consumeOne(b) } }
                        }
                        Button(L("Ver en el panel")) { model.open("/#/panel") }
                    }
                }
            }
        }
    }

    @ViewBuilder private var shoppingMenu: some View {
        let pending = model.shopping.filter { !$0.checked }.count
        Menu("\(model.term("shopping_list")) (\(pending))") {
            if model.shopping.isEmpty {
                Text(L("No falta nada 🎉"))
            } else {
                ForEach(model.shopping) { l in
                    Toggle(isOn: Binding(get: { l.checked }, set: { _ in Task { await model.toggle(l) } })) {
                        Text("\(l.name ?? "") — \(fmtQty(l.quantity)) \(l.unit ?? "")")
                    }
                }
                Divider()
                Button(L("Copiar lista")) { model.copyShoppingList() }.keyboardShortcut("c")
            }
            Button(L("Abrir lista…")) { model.open("/#/compras") }
        }
    }

    private func icon(_ level: String) -> String {
        switch level { case "out": return "🔴"; case "low": return "🟠"; default: return "🟡" }
    }

    private func daysText(_ n: Int) -> String {
        n < 0 ? L("venció") : n == 0 ? L("vence hoy") : n == 1 ? L("vence mañana") : L("vence en {n} días", ["n": n])
    }
}

// MARK: - Ajustes

struct SettingsView: View {
    @ObservedObject var model: AppModel
    @State private var server = ""
    @State private var email = ""
    @State private var password = ""

    var body: some View {
        Form {
            Section(L("Cuenta")) {
                if model.connected {
                    LabeledContent(L("Servidor"), value: model.serverURL)
                    LabeledContent(L("Cuenta"), value: model.me.map { "\($0.user.name) · \($0.workspace.name)" } ?? model.email)
                    HStack {
                        Button(L("Abrir en el navegador")) { model.open("/#/panel") }
                        Spacer()
                        Button(L("Desconectar"), role: .destructive) { model.disconnect() }
                    }
                } else {
                    TextField(L("Servidor"), text: $server, prompt: Text("https://bienabasto.midominio.com"))
                    TextField(L("Correo"), text: $email)
                        .textContentType(.username)
                    SecureField(L("Contraseña"), text: $password)
                        .textContentType(.password)
                        .onSubmit(connect)
                    HStack {
                        Text(L("La contraseña no se guarda: se usa una sesión de dispositivo que puedes cerrar desde la web."))
                            .font(.caption).foregroundStyle(.secondary)
                        Spacer()
                        Button(L("Conectar"), action: connect)
                            .keyboardShortcut(.defaultAction)
                            .disabled(model.busy || server.isEmpty || email.isEmpty || password.isEmpty)
                    }
                }
                if let e = model.error {
                    Text(e).foregroundStyle(.red).font(.callout)
                }
            }
            Section(L("Preferencias")) {
                Toggle(L("Mostrar notificaciones de avisos"), isOn: $model.notificationsOn)
                Toggle(L("Abrir al iniciar sesión"), isOn: Binding(
                    get: { model.launchAtLogin }, set: { model.setLaunchAtLogin($0) }))
                Picker(L("Revisar cada"), selection: $model.refreshMinutes) {
                    ForEach([1, 5, 15, 30, 60], id: \.self) { Text(L("{n} min", ["n": $0])).tag($0) }
                }
                .onChange(of: model.refreshMinutes) { model.schedule() }
            }
            Section {
                Text("BienAbasto \(AppInfo.version)").font(.caption).foregroundStyle(.secondary)
            }
        }
        .formStyle(.grouped)
        .frame(width: 460)
        .fixedSize(horizontal: false, vertical: true)
        .onAppear {
            server = model.serverURL
            email = model.email
            NSApp.activate(ignoringOtherApps: true)
        }
    }

    private func connect() {
        let pw = password
        password = ""
        Task { await model.connect(server: server, email: email, password: pw) }
    }
}
