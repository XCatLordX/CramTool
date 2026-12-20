// swift-tools-version:5.10
import PackageDescription

// CramTool 的核心邏輯：資料模型、題庫解析、批改、筆記、統計、儲存與備份。
// 不依賴 UIKit／SwiftUI，可以在 Linux 上編譯與測試。
let package = Package(
    name: "CramCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "CramCore", targets: ["CramCore"])],
    targets: [
        .target(name: "CramCore"),
        .testTarget(name: "CramCoreTests", dependencies: ["CramCore"]),
    ]
)
