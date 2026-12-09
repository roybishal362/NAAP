import { pocketPlacement, type GarmentDecision } from '../lib/decisions.ts';
import { useId } from 'react';
import { fieldLabel, fmtNum, type Lang } from '../lib/format.ts';
import type { Measurements } from '../lib/parse.ts';
import type { Requirements } from '../lib/requirements.ts';
import type { FieldKey } from '../lib/vocab.ts';

type Line = [number, number, number, number, number, number];
const horizontal: Partial<Record<FieldKey, Line>> = {
  chest: [100,105,192,105,146,105], waist: [103,155,189,155,146,155], hip: [95,200,199,200,146,200],
  shoulder: [89,44,204,44,146,35], neck_front: [147,59,147,87,165,76]
};
const sleeveHem = { sleeveless: 77, short: 107, elbow: 140, threeQuarter: 167, full: 201 };
export function KurtiDrawing({ values, active, carried, sleeve, notes, lang, onPick }: {
  notes?: GarmentDecision[]; values: Measurements; active?: FieldKey; carried: FieldKey[]; sleeve?: Requirements['sleeve']; lang: Lang; onPick?: (k: FieldKey) => void;
}) {
  const id = useId();
  const hem = sleeveHem[sleeve ?? 'elbow'];
  const dx = Math.round((hem - 61) * .34);
  const outline = 'M88 61 122 47 Q146 59 170 47 L204 61 ' + (204 + dx) + ' ' + hem + ' ' + (180 + dx) + ' ' + (hem + 8)
    + ' 193 122 Q187 143 191 165 L213 259 Q147 275 79 259 L101 165 Q105 144 99 122 L' + (112 - dx) + ' ' + (hem + 8) + ' ' + (88 - dx) + ' ' + hem + 'Z';
  const pocket = pocketPlacement(notes);
  const lines: Partial<Record<FieldKey, Line>> = { length:[247,61,247,260,247,189], sleeve_length:[45,61,45,hem,45,96] };
  // Every width already taken stays drawn (like the other garment pictures); the one being asked for is drawn last, on top.
  for (const k of Object.keys(horizontal) as FieldKey[]) if (k !== active && values[k] !== undefined) lines[k] = horizontal[k];
  if (active && horizontal[active]) lines[active] = horizontal[active];
  return <svg className="gf gf-board garment-plate" viewBox="0 24 300 262" role="group" aria-label={lang === 'hi' ? 'कुर्ती का सामने का नाप' : 'Kurti measurements, front view'}>
    <defs><pattern id={id} width="14" height="14" patternUnits="userSpaceOnUse"><path d="M0 14V0h14" fill="none" stroke="currentColor" opacity=".12" strokeWidth=".7"/></pattern></defs>
    <rect x="0" y="24" width="300" height="262" fill={'url(#'+id+')'}/>
    <path d={outline} fill="#e7c9b0" stroke="#f0dfc8" strokeWidth="1.6"/>
    <g fill="none" stroke="#785c50" strokeWidth="1.1" strokeLinecap="round">
      <path d="M122 47 Q124 77 146 89 Q166 77 170 47 M129 52 Q131 73 146 80 Q160 70 164 52 M146 88v36 M141 95v27 M88 61Q102 70 103 110 M204 61Q189 72 189 109 M84 252Q147 266 209 252 M103 161l-11 69m96-69 11 69 M109 93q7 18 8 37m65-37q-7 18-8 37"/>
      <path d={'M'+(89-dx)+' '+(hem-6)+'l23 8m'+(66+2*dx)+' -1 23-8'} />
      <path d="M150 94v1m0 8v1m0 8v1" strokeWidth="2.5"/>
    </g>
    {pocket && <path d={pocket.side === 'left'?'M186 152q-13 15-3 25':'M106 152q13 15 3 25'}
      fill="none" stroke="#584b3a" strokeWidth="2" strokeDasharray={pocket.agreed?undefined:'3 3'}>
      <title>{pocket.note.text}{pocket.agreed?' — '+pocket.note.answer:''}</title></path>}
    {(Object.entries(lines) as [FieldKey, Line][]).map(([key,[x1,y1,x2,y2,x,y]]) => {
      const n = values[key], label = fieldLabel(key, lang);
      const vertical = x1 === x2;
      return <g key={key} data-field={key} role={onPick?'button':undefined} tabIndex={onPick?0:undefined}
        className={'plate-mark'+(active===key?' selected':'')} aria-label={label+(n===undefined?'':' '+fmtNum(n)+'″')}
        onClick={() => onPick?.(key)} onKeyDown={e => { if(onPick && (e.key==='Enter'||e.key===' ')){e.preventDefault();onPick(key);} }}>
        <path d={'M'+x1+' '+y1+'L'+x2+' '+y2} stroke="currentColor" strokeDasharray={carried.includes(key)?'3 3':undefined}/>
        <path d={vertical?'M'+(x1-4)+' '+y1+'h8 M'+(x2-4)+' '+y2+'h8':'M'+x1+' '+(y1-4)+'v8 M'+x2+' '+(y2-4)+'v8'} stroke="currentColor"/>
        <rect x={x-26} y={y-10} width="52" height="20" rx="3"/><text x={x} y={y+4} textAnchor="middle">{n===undefined?'—':fmtNum(n)+'″'}</text>
      </g>;
    })}
  </svg>;
}
