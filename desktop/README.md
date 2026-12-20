# Apps de escritorio

Clientes ligeros y **nativos** que viven en la barra de menú (macOS) o en la bandeja del sistema
(Windows). Se conectan a tu servidor de BienAbasto. No guardan datos propios: muestran lo que
requiere atención y te avisan.

| | macOS | Windows |
|---|---|---|
| Tecnología | Swift + SwiftUI (`MenuBarExtra`) | C# .NET 8 + WinForms (`NotifyIcon`) |
| Requisitos | macOS 14 Sonoma o superior (Apple Silicon e Intel) | Windows 10 1809+ / 11 (x64 y ARM64) |
| Ícono | Símbolo del sistema con contador; se adapta a modo claro u oscuro | Ícono con globo de contador (rojo: agotados o vencidos) |
| Notificaciones | Centro de notificaciones, con botón «Ver» | Toasts nativos de Windows, con botón «Ver» |
| Inicio automático | «Abrir al iniciar sesión» (SMAppService) | «Iniciar con Windows» (registro del usuario) |
| Dónde guarda la sesión | Llavero de macOS | Cifrada con DPAPI (solo tu usuario de Windows) |
| Descarga | `BienAbasto-macOS.dmg` en Releases | `BienAbasto-Windows-x64-Setup.exe` (o portable) en Releases |

**Qué muestran**: lo que requiere atención (agotado, bajo mínimo, por agotarse), los lotes por
vencer y tu lista de compras. Puedes marcar lo comprado desde el menú, copiarla, marcar «usé 1» de
un lote vigente contado en unidades y abrir la web para registrar cantidades por peso o volumen.

**Sesión**: al conectar se crea una *sesión de dispositivo*. La contraseña no se guarda; la sesión
dura mientras la uses y la puedes cerrar desde la web (*Ajustes → Sesiones y dispositivos*).

## macOS

```bash
cd desktop/macos
swift build                      # desarrollo
./scripts/build-app.sh           # dist/BienAbasto.app + .zip + .dmg (universal)
```

Prueba rápida de conexión sin interfaz:

```bash
BIENABASTO_URL=http://localhost:8000 BIENABASTO_EMAIL=demo@example.com BIENABASTO_PASSWORD=demo-password-123 \
  dist/BienAbasto.app/Contents/MacOS/BienAbastoBar --check
```

> **Firma.** Sin una cuenta de Apple Developer la app lleva firma *ad-hoc*: la primera vez,
> clic derecho sobre la app → **Abrir**, o en *Ajustes del Sistema → Privacidad y seguridad →
> Abrir de todos modos*. Para distribuirla firmada y notarizada, define `CODESIGN_IDENTITY` y
> notariza con `xcrun notarytool`.

## Windows

```powershell
cd desktop\windows
dotnet run --project BienAbastoTray                       # desarrollo
dotnet publish BienAbastoTray -c Release -r win-x64 --self-contained -p:PublishSingleFile=true -o publish\x64
iscc /DAppVersion=1.0.0 /DArch=x64 installer.iss          # instalador (Inno Setup 6)
```

> **SmartScreen.** Sin certificado de firma de código, Windows mostrará «Windows protegió su
> PC» la primera vez: **Más información → Ejecutar de todas formas**.

## ¿Por qué nativas y no una sola app en Rust/Tauri o Electron?

Son clientes pequeños (unos cientos de líneas) cuyo valor está en **integrarse bien** con cada
sistema: el menú y los símbolos de macOS, los toasts y la bandeja de Windows, el Llavero y DPAPI.
Hechas nativas pesan menos de 1 MB en macOS y no traen un navegador embebido. Si en el futuro
hiciera falta Linux, o una app de escritorio completa sin conexión, el paso natural sería
**Tauri**, reutilizando el frontend web.
