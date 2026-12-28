import type { Place } from "./national";
import type { Point } from "./api-types";
import places from "./places.json";
import { meters } from "./walk";

export const cities: { name: string; from: Place; to: Place }[] = [
  {
    name: "서울",
    from: { name: "시청역", point: [126.9771384, 37.5654774] },
    to: { name: "종각역", point: [126.9831831, 37.5701745] },
  },
  {
    name: "부산",
    from: { name: "부산역", point: [129.0399028, 35.1157262] },
    to: { name: "초량역", point: [129.0429702, 35.1212017] },
  },
  {
    name: "광양",
    from: { name: "광양읍사무소", point: places.광양읍사무소 as Point },
    to: { name: "광양희망도서관", point: places.광양희망도서관 as Point },
  },
];

export const initialTrip =
  cities.find((city) => city.name === "부산") ?? cities[0];

export function identicalPlace(a: Place, b: Place) {
  const normalize = (name: string) => name.replace(/\s/g, "").toLowerCase();
  return (
    normalize(a.name) === normalize(b.name) && meters(a.point, b.point) < 1
  );
}
