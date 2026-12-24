import test from "node:test";
import assert from "node:assert/strict";
import { toGeo, fromGeo } from "./app/coordinates.ts";
test("경도 우선 GeoJSON과 지도 좌표 왕복", () => {
  assert.deepEqual(toGeo({ lat: 34, lng: 127 }), [127, 34]);
  for (const pair of [
    [127, 34],
    [-120.25, -36],
    [0, 0],
    [180, 90],
    [-180, -90],
  ])
    assert.deepEqual(toGeo(fromGeo(pair)), pair);
});
test("순서가 뒤바뀐 국내 좌표와 비정상 값 거부", () => {
  for (const pair of [
    [34, 127],
    [181, 0],
    [NaN, 1],
    [0, Infinity],
  ])
    assert.throws(() => fromGeo(pair), RangeError);
});
