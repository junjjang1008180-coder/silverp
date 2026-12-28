import type { Fix } from './bearings';
import { inKorea } from './national';
import type { Point } from './api-types';

export function locationBlockedByPage() {
  type Policy = { allowsFeature: (feature: string) => boolean };
  const page = document as Document & { permissionsPolicy?: Policy; featurePolicy?: Policy };
  return (page.permissionsPolicy ?? page.featurePolicy)?.allowsFeature?.('geolocation') === false;
}

export const blockedLocationMessage = '이 화면에서는 위치 권한을 사용할 수 없어요. 공개 주소를 브라우저 새 탭에서 열어 주세요.';

export function readFix({coords, timestamp}: GeolocationPosition): Fix | undefined {
  const point: Point = [coords.longitude, coords.latitude];
  const age = Math.abs(Date.now() - timestamp);
  if (!inKorea(point) || !Number.isFinite(age) || age >= 15000 ||
      !Number.isFinite(coords.accuracy) || coords.accuracy <= 0 || coords.accuracy > 25) return;
  return {
    point, accuracy: coords.accuracy,
    heading: coords.speed !== null && coords.speed > 0.8 && Number.isFinite(coords.heading)
      ? coords.heading : null,
  };
}

// A phone may return a cached or network-based estimate before its GPS fix.
export function locateOnce(
  accept: (fix: Fix) => void,
  report: (kind: 'weak' | 'timeout' | 'denied' | 'unsupported' | 'outside') => void,
) {
  let watch: number | undefined;
  let active = true;
  let outside = false;
  let best: Fix | undefined;
  const timer = window.setTimeout(complete, 10000);
  function cancel() {
    if (!active) return;
    active = false;
    window.clearTimeout(timer);
    if (watch !== undefined) navigator.geolocation.clearWatch(watch);
  }
  function finish(kind: Parameters<typeof report>[0]) {
    if (!active) return;
    cancel();
    report(kind);
  }
  function complete() {
    if (!active) return;
    if (!best || best.accuracy > 1000) return finish(outside && !best ? 'outside' : 'timeout');
    cancel();
    accept(best);
  }
  try {
    const geo = navigator.geolocation;
    if (locationBlockedByPage()) finish('denied');
    else if (!geo) finish('unsupported');
    else {
      watch = geo.watchPosition(({coords, timestamp}) => {
        if (!active) return;
        const point: Point = [coords.longitude, coords.latitude];
        const accuracy = coords.accuracy;
        outside = !inKorea(point);
        if (!outside && Math.abs(Date.now() - timestamp) < 15000 && Number.isFinite(accuracy) && accuracy > 0 &&
          (!best || accuracy < best.accuracy)) best = { point, accuracy, heading:null };
        if (best && best.accuracy <= 60) complete();
        else report('weak');
      }, error => {
        if (!active) return;
        if (error.code === 1) finish('denied');
        else if (error.code === 3) complete();
        else report('weak');
      }, {maximumAge: 0, enableHighAccuracy: true, timeout: 10000});
      if (!active) geo.clearWatch(watch);
    }
  } catch { finish('unsupported'); }
  return cancel;
}
