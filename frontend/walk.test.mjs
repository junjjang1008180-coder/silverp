import test from "node:test";
import assert from "node:assert/strict";
import {
  checkRoutes,
  walk,
  lineDistance,
  near,
  readRoutes,
} from "./lib/walk.ts";
import places from "./lib/places.json" with { type: "json" };
import graph from "./public/walk.json" with { type: "json" };
import input from "./lib/sample-request.json" with { type: "json" };
import output from "./lib/sample-response.json" with { type: "json" };

test("공개 장소 두 곳 사이에 실제 도로 연결만 사용", () => {
  const routes = walk(graph, places.광양읍사무소, places.광양희망도서관);
  assert.ok(routes.length >= 2);
  const edges = new Set();
  for (const [a, b, d] of graph.edges) {
    if (d >= 0) edges.add(`${a}-${b}`);
    if (d <= 0) edges.add(`${b}-${a}`);
  }
  for (const r of routes) {
    const line = r.geometry.coordinates;
    for (let i = 1; i < line.length; i++)
      assert.ok(
        edges.has(
          `${graph.nodes.indexOf(line[i - 1])}-${graph.nodes.indexOf(line[i])}`,
        ),
      );
  }
});
test("누락·한 후보·중복 경로·좌표·단위 오류 거부", () => {
  const [a, b] = input.routes;
  for (const routes of [
    [],
    [a],
    [a, { ...a, route_id: "another" }],
    [a, { ...b, duration_minutes: 0 }],
    [a, { ...b, distance_m: 0.251 }],
    [
      a,
      {
        ...b,
        geometry: {
          type: "LineString",
          coordinates: [
            [36, 129],
            [36, 130],
          ],
        },
      },
    ],
  ])
    assert.throws(() => checkRoutes(routes));
  assert.deepEqual(
    readRoutes(
      JSON.stringify({
        type: "FeatureCollection",
        features: input.routes.map(({ geometry, ...properties }) => ({
          type: "Feature",
          geometry,
          properties,
        })),
      }),
    ),
    input.routes,
  );
});
test("선분 중간과 끝점의 최단거리, 정지 및 재진입 중복 억제", () => {
  assert.ok(
    lineDistance(
      [0, 0.0004],
      [
        [-1, 0],
        [1, 0],
      ],
    ) < 50,
  );
  assert.ok(
    lineDistance(
      [1.001, 0],
      [
        [-1, 0],
        [1, 0],
      ],
    ) > 100,
  );
  const s = output.routes[0].segments[0],
    p = s.center,
    out = [0, 0],
    seen = new Set();
  assert.deepEqual(
    [out, p, p, out, p].map((q) => near([s], q, seen).length),
    [0, 1, 0, 0, 0],
  );
});
