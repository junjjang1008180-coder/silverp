import type { Pref } from '../app/Compare';
import { deviceLocation, inKorea, type Place } from './national';

export const initialPref: Pref = {priority:'sidewalk', minutes:3};
export const tabKey = 'ongil.planner.v1';
export const welcomeKey = 'ongil.welcome.v1';
export type Planner = {
  points: (Place | null)[];
  drafts: (string | null)[];
  sentence: string;
  pref: Pref;
};
export function reusablePoints(points: Planner['points']) {
  return points.map(p => deviceLocation(p) ? null : p);
}
export function restorePlanner(): Planner {
  const empty = {points:[null,null], drafts:[null,null], sentence:'', pref:initialPref};
  try {
    const data: Planner = JSON.parse(sessionStorage.getItem(tabKey) || 'null');
    if (!data || !Array.isArray(data.points) || data.points.length !== 2 ||
      !Array.isArray(data.drafts) || data.drafts.length !== 2 || typeof data.sentence !== 'string' ||
      !data.drafts.every(s => s === null || typeof s === 'string') ||
      !data.points.every(p => p === null || (typeof p.name === 'string' && inKorea(p.point))) ||
      !['sidewalk','speed','security','help','light'].includes(data.pref.priority) ||
      !Number.isInteger(data.pref.minutes) || data.pref.minutes < 0 || data.pref.minutes > 10) return empty;
    return { ...data, points: reusablePoints(data.points) };
  } catch { return empty; }
}
