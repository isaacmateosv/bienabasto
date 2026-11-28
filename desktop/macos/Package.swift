// swift-tools-version:5.9
// App de barra de menú para macOS (SwiftUI MenuBarExtra). Ver desktop/README.md
import PackageDescription

let package = Package(
    name: "BienAbastoBar",
    platforms: [.macOS(.v14)],
    targets: [
        .executableTarget(
            name: "BienAbastoBar",
            path: "Sources/BienAbastoBar"
        ),
    ]
)
