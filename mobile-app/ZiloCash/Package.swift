// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "ZiloCash",
    platforms: [
        .iOS(.v17),
        .macOS(.v14),
    ],
    products: [
        // An xtool project contains exactly one library product: the app.
        .library(name: "ZiloCash", targets: ["ZiloCash"]),
    ],
    targets: [
        .target(name: "ZiloCash"),
    ],
    swiftLanguageModes: [.v5]
)
