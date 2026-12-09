// Garment pictures: hand-authored vector flats (front view) with the measurement lines in the right places.
// Pure functions that return SVG markup, so they can be tested and drawn anywhere (fitting board, picker, lists).
// Not AI imagery: every outline here is geometry written in code.
import type { FieldKey } from './vocab.ts';

export interface Mark { x1: number; y1: number; x2: number; y2: number; cx: number; cy: number }
export interface Figure { viewBox: string; shapes: string; marks: Partial<Record<FieldKey, Mark>> }

const C = 120;                                   // centre line
const mx = (x: number) => 2 * C - x;             // mirror across the centre
const f = (n: number) => Math.round(n * 10) / 10;
const P = (pts: [number, number][]) => pts.map(([x, y], i) => (i ? 'L' : 'M') + f(x) + ' ' + f(y)).join(' ') + ' Z';
const mirrorPts = (pts: [number, number][]) => pts.map(([x, y]) => [mx(x), y] as [number, number]);
const line = (x1: number, y1: number, x2: number, y2: number, cls = 'g-line') => `<path class="${cls}" d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}"/>`;
const dot = (x: number, y: number, r = 2.2) => `<circle class="g-btn" cx="${f(x)}" cy="${f(y)}" r="${r}"/>`;
const hline = (y: number, x1: number, x2: number): Mark => ({ x1, y1: y, x2, y2: y, cx: (x1 + x2) / 2, cy: y });
const vline = (x: number, y1: number, y2: number): Mark => ({ x1: x, y1, x2: x, y2, cx: x, cy: (y1 + y2) / 2 });
const seg = (x1: number, y1: number, x2: number, y2: number): Mark => ({ x1, y1, x2, y2, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 });

type Sleeve = 'none' | 'short' | 'three' | 'long';
type Neck = 'round' | 'scoop' | 'v' | 'collar' | 'stand' | 'lapel' | 'camp';
interface Top {
  sleeve: Sleeve; hem: number; flare?: number; waistY?: number; waistHalf?: number; chestHalf?: number;
  neck: Neck; dip?: number; placket?: boolean; buttons?: number; slit?: number; pockets?: 'chest' | 'flap' | 'welt';
  tip?: number; fitted?: boolean; hemCurve?: boolean; cuff?: boolean; dart?: boolean; belt?: boolean;
}

