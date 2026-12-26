import SwiftUI
import WatchKit
import CoreLocation
import WatchConnectivity

final class Guide: NSObject, ObservableObject, WCSessionDelegate, CLLocationManagerDelegate {
    @Published var route: Walk?
    @Published var cue: Cue?
    @Published var running = false
    @Published var status = "아이폰에서 경로를 보내 주세요."
    @Published var haptics = true
    private let gps = CLLocationManager()
    private var expiry: Timer?
    private var previous: String?
    override init() {
        super.init()
        gps.delegate = self
        gps.desiredAccuracy = kCLLocationAccuracyBest
        gps.activityType = .fitness
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
    }
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if error != nil { DispatchQueue.main.async { self.status = "아이폰 연결을 확인하고 다시 열어 주세요." } }
    }
    func session(_ session: WCSession, didReceiveMessage message: [String:Any], replyHandler: @escaping ([String:Any]) -> Void) {
        guard let value = message["route"] as? String, let walk = Walk(value) else { replyHandler(["ok":false]); return }
        DispatchQueue.main.async {
            guard self.route == nil else { replyHandler(["ok":false]); return }
            self.route = walk; self.status = "선택한 길 · 약 \(walk.length)m"
            replyHandler(["ok":true])
        }
    }
    func stop(_ text: String, erase: Bool = true) {
        running = false; gps.stopUpdatingLocation(); expiry?.invalidate(); expiry = nil
        previous = nil; cue = nil; status = text
        if erase { route = nil }
    }
    func start() {
        guard route != nil else { return }
        running = true
        switch gps.authorizationStatus {
        case .notDetermined:
            status = "위치를 허용해 주세요."; gps.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways:
            status = "현재 위치 확인 중…"; gps.startUpdatingLocation()
        default: stop("설정에서 위치 접근을 허용해 주세요.", erase: false)
        }
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if running { start() }
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard running else { return }
        cue = nil; status = "위치를 찾지 못했어요."
        if (error as? CLError)?.code == .denied { stop("위치 권한을 확인해 주세요.", erase: false) }
    }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard running, let route, let fix = locations.last else { return }
        expiry?.invalidate()
        let age = abs(fix.timestamp.timeIntervalSinceNow)
        guard age < 15, CLLocationCoordinate2DIsValid(fix.coordinate),
              let next = route.cue(at: Point(x: fix.coordinate.longitude, y: fix.coordinate.latitude), accuracy: fix.horizontalAccuracy) else {
            cue = nil; status = "위치 오차가 커요. 안내 보류 중"; return
        }
        expiry = Timer.scheduledTimer(withTimeInterval: 15-age, repeats: false) { [weak self] _ in
            self?.cue = nil; self?.status = "GPS 재수신 중…"
        }
        cue = next
        if next.kind == .arrived {
            if haptics { WKInterfaceDevice.current().play(.success) }
            stop("목적지 근처예요. 안내를 종료했어요."); return
        }
        if next.kind == .straight || (next.distance > 35 && next.kind != .off) { previous = nil; return }
        let key = "\(next.kind.rawValue):\(next.vertex)"
        guard previous != key else { return }; previous = key
        if haptics { WKInterfaceDevice.current().play(next.kind == .off ? .failure : (next.kind == .left ? .directionDown : next.kind == .right ? .directionUp : .retry)) }
    }
}

extension Cue.Kind {
    var display: (String, String) {
        switch self {
        case .left: return ("arrow.turn.up.left", "좌회전")
        case .right: return ("arrow.turn.up.right", "우회전")
        case .back: return ("arrow.uturn.down", "방향 전환")
        case .straight: return ("arrow.up", "직진")
        case .off: return ("exclamationmark.triangle", "경로 이탈")
        case .arrived: return ("flag", "도착")
        }
    }
}

@main struct WatchApp: App {
    @StateObject private var guide = Guide()
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            ScrollView {
                VStack(spacing: 6) {
                    if let cue = guide.cue {
                        Image(systemName: cue.kind.display.0).font(.system(size: 39, weight: .bold)).foregroundStyle(cue.kind == .off ? Color.orange : Color.mint)
                        Text(cue.kind.display.1).font(.headline)
                        Text(cue.kind == .off ? "경로까지 \(cue.distance)m" : "\(cue.distance)m").font(.title3.bold()).monospacedDigit()
                        if cue.kind == .off { Text("휴대폰에서 다시 찾으세요.").font(.caption) }
                        else if cue.kind != .straight { Text("남은 거리 \(cue.remaining)m").font(.caption) }
                    } else {
                        Image(systemName: "location.north.fill").foregroundStyle(.mint).font(.title)
                        Text(guide.status).multilineTextAlignment(.center)
                    }
                    if guide.route != nil {
                        if !guide.running {
                            Toggle("진동", isOn: $guide.haptics)
                            Button("안내 시작") { guide.start() }.tint(.teal)
                        }
                        Button(guide.running ? "안내 종료" : "경로 지우기") { guide.stop("경로를 지웠어요.") }
                    }
                }
            }.onChange(of: phase) { _, state in
                if state == .background && guide.running { guide.stop("안내 일시 정지 · 다시 시작하세요.", erase: false) }
            }
        }
    }
}
