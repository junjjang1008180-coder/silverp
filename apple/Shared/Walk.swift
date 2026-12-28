import Foundation

struct Point {
    let x: Double, y: Double
    func vector(to p: Point) -> (Double, Double) {
        ((p.x - x) * 111195 * cos(y * .pi / 180), (p.y - y) * 111195)
    }
    func length(to p: Point) -> Double {
        let (dx, dy) = vector(to: p)
        return hypot(dx, dy)
    }
    func bearing(to p: Point) -> Double {
        let (dx, dy) = vector(to: p)
        return atan2(dx, dy) * 180 / .pi
    }
}

struct Cue {
    enum Kind: String { case left, right, back, straight, off, arrived }
    let kind: Kind, distance: Int, remaining: Int, vertex: Int
}

struct Walk {
    let points: [Point], distances: [Double]
    var length: Int { Int((distances.last ?? 0).rounded()) }

    // Same E5 longitude/latitude signed deltas as frontend/lib/bearings.ts.
    init?(_ token: String) {
        guard (4...32000).contains(token.utf8.count), token.utf8.allSatisfy({
            (65...90).contains($0) || (97...122).contains($0) || (48...57).contains($0) || $0 == 45 || $0 == 95
        }) else { return nil }
        let base = token.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        guard let bytes = Data(base64Encoded: base + String(repeating: "=", count: (4 - base.count % 4) % 4)) else { return nil }
        var i = 0, x = 0, y = 0, line = [Point](), d = [Double]()
        func next() -> Int? {
            var n = 0
            for shift in [0, 7, 14, 21] {
                guard i < bytes.count else { return nil }
                let b = Int(bytes[i]); i += 1
                n |= (b & 127) << shift
                if b < 128 { return n % 2 == 0 ? n / 2 : -(n + 1) / 2 }
            }
            return nil
        }
        while i < bytes.count {
            guard line.count < 2500, let dx = next(), let dy = next() else { return nil }
            x += dx; y += dy
            let p = Point(x: Double(x)/1e5, y: Double(y)/1e5)
            guard (124...132).contains(p.x), (33...38.7).contains(p.y) else { return nil }
            d.append((d.last ?? 0) + (line.last?.length(to: p) ?? 0)); line.append(p)
        }
        guard let total = d.last, total > 5, total < 102000 else { return nil }
        points = line; distances = d
    }

    func cue(at p: Point, accuracy: Double) -> Cue? {
        guard accuracy > 0, accuracy <= 25, p.x.isFinite, p.y.isFinite else { return nil }
        var offset = Double.infinity, along = 0.0, edge = 0
        for i in 1..<points.count {
            let (dx,dy) = points[i-1].vector(to: points[i])
            let (ax,ay) = points[i-1].vector(to: p)
            let norm = dx*dx + dy*dy
            if norm < 0.0001 { continue }
            let t = min(1, max(0, (ax*dx + ay*dy)/norm))
            let error = hypot(ax - t*dx, ay - t*dy)
            if error < offset {
                offset = error; along = distances[i-1] + t * sqrt(norm); edge = i-1
            }
        }
        guard offset.isFinite else { return nil }
        let left = max(0, Int((distances.last! - along).rounded()))
        if offset > max(18, 1.4*accuracy) {
            return Cue(kind: .off, distance: Int(offset.rounded()), remaining: left, vertex: -1)
        }
        if left <= 18 && accuracy <= 15 && p.length(to: points.last!) <= 14 {
            return Cue(kind: .arrived, distance: 0, remaining: 0, vertex: -1)
        }
        for i in (edge+1)..<(points.count-1) where distances[i] > along+1 {
            var a = i-1, b = i+1
            while a > 0 && distances[i]-distances[a] < 9 { a -= 1 }
            while b+1 < points.count && distances[b]-distances[i] < 9 { b += 1 }
            if min(distances[i]-distances[a], distances[b]-distances[i]) < 3 { continue }
            let diff = points[i].bearing(to: points[b]) - points[a].bearing(to: points[i])
            let turn = (diff+540).truncatingRemainder(dividingBy: 360)-180
            if abs(turn) >= 42 {
                return Cue(kind: abs(turn) > 148 ? .back : (turn > 0 ? .right : .left),
                           distance: Int((distances[i]-along).rounded()), remaining: left, vertex: i)
            }
        }
        return Cue(kind: .straight, distance: left, remaining: left, vertex: -1)
    }
}
