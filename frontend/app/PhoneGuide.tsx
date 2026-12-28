import { useRef, useState } from "react";
import { Bell } from "lucide-react";

export default function PhoneGuide({
  dim,
  distance,
}: {
  dim: string;
  distance: number;
}) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const lock = useRef(false);
  async function test() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if (
        !window.isSecureContext ||
        !("Notification" in window) ||
        !("serviceWorker" in navigator)
      ) {
        setStatus(
          "여기서는 기기 알림을 요청할 수 없어요. 위의 화면 안내를 이용해 주세요.",
        );
        return;
      }
      const permission =
        Notification.permission === "default"
          ? await Notification.requestPermission()
          : Notification.permission;
      if (permission !== "granted") {
        setStatus("알림이 허용되지 않았어요. 화면 안내는 그대로 볼 수 있어요.");
        return;
      }
      await navigator.serviceWorker.register("./notice-worker.js");
      const worker = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) => setTimeout(reject, 8000)),
      ]);
      await worker.showNotification("로디로드 · 테스트 알림", {
        body: "이 알림이 보이면 기기별 수신 확인표에 표시해 주세요.",
        tag: "ongil-test",
      });
      setSent(true);
      setStatus(
        "알림 1건을 요청했어요. 기기에서 직접 수신 여부를 확인해 주세요.",
      );
      return;
    } catch {
      setStatus("기기 알림을 요청하지 못했어요. 화면 안내를 이용해 주세요.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <>
      <p>
        약 {distance}m 중 조명이 부족한 구간은 {dim}예요.
      </p>
      <details className="notice">
        <summary>기기 알림 시험 · 워치 미확인</summary>
        <p className="note">
          아이폰은 iOS 16.4 이상에서 Safari의 공유 → 홈 화면에 추가 후
          아이콘으로 열어주세요. 삼성폰은 Chrome 또는 삼성 인터넷에서 열고 알림을 허용해 주세요. 워치 없이도 화면 안내는 계속돼요.
        </p>
        <button className="locate" disabled={busy || sent} onClick={test}>
          <Bell size={18} />
          {busy ? "요청 중…" : sent ? "시험 요청 완료" : "테스트 알림 1건 요청"}
        </button>
        <p className="note" role="status">
          {status}
        </p>
        <fieldset>
          <legend>직접 받은 기기만 표시하세요</legend>
          {["휴대폰", "워치"].map((name) => (
            <label key={name}>
              <input type="checkbox" />
              {name}에서 알림을 봤어요
            </label>
          ))}
        </fieldset>
        <p className="note">표시는 이 화면을 나가면 사라져요.</p>
      </details>
    </>
  );
}
