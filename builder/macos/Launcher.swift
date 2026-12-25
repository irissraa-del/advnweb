import AppKit
import Foundation

private let files = FileManager.default
private let port = "4190"
private let builderURL = URL(string: "http://localhost:" + port + "/")!

private enum LaunchError: LocalizedError {
    case missingProject
    case missingNode
    case cannotStart
    case cannotOpenBrowser

    var errorDescription: String? {
        switch self {
        case .missingProject: return "The ADVN project folder has moved or is unavailable. Find the project and reinstall its launcher."
        case .missingNode: return "ADVN Studio Builder needs Node.js 20 or later. Install Node.js, then open the builder again."
        case .cannotStart: return "The editor could not start on port 4190. Close any other app using that port and try again. Details are in .advn-builder/launcher.log in the project folder."
        case .cannotOpenBrowser: return "Open http://localhost:4190/ in your web browser."
        }
    }
}

private func builderIsRunning() -> Bool {
    let probe = Process()
    let output = Pipe()
    probe.executableURL = URL(fileURLWithPath: "/usr/bin/curl")
    probe.arguments = ["--noproxy", "*", "--fail", "--silent", "--max-time", "1",
                       "http://127.0.0.1:" + port + "/"]
    probe.standardOutput = output
    probe.standardError = FileHandle.nullDevice
    do {
        try probe.run()
        let bytes = output.fileHandleForReading.readDataToEndOfFile()
        probe.waitUntilExit()
        return probe.terminationStatus == 0
            && String(decoding: bytes, as: UTF8.self).contains("<title>ADVN Studio Builder</title>")
    } catch {
        return false
    }
}

private func nodeExecutable() -> URL? {
    let path = ProcessInfo.processInfo.environment["PATH"] ?? ""
    let folders = ["/opt/homebrew/bin", "/usr/local/bin"] + path.split(separator: ":").map(String.init)
    for folder in folders {
        let candidate = URL(fileURLWithPath: folder).appendingPathComponent("node")
        if files.isExecutableFile(atPath: candidate.path) { return candidate }
    }
    return nil
}

private func startBuilder() throws {
    guard let config = Bundle.main.url(forResource: "project", withExtension: "txt"),
          let location = try? String(contentsOf: config, encoding: .utf8)
    else { throw LaunchError.missingProject }
    let root = URL(fileURLWithPath: location.trimmingCharacters(in: .newlines), isDirectory: true)
    let server = root.appendingPathComponent("builder/server.mjs")
    let homepage = root.appendingPathComponent("dist/index.html")
    guard files.isReadableFile(atPath: server.path), files.isReadableFile(atPath: homepage.path)
    else { throw LaunchError.missingProject }
    guard let node = nodeExecutable() else { throw LaunchError.missingNode }

    let storage = root.appendingPathComponent(".advn-builder", isDirectory: true)
    try files.createDirectory(at: storage, withIntermediateDirectories: true)
    let log = storage.appendingPathComponent("launcher.log")
    if !files.fileExists(atPath: log.path) { files.createFile(atPath: log.path, contents: nil) }
    let output = try FileHandle(forWritingTo: log)
    defer { try? output.close() }
    try output.seekToEnd()

    let child = Process()
    child.executableURL = node
    child.arguments = ["-e", """
        const { spawn } = require('node:child_process');
        const server = spawn(process.execPath, [process.argv[1]], {
          detached: true,
          stdio: ['ignore', 'inherit', 'inherit']
        });
        server.on('error', error => { console.error(error.message); process.exitCode = 1; });
        server.unref();
        """, server.path]
    child.currentDirectoryURL = root
    var environment = ProcessInfo.processInfo.environment
    environment["ADVN_BUILDER_PORT"] = port
    child.environment = environment
    child.standardInput = FileHandle.nullDevice
    child.standardOutput = output
    child.standardError = output
    try child.run()
    child.waitUntilExit()
    if child.terminationStatus != 0 { throw LaunchError.cannotStart }
}

do {
    if !builderIsRunning() {
        try startBuilder()
        var ready = false
        for _ in 0..<30 {
            if builderIsRunning() { ready = true; break }
            Thread.sleep(forTimeInterval: 0.2)
        }
        if !ready { throw LaunchError.cannotStart }
    }
    if !NSWorkspace.shared.open(builderURL) { throw LaunchError.cannotOpenBrowser }
} catch {
    NSApplication.shared.setActivationPolicy(.accessory)
    NSApplication.shared.activate(ignoringOtherApps: true)
    let alert = NSAlert()
    alert.alertStyle = .warning
    alert.messageText = "ADVN Studio Builder"
    alert.informativeText = error.localizedDescription
    alert.addButton(withTitle: "OK")
    alert.runModal()
}
