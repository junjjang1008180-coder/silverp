type Settings = { KAKAO_REST_KEY?: string };
type Found = { name: string; area: string; point: [number, number]; kind?: string };
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Business and building names come from Kakao's place search. Without the
// owner's key the answer is empty and marked off, and the browser falls back
// to OpenStreetMap.
export async function places(request: Request, env: Settings) {
  const q = new URL(request.url).searchParams.get("q")?.trim().slice(0, 60);
  if (!q) return reply({ places: [] });
  if (!env.KAKAO_REST_KEY) return reply({ places: [], off: true });
  const ask = async (kind: "keyword" | "address") => {
    const r = await fetch(
      `https://dapi.kakao.com/v2/local/search/${kind}.json?size=10&query=${encodeURIComponent(q)}`,
      {
        headers: { Authorization: `KakaoAK ${env.KAKAO_REST_KEY}` },
        signal: AbortSignal.timeout(7000),
      },
    );
    if (!r.ok) throw Error(String(r.status));
    return ((await r.json()) as { documents?: Record<string, string>[] }).documents ?? [];
  };
  try {
    const list: Found[] = (await ask("keyword")).map((d) => ({
      name: d.place_name,
      area: d.road_address_name || d.address_name,
      point: [Number(d.x), Number(d.y)],
      kind: d.category_group_name || d.category_name?.split(" > ").pop(),
    }));
    if (!list.length)
      for (const d of await ask("address"))
        list.push({ name: d.address_name, area: "", point: [Number(d.x), Number(d.y)], kind: "주소" });
    return reply({ places: list.filter((p) => p.name && p.point.every(Number.isFinite)) });
  } catch {
    return reply({ error: "upstream" }, 502);
  }
}