function topFigure(s: Top): Figure {
  const chestHalf = s.chestHalf ?? 56, waistY = s.waistY ?? 172, waistHalf = s.waistHalf ?? (s.fitted ? 46 : 52);
  const hemHalf = chestHalf + (s.flare ?? 4);
  const tipX = C - (s.tip ?? 68), tipY = 54, armY = 108;
  const dip = s.dip ?? (s.neck === 'v' ? 56 : s.neck === 'scoop' ? 34 : s.neck === 'lapel' ? 0 : 14);
  const neckHalf = s.neck === 'stand' || s.neck === 'collar' || s.neck === 'camp' ? 15 : 17;
  let shapes = '';
  // Sleeves first (behind the body).
  const sleeveLen = { none: 0, short: 36, three: 86, long: 134 }[s.sleeve];
  const sleeveMarks: Partial<Record<FieldKey, Mark>> = {};
  if (s.sleeve !== 'none') {
    const th = (13 * Math.PI) / 180, d = [Math.sin(th), Math.cos(th)], p = [Math.cos(th), -Math.sin(th)];   // d: down-and-out, p: across
    const sx = tipX, sy = tipY, ax = C - chestHalf, ay = armY;
    const mxm = (sx + ax) / 2 - 2, mym = (sy + ay) / 2;
    const cx = mxm - d[0] * sleeveLen, cy = mym + d[1] * sleeveLen;
    const wc = s.sleeve === 'short' ? 46 : s.sleeve === 'three' ? 36 : (s.cuff ? 28 : 31);
    const o1: [number, number] = [cx - p[0] * wc / 2, cy + p[1] * wc / 2], o2: [number, number] = [cx + p[0] * wc / 2, cy - p[1] * wc / 2];
    const L = [[sx - 2, sy + 2], o1, o2, [ax + 1, ay]] as [number, number][];
    shapes += `<path class="g-fill" d="${P(L)}"/><path class="g-fill" d="${P(mirrorPts(L))}"/>`;
    // hem stitch + cuff band
    const cuffA = [cx - p[0] * wc / 2, cy + p[1] * wc / 2], cuffB = [cx + p[0] * wc / 2, cy - p[1] * wc / 2];
    const inset = 7;
    shapes += line(cuffA[0] + d[0] * -inset * -1, cuffA[1] - d[1] * inset, cuffB[0] + d[0] * -inset * -1, cuffB[1] - d[1] * inset, 'g-stitch');
    shapes += line(mx(cuffA[0]) - d[0] * inset * -1, cuffA[1] - d[1] * inset, mx(cuffB[0]) - d[0] * inset * -1, cuffB[1] - d[1] * inset, 'g-stitch');
    // marks on the wearer's right sleeve (viewer's left, mirrored below so the picture reads naturally)
    const along = (t: number) => [mxm - d[0] * sleeveLen * t, mym + d[1] * sleeveLen * t] as [number, number];
    const top = [tipX - 1, tipY + 1] as [number, number], end = [cx, cy] as [number, number];
    sleeveMarks.sleeve_length = seg(mx(top[0]) + 8, top[1] + 4, mx(end[0]) - 3, end[1] - 1);
    const r = along(0.28); const rw = (s.sleeve === 'short' ? 38 : 34) / 2;
    sleeveMarks.sleeve_round = seg(mx(r[0]) - rw + 2, r[1] + 3, mx(r[0]) + rw - 2, r[1] - 3);
    sleeveMarks.cuff = seg(mx(cuffA[0]), cuffA[1], mx(cuffB[0]), cuffB[1]);
    sleeveMarks.wrist = sleeveMarks.cuff;
  }
  // Body
  const slit = s.slit ?? 0;
  const L: [number, number][] = [[C - neckHalf, 38], [tipX, tipY], [C - chestHalf, armY], [C - waistHalf, waistY], [C - hemHalf, s.hem]];
  const body = [...L, ...mirrorPts([...L].reverse())];
  const bodyPath = `<path class="g-fill" d="${P(body)}"/>`;
  shapes += bodyPath;
  // armhole seam on sleeved garments
  if (s.sleeve === 'none') {
    // sleeveless: scoop the armhole in and show the binding
    shapes += `<path class="g-line" d="M${f(tipX)} ${tipY}Q${f(C - chestHalf + 6)} ${armY - 24} ${f(C - chestHalf)} ${armY}"/><path class="g-line" d="M${f(mx(tipX))} ${tipY}Q${f(mx(C - chestHalf + 6))} ${armY - 24} ${f(mx(C - chestHalf))} ${armY}"/>`;
  } else {
    shapes += `<path class="g-stitch" d="M${f(tipX)} ${tipY}L${f(C - chestHalf)} ${armY}"/><path class="g-stitch" d="M${f(mx(tipX))} ${tipY}L${f(mx(C - chestHalf))} ${armY}"/>`;
  }
  // Neck
  const nl = C - neckHalf, nr = C + neckHalf;
  if (s.neck === 'lapel') {
    shapes += `<path class="g-inner" d="M${nl} 36Q${C} 28 ${nr} 36L${C} 124Z"/>`;
    const lap = [[nl - 2, 37], [C - 30, 74], [C - 20, 80], [C - 36, 98], [C, 130], [C, 126]] as [number, number][];
    shapes += `<path class="g-fill" d="${P([[nl, 36], [C - 36, 70], [C - 24, 78], [C - 40, 100], [C - 3, 134], [C, 120]])}"/><path class="g-fill" d="${P(mirrorPts([[nl, 36], [C - 36, 70], [C - 24, 78], [C - 40, 100], [C - 3, 134], [C, 120]]))}"/>`;
    void lap;
  } else if (s.neck === 'v') {
    shapes += `<path class="g-inner" d="M${nl} 38Q${C} 30 ${nr} 38L${C} ${38 + dip}Z"/>`;
  } else if (s.neck === 'collar' || s.neck === 'camp') {
    shapes += `<path class="g-inner" d="M${nl} 38Q${C} 31 ${nr} 38Q${C} 64 ${nl} 38Z"/>`;
    const fl = [[nl - 1, 33], [C - 2, 68], [C - 30, 62], [C - 24, 36]] as [number, number][];
    shapes += `<path class="g-fill" d="${P(fl)}"/><path class="g-fill" d="${P(mirrorPts(fl))}"/>`;
  } else if (s.neck === 'stand') {
    shapes += `<path class="g-inner" d="M${nl} 38Q${C} 30 ${nr} 38Q${C} 44 ${nl} 38Z"/>`;
    shapes += `<path class="g-fill" d="M${nl} 38L${nl} 31Q${C} 25 ${nr} 31L${nr} 38Q${C} 45 ${nl} 38Z"/>`;
  } else {
    shapes += `<path class="g-inner" d="M${nl} 38Q${C} 30 ${nr} 38Q${C} ${38 + dip + 6} ${nl} 38Z"/>`;
    shapes += `<path class="g-stitch" d="M${nl + 3} 41Q${C} ${38 + dip} ${nr - 3} 41"/>`;
  }
  // Placket, buttons
  if (s.placket) {
    const y0 = s.neck === 'stand' ? 44 : s.neck === 'collar' || s.neck === 'camp' ? 64 : 40 + dip;
    shapes += line(C, y0, C, s.hem - (s.hemCurve ? 2 : 0)) + line(C - 6, y0, C - 6, s.hem, 'g-stitch');
    const n = s.buttons ?? 5;
    for (let i = 0; i < n; i++) shapes += dot(C - 0, y0 + 10 + i * ((Math.min(s.hem - 20, 214) - y0 - 10) / Math.max(1, n - 1)));
  }
  if (s.neck === 'lapel') for (let i = 0; i < 3; i++) shapes += dot(C - 4, 138 + i * 22, 2.6);
  if (s.neck === 'v' && s.pockets !== 'welt') { for (let i = 0; i < 4; i++) shapes += dot(C - 3, 104 + i * 22); }
  // Pockets
  if (s.pockets === 'welt' || s.pockets === 'flap') {
    const y = waistY + 30;
    shapes += `<path class="g-line" d="M${C - 46} ${y}L${C - 22} ${y + 2}"/><path class="g-line" d="M${C + 46} ${y}L${C + 22} ${y + 2}"/>`;
    shapes += `<path class="g-stitch" d="M${C - 44} ${y + 6}L${C - 24} ${y + 8}"/><path class="g-stitch" d="M${C + 44} ${y + 6}L${C + 24} ${y + 8}"/>`;
    shapes += `<path class="g-line" d="M${C - 40} 96L${C - 22} 96"/>`;
  }
  if (s.pockets === 'chest') {
    shapes += `<path class="g-line" d="M${C - 46} 100h22v20h-22z"/><path class="g-line" d="M${C + 24} 100h22v20h-22z"/>`;
    shapes += `<path class="g-line" d="M${C - 44} ${waistY + 20}h24v26h-24z"/><path class="g-line" d="M${C + 20} ${waistY + 20}h24v26h-24z"/>`;
  }
  if (s.dart) shapes += `<path class="g-stitch" d="M${C - 30} 118L${C - 22} ${waistY - 4}L${C - 14} 118"/><path class="g-stitch" d="M${C + 30} 118L${C + 22} ${waistY - 4}L${C + 14} 118"/>`;
  if (s.belt) shapes += `<path class="g-line" d="M${C - waistHalf} ${waistY - 4}L${C + waistHalf} ${waistY - 4}"/><path class="g-line" d="M${C - waistHalf} ${waistY + 4}L${C + waistHalf} ${waistY + 4}"/>`;
  // Hem stitch and side slits
  shapes += line(C - hemHalf + 2, s.hem - 7, C + hemHalf - 2, s.hem - 7, 'g-stitch');
  if (slit) shapes += line(C - hemHalf + 1, s.hem - slit, C - hemHalf + 1, s.hem, 'g-slit') + line(C + hemHalf - 1, s.hem - slit, C + hemHalf - 1, s.hem, 'g-slit');

  const hipY = Math.min(s.hem - 24, waistY + 46), hipHalf = Math.min(hemHalf, chestHalf + 2);
  const marks: Partial<Record<FieldKey, Mark>> = {
    chest: hline(122, C - chestHalf + 5, C + chestHalf - 5),
    upper_chest: hline(84, C - chestHalf + 12, C + chestHalf - 12),
    stomach: hline(waistY - 22, C - waistHalf, C + waistHalf),
    waist: hline(waistY, C - waistHalf + 2, C + waistHalf - 2),
    hip: hline(hipY, C - hipHalf, C + hipHalf),
    shoulder: { ...seg(tipX + 2, tipY - 6, mx(tipX) - 2, tipY - 6), cx: C + 42, cy: tipY - 6 },
    back_width: hline(80, C - 40, C + 40),
    length: vline(C + 30, 38, s.hem),
    neck_front: vline(C, 38, 38 + dip + (s.neck === 'round' ? 6 : 0)),
    neck_back: hline(36, nl, nr),
    neck: hline(36, nl, nr), collar: hline(40, nl - 2, nr + 2),
    armhole: seg(tipX + 4, tipY + 2, C - chestHalf + 3, armY),
    point: { x1: C - 24, y1: 134, x2: C - 24, y2: 134, cx: C - 24, cy: 134 },
    ...sleeveMarks,
  };
  if (s.neck === 'lapel') marks.length = vline(C + 38, 38, s.hem);
  return { viewBox: '0 0 240 320', shapes, marks };
}

