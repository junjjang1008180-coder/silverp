import SwiftUI
import WatchConnectivity

final class Sender: NSObject, ObservableObject, WCSessionDelegate {
    @Published var status = "웹에서 선택한 길을 복사한 뒤 붙여넣어 주세요."
    @Published var distance: Int?
    @Published var sending = false
    private var token: String?
    private var request: UUID?
    override init() {
        super.init()
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
    }
    func clear(_ text: String) {
        request = nil; sending = false; distance = nil; token = nil; status = text
    }
    func load(_ text: String) {
        guard !sending else { return }
        clear("로디로드에서 경로를 다시 복사해 주세요.")
        guard text.utf8.count < 35000, let fragment = URLComponents(string: text.trimmingCharacters(in: .whitespacesAndNewlines))?.fragment,
              fragment.hasPrefix("watch=") else { return }
        let value = String(fragment.dropFirst(6))
        guard let route = Walk(value) else { return }
        token = value; distance = route.length
        status = "워치에서 로디로드를 열고 거리를 확인한 뒤 보내세요."
    }
    func send() {
        guard !sending, let token else { return }
        guard WCSession.isSupported() else { status = "워치 연결을 지원하지 않아요."; return }
        let session = WCSession.default
        guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled, session.isReachable else {
            status = "페어링과 워치 앱 설치를 확인하고, 워치에서 로디로드를 연 채 다시 보내세요."; return
        }
        let id = UUID(); request = id; sending = true; status = "워치 응답을 기다려요…"
        func finish(_ message: String, success: Bool) {
            DispatchQueue.main.async { [weak self] in
                guard let self, self.request == id else { return }
                if success { self.clear(message) }
                else { self.sending = false; self.request = nil; self.status = message }
            }
        }
        session.sendMessage(["route":token], replyHandler: { response in
            let ok = response["ok"] as? Bool == true
            finish(ok ? "워치가 경로를 받았어요. 워치에서 안내를 시작하세요." : "워치에서 기존 경로를 종료한 뒤 다시 보내세요.", success: ok)
        }, errorHandler: { _ in finish("연결이 끊겼어요. 워치 화면을 확인하고 다시 보내세요.", success: false) })
        DispatchQueue.main.asyncAfter(deadline: .now()+15) { finish("수신 확인이 없어요. 워치에서 경로를 확인한 뒤 다시 시도하세요.", success: false) }
    }
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if error != nil { DispatchQueue.main.async { self.status = "워치 연결에 실패했어요. 앱을 다시 열어 주세요." } }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}

@main struct PhoneApp: App {
    @StateObject private var sender = Sender()
    var body: some Scene {
        WindowGroup {
            NavigationStack {
                VStack(alignment: .leading, spacing: 22) {
                    Label("로디로드", systemImage: "applewatch").font(.headline).foregroundStyle(.teal)
                    Text("손목으로 이어 걷기").font(.largeTitle.bold())
                    if let d = sender.distance { Text("선택한 길 · 약 \(d)m").font(.title2.bold()) }
                    Text(sender.status)
                    PasteButton(payloadType: String.self) { values in sender.load(values.first ?? "") }.disabled(sender.sending)
                    if sender.distance != nil {
                        Button("애플워치로 보내기") { sender.send() }.buttonStyle(.borderedProminent).disabled(sender.sending)
                        Button("경로 지우기") { sender.clear("경로를 지웠어요.") }.disabled(sender.sending)
                    }
                    Spacer()
                    Text("선택한 도로 선만 전송해요. 복사한 링크는 다른 내용으로 덮어쓰기 전까지 클립보드에 남을 수 있어요.").font(.footnote).foregroundStyle(.secondary)
                }.padding(26).tint(.teal)
            }.onOpenURL { url in
                if url.scheme == "ongilwalk" && url.host == "import" && !sender.sending {
                    sender.clear("붙여넣기를 눌러 방금 복사한 경로를 확인하세요.")
                }
            }
        }
    }
}
