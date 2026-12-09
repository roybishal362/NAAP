import { KurtiDrawing } from './KurtiDrawing.tsx';
import type { Requirements } from '../lib/requirements.ts';
// The garment picture: a flat drawing of the chosen garment with every measurement drawn where it is taken.
// A value taken is ink, a carried-over value is chalk blue, a missing one is a grey dashed line, and the one being asked for is tape yellow.
import { figure } from '../lib/garments.ts';
import { fieldLabel, fmtNum, garmentFields, type Lang } from '../lib/format.ts';
import type { Measurements } from '../lib/parse.ts';
import type { FieldKey } from '../lib/vocab.ts';
import './garments.css';

export function GarmentThumb({ garment, size = 44 }: { garment?: string; size?: number }) {
  const fig = figure(garment);
  if (!fig) return <span className="gf-thumb gf-none" style={{ width: size, height: size }} aria-hidden="true" />;
  return <svg className="gf gf-thumb" viewBox={fig.viewBox} width={size} height={size * 1.2} aria-hidden="true" focusable="false"
    preserveAspectRatio="xMidYMid meet"><g dangerouslySetInnerHTML={{ __html: fig.shapes }} /></svg>;
}

/** A full-detail line drawing of the garment, no measurement marks: the picture for a design that has no photo yet. */
export function GarmentSketch({ garment }: { garment?: string }) {
  const fig = figure(garment);
  if (!fig) return null;
  return <svg className="gf gf-sketch" viewBox={fig.viewBox} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
    <g dangerouslySetInnerHTML={{ __html: fig.shapes }} /></svg>;
}

export function GarmentFigure({ garment, values, carried = [], active, soon = [], lang, onPick, sleeve, notes, width = 240 }: {
  soon?: FieldKey[]; notes?: import('../lib/decisions.ts').GarmentDecision[]; sleeve?: Requirements['sleeve']; garment?: string; values: Measurements; carried?: FieldKey[]; active?: FieldKey; lang: Lang; onPick?: (k: FieldKey) => void; width?: number;
}) {
  const fig = figure(garment);
  if (!fig) return null;
  if (garment === 'kurti') return <KurtiDrawing values={values} active={active} carried={carried} sleeve={sleeve} notes={notes} lang={lang} onPick={onPick}/>;
  const fields = new Set<FieldKey>([...garmentFields(garment), ...(Object.keys(values) as FieldKey[])]);
  const keys = (Object.keys(fig.marks) as FieldKey[]).filter((k) => fields.has(k));
  // neck_back/neck and collar/neck draw on the same spot: show the first one the garment really has.
  const drawn = keys.filter(k => k === active || soon.includes(k) || values[k] !== undefined || (k === 'length' || k === 'sleeve_length'));
  return <svg className="gf gf-board" viewBox={fig.viewBox} width={width} height={width * (320 / 240)} role="group"
    aria-label={lang === 'hi' ? 'नाप की तस्वीर' : 'Measurement picture'}>
    <g dangerouslySetInnerHTML={{ __html: fig.shapes }} />
    {drawn.map((k) => {
      const m = fig.marks[k]!, v = values[k];
      const state = k === active ? 'active' : v === undefined && soon.includes(k) ? 'soon' : v === undefined ? 'empty' : carried.includes(k) ? 'carried' : 'taken';
      const text = v === undefined ? '' : fmtNum(v);
      const w = Math.max(18, text.length * 7 + 12);
      return <g key={k} className={'gf-mark gf-' + state} data-field={k} role={onPick ? 'button' : undefined} tabIndex={onPick ? 0 : undefined}
        aria-label={`${fieldLabel(k, lang)}${v !== undefined ? ' ' + fmtNum(v) : ''}`}
        onClick={onPick ? () => onPick(k) : undefined} onKeyDown={onPick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(k); } } : undefined}>
        <path className="gf-halo" d={`M${m.x1} ${m.y1}L${m.x2} ${m.y2}`} />
        <path className="gf-dim" d={`M${m.x1} ${m.y1}L${m.x2} ${m.y2}`} />
        <circle className="gf-end" cx={m.x1} cy={m.y1} r="2.6" /><circle className="gf-end" cx={m.x2} cy={m.y2} r="2.6" />
        <rect className="gf-pill" x={m.cx - w / 2} y={m.cy - 8.5} width={w} height="17" rx="8.5" />
        <text className="gf-val" x={m.cx} y={m.cy + 3.8} textAnchor="middle">{state === 'active' && !text ? '?' : text || '·'}</text>
      </g>;
    })}
  </svg>;
}