interface Bottom { waist: number; hip: number; thigh: number; knee: number; calf: number; hem: number; hemInner: number; hemY: number; crotchY?: number; kind: 'pant' | 'salwar' | 'churidar' | 'palazzo' | 'pyjama' }

function bottomFigure(s: Bottom): Figure {
  const crotch = s.crotchY ?? 128, top = 40;
  const outer: [number, number][] = [[C - s.waist, top], [C - s.hip, 88], [C - s.thigh, 142], [C - s.knee, 200], [C - s.calf, 246], [C - s.hem, s.hemY]];
  const leg: [number, number][] = [...outer, [C - s.hemInner, s.hemY], [C - 3, crotch], [C - 3, top + 10]];
  const legL = P(leg), legR = P(mirrorPts(leg));
  let shapes = `<path class="g-fill" d="${legL}"/><path class="g-fill" d="${legR}"/>`;
  shapes += `<path class="g-line" d="M${C} ${top + 14}L${C} ${crotch}"/><path class="g-line" d="M${C - s.waist} ${top + 14}Q${C} ${top + 24} ${C + s.waist} ${top + 14}"/>`;
  shapes += `<path class="g-fill" d="M${C - s.waist} ${top - 4}h${s.waist * 2}v18h${-s.waist * 2}z"/>`;
  shapes += dot(C - 14, top + 5, 2.6) + line(C - 5, top - 4, C - 5, top + 14, 'g-stitch');
  // belt loops / pleat lines / gathers
  if (s.kind === 'pant') shapes += line(C - 28, top + 14, C - 28, 112, 'g-stitch') + line(C + 28, top + 14, C + 28, 112, 'g-stitch') + line(C - 38, 104, C - 24, 98, 'g-line') + line(C + 38, 104, C + 24, 98, 'g-line');
  if (s.kind === 'salwar' || s.kind === 'palazzo') {
    for (const sg of [-1, 1]) for (let i = 0; i < 4; i++) shapes += `<path class="g-stitch" d="M${C + sg * (s.hemInner + 6 + i * ((s.hem - s.hemInner - 10) / 3))} ${s.hemY - 40}L${C + sg * (s.hemInner + 4 + i * ((s.hem - s.hemInner - 8) / 3))} ${s.hemY - 4}"/>`;
  }
  if (s.kind === 'churidar') for (const sg of [-1, 1]) for (let i = 0; i < 5; i++) shapes += `<path class="g-stitch" d="M${C + sg * (s.hemInner + 1)} ${s.hemY - 8 - i * 6}Q${C + sg * ((s.hemInner + s.hem) / 2)} ${s.hemY - 11 - i * 6} ${C + sg * s.hem} ${s.hemY - 8 - i * 6}"/>`;
  if (s.kind === 'pyjama' || s.kind === 'pant') for (const sg of [-1, 1]) shapes += line(C + sg * ((s.hem + s.hemInner) / 2), 150, C + sg * ((s.hem + s.hemInner) / 2), s.hemY - 4, 'g-crease');
  const inner = (y: number) => C + 3 + ((s.hemInner - 3) * (y - crotch)) / (s.hemY - crotch);
  const outerX = (y: number) => {
    const pts = outer; for (let i = 0; i < pts.length - 1; i++) if (y <= pts[i + 1][1]) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; return mx(x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)); }
    return mx(pts[pts.length - 1][0]);
  };
  const marks: Partial<Record<FieldKey, Mark>> = {
    waist: hline(top + 4, C - s.waist + 3, C + s.waist - 3),
    hip: hline(90, C - s.hip + 2, C + s.hip - 2),
    rise: vline(C + 1, top + 4, crotch),
    thigh: hline(148, inner(148) + 3, outerX(148) - 2),
    knee: hline(204, inner(204) + 3, outerX(204) - 2),
    calf: hline(246, inner(246) + 2, outerX(246) - 2),
    bottom: hline(s.hemY - 3, C + s.hemInner + 2, C + s.hem - 2),
    length: vline(C + s.hip + 14, top, s.hemY),
    inseam: seg(C + 10, crotch + 4, C + s.hemInner + 7, s.hemY - 4),
  };
  return { viewBox: '0 0 240 320', shapes, marks };
}

