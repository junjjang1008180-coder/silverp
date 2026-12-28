// 실행 중인 로디로드에서 사용: node frontend/qa/walk-flow.mjs <주소>
// Playwright와 Chromium이 있는 환경용. 실제 사용자 저장소와 분리된 새 세션만 쓴다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import places from '../lib/places.json' with { type: 'json' };

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = new URL(process.argv[2] || 'http://localhost:5173');
const [longitude, latitude] = places.광양고등학교;
const browser = await chromium.launch();
try {
  for (const [width, height] of [[360,800],[390,844],[1157,889],[1366,768],[1440,900]]) {
    const page = await browser.newPage({
      viewport: { width, height },
      geolocation: { longitude, latitude, accuracy: 5 },
      permissions: ['geolocation'],
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.setDefaultTimeout(12000);
    const button = name => page.getByRole('button', { name, exact: true });
    const visible = async name => {
      const target = button(name);
      await target.waitFor();
      const reachable = await target.evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.height >= 44 && [r.top + 2, r.bottom - 2].every(y =>
          el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
      });
      assert(reachable, `${width}: ${name} 가림`);
      return target;
    };
    await page.goto(origin.href, { waitUntil: 'domcontentloaded' });
    await button('건너뛰고 길찾기').click();
    await button('주변 시설').click();
    await button('소방 시설').click();
    await button('주변 시설 1').click();
    for (const [label, name] of [['출발지 검색','광양고'], ['도착지 검색','광양여고']]) {
      const field = page.getByLabel(label, { exact: true });
      assert.equal(await field.inputValue(), '');
      await field.fill(name);
    }
    let requests = 0;
    await page.route('**/walk.json', async route => {
      requests++;
      // 느린 응답 중 두 번째 탭이 입력창에 닿던 문제를 재현한다.
      await new Promise(resolve => setTimeout(resolve, 250));
      await route.continue();
    });
    await (await visible('도보 길찾기')).dblclick();
    await page.getByText('광양고등학교 → 광양여자고등학교', { exact: true }).first().waitFor();
    assert.equal(requests, 1);
    await (await visible('GPS 안내 시작')).click();
    await page.getByRole('heading', {name: 'GPS 안내 중'}).waitFor();
    await button('안내 종료').click();
    await page.getByText('안내를 종료했어요.', {exact:true}).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS ${width}×${height}`);
  }
} finally {
  await browser.close();
}
