export async function POST(request: Request) {
  const url = process.env.ONGIL_AUTH_URL,
    key = process.env.ONGIL_AUTH_ANON_KEY;
  const fail = (error: string) => Response.json({ error }, { status: 400 });
  if (!url?.startsWith("https://") || !key)
    return fail("로그인 연결이 준비되지 않았어요. 비로그인 비교는 가능해요.");
  try {
    const { email, password } = await request.json();
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email ||
      !password
    )
      return fail("이메일과 비밀번호를 입력해 주세요.");
    const response = await fetch(
      new URL("/auth/v1/token?grant_type=password", url),
      {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok)
      return fail("로그인할 수 없어요. 계정 정보와 연결 상태를 확인해 주세요.");
    const { access_token } = await response.json();
    if (!access_token) return fail("로그인 상태를 확인할 수 없어요.");
    return Response.json(
      { access_token },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return fail("로그인 연결을 확인해 주세요.");
  }
}
