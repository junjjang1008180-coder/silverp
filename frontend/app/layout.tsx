import "pretendard/dist/web/static/pretendard-subset.css";
import "./style.css";
const title = "로디로드 · 내가 고르는 도보 길찾기";
const description = "로디로드에서 로디와 함께 도보 시간과 주변 시설을 비교하고, 내 조건에 맞는 길을 골라 보세요.";
export const metadata = {
  title,
  description,
  openGraph: { title, description, images: ["https://ongil-walk-test.baze.cloud/og.png"] },
};
export const viewport = { viewportFit: "cover" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
