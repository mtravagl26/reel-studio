// Added by By Mel Ross (0.49.0, Style Menu L26). Lifts the main object out of a still picture with Apple Vision
// (VNGenerateForegroundInstanceMaskRequest, macOS 14 or later), which is built into macOS and runs on this computer.
// Nothing is downloaded or sent. cutout.py compiles this and runs it as:
//   sticker-cutout <in.jpg|png|heic> <out.png>
// It writes the object on a transparent background, cropped to the object. Exit 0 = written; any other exit = not
// written, and the build then shows the picture as it is inside a white sticker border.
// Kept in its own file, apart from cutout_matte.swift, so a problem here can never stop the speaker cutout from compiling.
import CoreImage
import Foundation
import Vision

let args = CommandLine.arguments
guard args.count >= 3 else {
    FileHandle.standardError.write("usage: sticker-cutout <in> <out.png>\n".data(using: .utf8)!)
    exit(2)
}
guard #available(macOS 14.0, *) else {
    FileHandle.standardError.write("needs macOS 14 or later\n".data(using: .utf8)!)
    exit(4)
}
guard let source = CIImage(contentsOf: URL(fileURLWithPath: args[1]), options: [.applyOrientationProperty: true]) else {
    FileHandle.standardError.write("cannot read picture\n".data(using: .utf8)!)
    exit(3)
}
let context = CIContext()
guard let cg = context.createCGImage(source, from: source.extent) else { exit(3) }
let request = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(cgImage: cg, options: [:])
do { try handler.perform([request]) } catch {
    FileHandle.standardError.write("vision failed: \(error)\n".data(using: .utf8)!)
    exit(5)
}
guard let result = request.results?.first, !result.allInstances.isEmpty else {
    FileHandle.standardError.write("no object found\n".data(using: .utf8)!)
    exit(6)
}
do {
    let buffer = try result.generateMaskedImage(ofInstances: result.allInstances, from: handler, croppedToInstancesExtent: true)
    let cut = CIImage(cvPixelBuffer: buffer)
    guard let space = CGColorSpace(name: CGColorSpace.sRGB) else { exit(7) }
    try context.writePNGRepresentation(of: cut, to: URL(fileURLWithPath: args[2]), format: .RGBA8, colorSpace: space)
} catch {
    FileHandle.standardError.write("could not write the cut-out: \(error)\n".data(using: .utf8)!)
    exit(7)
}
