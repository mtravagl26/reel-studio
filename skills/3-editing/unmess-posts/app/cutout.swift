import Foundation
import Vision
import CoreImage
let args = CommandLine.arguments
let url = URL(fileURLWithPath: args[1])
let handler = VNImageRequestHandler(url: url, options: [:])
let req = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([req])
guard let obs = req.results?.first else { print("no result"); exit(1) }
let buf = try obs.generateMaskedImage(ofInstances: obs.allInstances, from: handler, croppedToInstancesExtent: true)
let ci = CIImage(cvPixelBuffer: buf)
let ctx = CIContext()
if let data = ctx.pngRepresentation(of: ci, format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!) {
    try data.write(to: URL(fileURLWithPath: args[2]))
    print("ok", Int(ci.extent.width), Int(ci.extent.height), "instances:", obs.allInstances.count)
}
