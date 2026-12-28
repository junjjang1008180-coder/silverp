import { useEffect, useRef, useState } from 'react';
import { Cctv, Clock3, Footprints, LampWallUp, Store, X } from 'lucide-react';
import { Mascot } from './Mascot';
import { rodi } from '../lib/rodi';
import type { Pref } from './Compare';

const choices = [
  ['speed','빠른 길', Clock3], ['light','밝은 길', LampWallUp],
  ['security','CCTV 많은 길', Cctv], ['sidewalk','인도 있는 길', Footprints],
  ['help','도움 시설 많은 길', Store],
] as const;

export function PreferencePicker({first, pref, finish}: {
  first: boolean; pref: Pref; finish: (pref?: Pref) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [value, set] = useState(pref);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.focus();
    return () => dialog.close();
  }, []);
  return <dialog className="preferencePicker" ref={ref} aria-labelledby="pickTitle" onCancel={() => finish()}>
    {!first && <button className="closePicker" aria-label="설정 닫기" onClick={() => finish()}><X size={20}/></button>}
    <div className="pickerHeading"><Mascot pose="welcome"/>
      <h2 id="pickTitle">{first ? rodi.favorite : '내 선호 설정'}</h2>
      <p>{first ? '도보 길찾기에 반영해요. 나중에 바꿀 수 있어요.' : '길찾기에 적용할 우선 조건을 골라 주세요.'}</p>
    </div>
    <div className="pickGrid">{choices.slice(0, first ? 4 : 5).map(([priority,title,Icon]) =>
      <button key={priority} aria-pressed={first ? undefined : value.priority === priority}
        onClick={() => first ? finish({...value,priority}) : set({...value,priority})}>
        <Icon size={25} strokeWidth={1.8}/>{title}
      </button>)}</div>
    {first ? <button className="skipPicker" onClick={() => finish()}>건너뛰고 길찾기</button> : <>
      <label>허용 우회 시간<select value={value.minutes} onChange={e => set({...value,minutes:Number(e.target.value)})}>
        {Array.from({length:11},(_,i) => <option value={i} key={i}>{i ? `최대 +${i}분` : '우회 없이'}</option>)}
      </select></label>
      <button className="find" onClick={() => finish(value)}>길찾기에 적용하기</button>
    </>}
  </dialog>;
}
