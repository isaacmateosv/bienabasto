import AppKit
import UserNotifications

/// Notificaciones nativas del Centro de notificaciones. Al hacer clic abre la página indicada.
final class Notifier: NSObject, UNUserNotificationCenterDelegate {
    static let shared = Notifier()
    var openPath: ((String) -> Void)?

    private var center: UNUserNotificationCenter? {
        // Sólo disponible dentro de un .app (no al ejecutar el binario suelto en desarrollo)
        Bundle.main.bundleIdentifier == nil ? nil : UNUserNotificationCenter.current()
    }

    func setup() {
        guard let center else { return }
        center.delegate = self
        let open = UNNotificationAction(identifier: "open", title: L("Ver"), options: [.foreground])
        center.setNotificationCategories([
            UNNotificationCategory(identifier: "alert", actions: [open], intentIdentifiers: [], options: []),
        ])
    }

    func requestPermission() {
        center?.requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
    }

    func post(title: String, body: String, path: String, id: String) {
        guard let center else { return }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.categoryIdentifier = "alert"
        content.userInfo = ["path": path]
        center.add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
    }

    // Mostrar también si la app está "activa" (las apps de barra de menú casi siempre lo están)
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let path = response.notification.request.content.userInfo["path"] as? String ?? "/#/panel"
        DispatchQueue.main.async { self.openPath?(path) }
        completionHandler()
    }
}
