import type { Cue } from './bearings';

export const rodi = {
  favorite: '어떤 길이 좋아?',
  which: (name: string) => `어느 ${name}${(name.charCodeAt(name.length - 1) - 44032) % 28 === 0 ? '를' : '을'} 말하는 거야?`,
  confirmPin: '여기가 맞아?',
  unsupported: '아래 조건 중에서 골라 볼래?',
  resumed: '다시 이어서 갈게!',
  weak: '신호가 약해. 잠깐만!',
  reverse: '어, 반대로 가고 있어!',
  denied: '위치를 켜 줘야 같이 갈 수 있어.',
  offline: '인터넷이 안 되는 것 같아.',
  welcome: '안녕, 나는 로디! 어디로 갈까?',
  search: '어디 가고 싶어?',
  routing: '잠깐만, 길 찾아볼게!',
  fastest: '이 길이 제일 빨라!',
  longer: (extra: string) => `${extra.trim()}만 더 걸어 볼래?`,
  missing: '비교할 자료가 부족해서 빠른 길로 골랐어.',
  start: '나만 따라와!',
  left: ['곧 왼쪽이야!', '여기서 왼쪽!'],
  right: ['곧 오른쪽이야!', '여기서 오른쪽!'],
  straight: '쭉 가면 돼!',
  pause: '잠깐 쉬자.',
  arrived: '도착! 같이 걸어서 좋았어.',
  noPlace: '못 찾았어. 다른 이름으로 찾아볼래?',
  aiError: '음... 잘 모르겠어. 다시 말해 줄래?',
  aiSuccess: '좋아, 그렇게 찾아볼게!',
  off: '어, 길에서 벗어났어! 지도를 확인해 줘.',
  review: '오늘 길은 어땠어?',
  only: '찾은 길이 하나라서 이 길을 골랐어.',
  limit: '정한 시간 안에 갈 수 있는 길이 이 길뿐이야.',
  picked: '네가 고른 길을 살펴볼까?',
  context: '원하는 조건은 자료가 부족해서 다른 주변 정보도 참고했어.',
  explain: {
    speed: (value: string) => `걸어서 ${value.trim()} 정도 걸려.`,
    security: (value: number) => `주변 생활방범 CCTV는 ${value}곳이야.`,
    cameras: (fast: number, mine: number) => `생활방범 CCTV는 빠른 길 ${fast}곳, 이 길 ${mine}곳이야.`,
    help: (value: number) => `주변 도움 시설은 ${value}곳이야.`,
    sidewalk: (value: number) => `인도가 표시된 구간은 ${value}m야.`,
    light: (value: string) => `이 길에는 100m당 조명이 ${value}개 등록돼 있어.`,
    choice: (route: number, metric: string) => `${route}번 길을 골랐어. ${metric}`,
    compare: (label: string, fast: string, mine: string) => `대신 ${label} 수는 빠른 길 ${fast}에서 이 길 ${mine}으로 줄어.`,
    extra: (duration: string) => `빠른 길보다 ${duration.trim()} 더 걸려.`,
  },
};

// GPS keeps a separate high-water mark for each bend in this guidance session.
export function turnHint(cue: Cue, stages?: Map<number, number>) {
  if (cue.kind !== 'left' && cue.kind !== 'right')
    return { face: 'right', text: cue.kind === 'straight' ? rodi.straight : undefined };
  const current = cue.distance <= 10 ? 2 : cue.distance <= 30 ? 1 : 0;
  const id = cue.turnIndex;
  const stage = stages && id !== undefined ? Math.max(current, stages.get(id) ?? 0) : current;
  if (stages && id !== undefined) stages.set(id, stage);
  return stage ? { face: cue.kind, text: rodi[cue.kind][stage - 1] }
    : { face: 'right', text: rodi.straight };
}
