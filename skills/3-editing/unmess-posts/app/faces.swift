// Unmess Posts: face check for reel frames (Apple Vision, runs on this Mac only).
// Usage: faces <img> [<img> ...]  -> one JSON line per image: {"f":path,"faces":n,"area":largest face share of the frame,"q":capture quality 0-1,"cy":face centre y (0 top)}
import Foundation
import Vision
for p in CommandLine.arguments.dropFirst() {
    let url = URL(fileURLWithPath: p)
    let h = VNImageRequestHandler(url: url, options: [:])
    let det = VNDetectFaceRectanglesRequest()
    var faces = 0, area = 0.0, q = 0.0, cy = 0.0
    do {
        try h.perform([det])
        let r = det.results ?? []
        faces = r.count
        if let big = r.max(by: { $0.boundingBox.width * $0.boundingBox.height < $1.boundingBox.width * $1.boundingBox.height }) {
            area = Double(big.boundingBox.width * big.boundingBox.height)
            cy = 1.0 - Double(big.boundingBox.midY)
            let qr = VNDetectFaceCaptureQualityRequest()
            qr.inputFaceObservations = [big]
            try? h.perform([qr])
            if let o = qr.results?.first, let v = o.faceCaptureQuality { q = Double(v) }
        }
    } catch { }
    let esc = p.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
    print("{\"f\":\"\(esc)\",\"faces\":\(faces),\"area\":\(area),\"q\":\(q),\"cy\":\(cy)}")
}
