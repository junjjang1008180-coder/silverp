import { checkRoutes } from "./walk";
import type { Point } from "./api-types";

// Valhalla의 polyline6은 위도 변화량, 경도 변화량 순서다.
function coordinates(shape: string) {
  const points: Point[] = [];
  let pos = 0,
    lat = 0,
    lng = 0;
  function delta() {
    let value = 0,
      shift = 0,
      b;
    do {
      if (pos >= shape.length || shift > 30)
        throw Error("경로 선이 잘못됐어요.");
      b = shape.charCodeAt(pos++) - 63;
      if (b < 0 || b > 63) throw Error("경로를 읽지 못했어요.");
      value |= (b & 31) << shift;
      shift += 5;
    } while (b >= 32);
    return value & 1 ? ~(value >>> 1) : value >>> 1;
  }
  while (pos < shape.length) {
    lat += delta();
    lng += delta();
    points.push([lng / 1e6, lat / 1e6]);
  }
  return points;
}
type Trip = {
  legs: { shape: string }[];
  summary: { length: number; time: number };
};
export function pedestrian(data: {
  trip: Trip;
  alternates?: { trip: Trip }[];
}) {
  const list = [data.trip, ...(data.alternates ?? []).map((a) => a.trip)];
  return checkRoutes(
    list.map((t, i) => ({
      route_id: `path_${i + 1}`,
      geometry: {
        type: "LineString",
        coordinates: coordinates(t.legs[0].shape),
      },
      distance_m: t.summary.length * 1000,
      duration_minutes: t.summary.time / 60,
    })),
  );
}
