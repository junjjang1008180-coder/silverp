import { validPoint } from "../../lib/walk";
import { pedestrian } from "../../lib/provider";
let last = 0;
export async function POST(req: Request) {
  const email = process.env.NEXT_PUBLIC_ROUTING_CONTACT;
  const fail = (error: string) => Response.json({ error }, { status: 400 });
  if (!email || !/^\S+@\S+\.\S+$/.test(email))
    return fail("외부 경로 제공처 이용 설정이 필요해요.");
  if (Date.now() - last < 1100) return fail("잠시 뒤 다시 검색해 주세요.");
  try {
    const points: unknown = await req.json();
    if (
      !Array.isArray(points) ||
      points.length !== 2 ||
      !points.every(
        (p) =>
          validPoint(p) &&
          p[0] > 127.54 &&
          p[0] < 127.63 &&
          p[1] > 34.942 &&
          p[1] < 35.004,
      )
    )
      return fail("광양읍 중심부의 두 지점을 골라주세요.");
    const locations = points.map(([lon, lat]) => ({ lon, lat }));
    if (Date.now() - last < 1100) return fail("잠시 뒤 다시 검색해 주세요.");
    last = Date.now();
    const response = await fetch("https://valhalla1.openstreetmap.de/route", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        "User-Agent": `Ongil-student-demo/1.0 (${email})`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        locations,
        costing: "pedestrian",
        alternates: 2,
        shape_format: "polyline6",
        units: "kilometers",
      }),
    });
    if (!response.ok)
      return fail(
        "외부 도보 경로를 찾지 못했어요. 잠시 뒤 다시 검색해 주세요.",
      );
    const data = await response.json();
    if (!data.alternates?.length)
      return fail("도보 후보가 하나뿐이라 비교할 수 없어요.");
    return Response.json(
      { routes: pedestrian(data) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return fail(
      "외부 경로를 확인할 수 없어요. 지점을 바꾸거나 다시 시도해 주세요.",
    );
  }
}
