import { places } from "../../server/places";
export function GET(request: Request) {
  return places(request, { KAKAO_REST_KEY: process.env.KAKAO_REST_KEY });
}