interface Skirt { hemHalf: number; hemY: number; kind: 'lehenga' | 'petticoat' }
function skirtFigure(s: Skirt): Figure {
  const top = 40, wh = 46;
  const edge = (y: number) => wh + ((s.hemHalf - wh) * (y - top)) / (s.hemY - top);
  const pts: [number, number][] = [[C - wh, top], [C - s.hemHalf, s.hemY], [C + s.hemHalf, s.hemY], [C + wh, top]];
  let shapes = `<path class="g-fill" d="M${C - wh} ${top}L${C - s.hemHalf} ${s.hemY}Q${C} ${s.hemY + 14} ${C + s.hemHalf} ${s.hemY}L${C + wh} ${top}Z"/>`;
  void pts;
  shapes += `<path class="g-fill" d="M${C - wh - 2} ${top - 4}h${(wh + 2) * 2}v16h${-(wh + 2) * 2}z"/>`;
  const folds = s.kind === 'lehenga' ? 7 : 4;
  for (let i = 1; i < folds; i++) { const t = i / folds, x0 = C - wh + t * wh * 2, x1 = C - s.hemHalf + t * s.hemHalf * 2; shapes += line(x0, top + 14, x1, s.hemY + 5 * Math.sin(Math.PI * t) + 1, 'g-crease'); }
  if (s.kind === 'lehenga') for (const [y, w] of [[s.hemY - 44, 2], [s.hemY - 30, 1], [s.hemY - 14, 3]] as const) {
    shapes += `<path class="${w === 3 ? 'g-line' : 'g-stitch'}" d="M${C - edge(y)} ${y}Q${C} ${y + 12} ${C + edge(y)} ${y}"/>`;
  }
  else shapes += `<path class="g-stitch" d="M${C - wh + 4} ${top + 12}Q${C} ${top + 20} ${C + wh - 4} ${top + 12}"/>` + line(C - 6, top + 12, C - 10, top + 40, 'g-line') + line(C + 6, top + 12, C + 10, top + 40, 'g-line');
  const marks: Partial<Record<FieldKey, Mark>> = {
    waist: hline(top + 5, C - wh + 3, C + wh - 3),
    hip: hline(96, C - edge(96) + 2, C + edge(96) - 2),
    length: vline(C, top + 16, s.hemY + 6),
  };
  return { viewBox: '0 0 240 320', shapes, marks };
}

