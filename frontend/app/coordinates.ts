export type Geo = [longitude: number, latitude: number];
export function toGeo({ lat, lng }: { lat: number; lng: number }): Geo {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  )
    throw new RangeError("좌표 범위를 확인해 주세요.");
  return [lng, lat];
}
export function fromGeo([lng, lat]: Geo) {
  toGeo({ lat, lng });
  return { lat, lng };
}
