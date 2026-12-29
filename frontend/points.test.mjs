import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, context, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, context) });
const { thin } = await import('./lib/publicPoints.ts');

const at = zoom => (x, y) => ({ x: x * 2 ** zoom, y: -y * 2 ** zoom });
const points = kind => Array.from({ length: 900 }, (_, n) =>
  [kind, 127 + ((n * 7919) % 1000) / 1e5, 35 + ((n * 104729) % 997) / 1e5]);
const keys = rows => new Set(rows.map(row => row.slice(0, 3).join()));

test('시설 핀은 다른 시설, 순서, 지도 범위와 무관하게 유지되고 확대해도 남는다', () => {
  const cctv = points('cctv'), signal = points('signal');
  const alone = keys(thin(cctv, at(16), 44));
  assert.ok(alone.size > 0 && alone.size < cctv.length);
  const mixed = keys(thin([...signal, ...cctv].reverse(), at(16), 44));
  for (const key of alone) assert.ok(mixed.has(key));
  assert.equal([...mixed].filter(key => key.startsWith('cctv')).length, alone.size);
  const closer = keys(thin(cctv, at(17), 36));
  for (const key of alone) assert.ok(closer.has(key));
  const inner = ([, x]) => x > 127.004, gap = 44 / 2 ** 16;
  const moved = keys(thin(cctv.filter(([, x]) => x > 127.004 - gap), at(16), 44).filter(inner));
  assert.deepEqual(moved, keys(thin(cctv, at(16), 44).filter(inner)));
  assert.equal(thin(cctv, at(18), 0).length, cctv.length);
});