function dressFigure(kind: 'frock' | 'gown'): Figure {
  const top = topFigure({ sleeve: kind === 'gown' ? 'short' : 'none', hem: 150, waistY: 150, waistHalf: 44, chestHalf: 52, neck: 'scoop', dip: 26, flare: -8, tip: 60, fitted: true });
  const hemY = kind === 'gown' ? 298 : 270, hh = kind === 'gown' ? 104 : 88;
  const skirt = `<path class="g-fill" d="M${C - 44} 146L${C - hh} ${hemY}Q${C} ${hemY + 14} ${C + hh} ${hemY}L${C + 44} 146Z"/>`;
  let g = '';
  for (let i = 1; i < 8; i++) { const t = i / 8; g += line(C - 44 + t * 88, 156, C - hh + t * hh * 2, hemY + 6 * Math.sin(Math.PI * t), 'g-crease'); }
  const marks = { ...top.marks }; delete marks.hip;
  marks.hip = hline(196, C - 58, C + 58);
  marks.length = vline(C + 30, 38, hemY + 4);
  // skirt drawn first so the bodice sits on top
  return { viewBox: '0 0 240 320', shapes: skirt + g + top.shapes.replace(/<path class="g-stitch" d="M[\d. ]+L[\d. ]+"\/>$/, '') + `<path class="g-line" d="M${C - 44} 150Q${C} 158 ${C + 44} 150"/>`, marks };
}

