import "pretendard/dist/web/static/pretendard-subset.css";
import "./style.css";
const title = "온길 · 야간 귀갓길 비교";
const description = "두 귀갓길의 도보 시간과 보행 환경을 비교해 보세요.";
export const metadata = {
  title,
  description,
  openGraph: { title, description },
};
export const viewport = { viewportFit: "cover" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
