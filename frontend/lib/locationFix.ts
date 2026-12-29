import type { Fix } from './bearings';
import { inKorea } from './national';
import type { Point } from './api-types';

export function locationBlockedByPage() {
  type Policy = { allowsFeature: (feature: string) => boolean };
  const page = document as Document & { permissionsPolicy?: Policy; featurePolicy?: Policy };
  return (page.permissionsPolicy ?? page.featurePolicy)?.allowsFeature?.('geolocation') === false;
}

export const blockedLocationMessage = '이 화면에서는 위치 권한을 사용할 수 없어요. 공개 주소를 브라우저 새 탭에서 열어 주세요.';

const freshFor = 15000;
export const guidanceAccuracy = 25;
// A very recent high-quality fix can be reused when switching from start to guidance.
const options = { maximumAge: 2500, enableHighAccuracy: true };

function estimate({coords, timestamp}: GeolocationPosition): Fix | undefined {
  const point: Point = [coords.longitude, coords.latitude];
  const age = Math.abs(Date.now() - timestamp);
  if (!inKorea(point) || !Number.isFinite(age) || age >= freshFor ||
      !Number.isFinite(coords.accuracy) || coords.accuracy <= 0) return;
  return {
    point, accuracy: coords.accuracy,
    heading: coords.speed !== null && coords.speed > 0.8 && Number.isFinite(coords.heading)
      ? coords.heading : null,
  };
}

export function readFix(position: GeolocationPosition): Fix | undefined {
  const fix = estimate(position);
  return fix && fix.accuracy <= guidanceAccuracy ? fix : undefined;
}

// Keep the current listener alive during backoff: some phones return a good fix
// immediately after TIMEOUT. Replace a stalled listener, never stack listeners.
export function followPosition(
  ready: (fix: Fix, time: number) => void,
  waiting: (accuracy?: number) => void,
  fail: (denied: boolean) => void,
) {
  let generation = 0, delay = 1200, lastTime = 0;
  let watch: number | undefined, expire: number | undefined;
  let watchdog: number | undefined, retry: number | undefined;
  function clearTimers() {
    window.clearTimeout(expire);
    window.clearTimeout(watchdog);
    window.clearTimeout(retry);
    retry = undefined;
  }
  function clear() {
    generation++;
    clearTimers();
    if (watch !== undefined) navigator.geolocation.clearWatch(watch);
    watch = undefined;
  }
  function open() {
    clear();
    if (document.hidden) return;
    const id = generation;
    const active = () => id === generation && !document.hidden;
    function stop(denied: boolean) {
      clear();
      fail(denied);
    }
    function reconnect() {
      if (!active() || retry !== undefined) return;
      clearTimers();
      waiting();
      retry = window.setTimeout(() => { if (active()) open(); }, delay);
      delay = Math.min(8000, delay * 2);
    }
    function arm(remaining: number) {
      clearTimers();
      expire = window.setTimeout(() => { if (active()) waiting(); }, remaining);
      watchdog = window.setTimeout(reconnect, 30000);
    }
    try {
      if (locationBlockedByPage()) return stop(true);
      if (!navigator.geolocation) return stop(false);
      arm(8000);
      const token = navigator.geolocation.watchPosition(position => {
        if (!active() || position.timestamp <= lastTime) return;
        const fix = readFix(position);
        if (!fix) {
          const rough = estimate(position);
          if (rough || !lastTime) {
            window.clearTimeout(expire);
            waiting(rough?.accuracy);
          }
          return;
        }
        lastTime = position.timestamp;
        delay = 1200;
        arm(freshFor - Math.abs(Date.now() - lastTime));
        ready(fix, lastTime);
      }, error => {
        if (!active()) return;
        if (error.code === 1) stop(true);
        else reconnect();
      }, { ...options, timeout: 30000 });
      if (id === generation) watch = token;
      else navigator.geolocation.clearWatch(token);
    } catch (error) {
      stop(error instanceof DOMException && error.name === 'SecurityError');
    }
  }
  open();
  return clear;
}

// A phone may return a cached or network-based estimate before its GPS fix.
export function locateOnce(
  accept: (fix: Fix) => void,
  report: (kind: 'weak' | 'retrying' | 'timeout' | 'denied' | 'unsupported' | 'outside') => void,
) {
  let watch: number | undefined, timer: number | undefined;
  let active = true, outside = false, extended = false, generation = 0;
  let best: { fix: Fix; time: number } | undefined;
  function clear() {
    generation++;
    window.clearTimeout(timer);
    if (watch !== undefined) navigator.geolocation.clearWatch(watch);
    watch = undefined;
  }
  function cancel() {
    active = false;
    clear();
  }
  function finish(kind: Parameters<typeof report>[0]) {
    if (!active) return;
    cancel();
    report(kind);
  }
  function complete() {
    if (!active) return;
    if (best && Math.abs(Date.now() - best.time) < freshFor) {
      cancel();
      accept(best.fix);
    } else if (outside) finish('outside');
    else if (!extended) {
      extended = true;
      report('retrying');
      start(15000);
    } else finish('timeout');
  }
  function start(timeout: number) {
    clear();
    best = undefined;
    const id = generation;
    try {
      const geo = navigator.geolocation;
      if (locationBlockedByPage()) return finish('denied');
      if (!geo) return finish('unsupported');
      timer = window.setTimeout(complete, timeout);
      const token = geo.watchPosition(position => {
        if (id !== generation) return;
        const {coords, timestamp} = position;
        outside = !inKorea([coords.longitude, coords.latitude]);
        const fix = estimate(position);
        if (fix && fix.accuracy <= 1000 && (!best || fix.accuracy < best.fix.accuracy ||
            Math.abs(Date.now() - best.time) >= freshFor)) best = { fix: {...fix, heading: null}, time: timestamp };
        if (best && best.fix.accuracy <= 60) complete();
        else if (!extended) report('weak');
      }, error => {
        if (id !== generation) return;
        if (error.code === 1) finish('denied');
        else if (error.code === 3) complete();
        else if (!extended) report('weak');
      }, { ...options, timeout });
      if (id === generation) watch = token;
      else geo.clearWatch(token);
    } catch (error) {
      finish(error instanceof DOMException && error.name === 'SecurityError' ? 'denied' : 'unsupported');
    }
  }
  start(10000);
  return cancel;
}