const TOPS: Record<string, Top> = {
  blouse: { sleeve: 'short', hem: 192, flare: 2, waistY: 168, waistHalf: 44, chestHalf: 54, neck: 'scoop', dip: 30, dart: true, fitted: true, tip: 64 },
  kurti: { sleeve: 'three', hem: 262, flare: 12, waistY: 170, waistHalf: 48, chestHalf: 54, neck: 'round', dip: 20, slit: 52, fitted: true, tip: 66 },
  kurta: { sleeve: 'long', hem: 286, flare: 10, waistY: 176, waistHalf: 56, chestHalf: 58, neck: 'stand', placket: true, buttons: 3, slit: 60, tip: 70 },
  shirt: { sleeve: 'long', hem: 234, flare: 4, waistY: 176, waistHalf: 54, chestHalf: 58, neck: 'collar', placket: true, buttons: 6, pockets: undefined, cuff: true, hemCurve: true, tip: 70 },
  coat: { sleeve: 'long', hem: 246, flare: 6, waistY: 172, waistHalf: 54, chestHalf: 58, neck: 'lapel', pockets: 'welt', tip: 72, cuff: true },
  waistcoat: { sleeve: 'none', hem: 226, flare: 2, waistY: 170, waistHalf: 50, chestHalf: 52, neck: 'v', dip: 62, pockets: 'welt', tip: 52, hemCurve: true },
  safari: { sleeve: 'short', hem: 248, flare: 6, waistY: 174, waistHalf: 56, chestHalf: 58, neck: 'camp', placket: true, buttons: 5, pockets: 'chest', belt: true, tip: 70 },
  bandhgala: { sleeve: 'long', hem: 262, flare: 6, waistY: 174, waistHalf: 52, chestHalf: 58, neck: 'stand', placket: true, buttons: 6, pockets: 'welt', tip: 72, cuff: true },
  sherwani: { sleeve: 'long', hem: 298, flare: 12, waistY: 178, waistHalf: 54, chestHalf: 58, neck: 'stand', placket: true, buttons: 7, slit: 56, tip: 72, cuff: true },
};
TOPS.suit = TOPS.coat;

const BOTTOMS: Record<string, Bottom> = {
  pant: { kind: 'pant', waist: 52, hip: 58, thigh: 58, knee: 44, calf: 40, hem: 38, hemInner: 6, hemY: 296 },
  salwar: { kind: 'salwar', waist: 52, hip: 62, thigh: 66, knee: 54, calf: 40, hem: 30, hemInner: 4, hemY: 290 },
  churidar: { kind: 'churidar', waist: 50, hip: 60, thigh: 56, knee: 40, calf: 28, hem: 20, hemInner: 4, hemY: 296 },
  palazzo: { kind: 'palazzo', waist: 50, hip: 58, thigh: 66, knee: 78, calf: 92, hem: 104, hemInner: 6, hemY: 292 },
  pyjama: { kind: 'pyjama', waist: 52, hip: 60, thigh: 60, knee: 50, calf: 46, hem: 44, hemInner: 6, hemY: 294 },
};

export const FIGURE_GARMENTS = [...Object.keys(TOPS), ...Object.keys(BOTTOMS), 'lehenga', 'petticoat', 'frock', 'gown'];
const cache = new Map<string, Figure>();
export function figure(garment?: string): Figure | undefined {
  if (!garment) return undefined;
  const hit = cache.get(garment); if (hit) return hit;
  let fig: Figure | undefined;
  if (TOPS[garment]) fig = topFigure(TOPS[garment]);
  else if (BOTTOMS[garment]) fig = bottomFigure(BOTTOMS[garment]);
  else if (garment === 'lehenga') fig = skirtFigure({ kind: 'lehenga', hemHalf: 104, hemY: 280 });
  else if (garment === 'petticoat') fig = skirtFigure({ kind: 'petticoat', hemHalf: 74, hemY: 270 });
  else if (garment === 'frock' || garment === 'gown') fig = dressFigure(garment);
  if (fig) cache.set(garment, fig);
  return fig;
}
