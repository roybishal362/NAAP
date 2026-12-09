// "Bigger shops": a glimpse, on sample data, of where the same book goes next. Real code on the same models
// (orders, change log, cutter sheet, size logic), clearly labelled as a preview so no one mistakes it for a shipped feature.
import { useMemo, useState } from 'react';
import { money } from '../lib/billing.ts';
import type { Order } from '../lib/db.ts';
import { fieldLabel, fmtNum, type Lang } from '../lib/format.ts';
import { STAGES } from '../lib/history.ts';
import { balanceOf, isLate, shopDay } from '../lib/orders.ts';
import { counterChange, sampleRoll, sizeSplit } from '../lib/preview.ts';
import { I } from './Icon.tsx';
import { tr } from './kit.tsx';
import { localDay } from '../lib/schedule.ts';

const NOW = Date.now();
const hm = (at: number) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const PRINTED = NOW - 95 * 6e4, CHANGED = NOW - 40 * 6e4;
const day = (d: number) => localDay(new Date(NOW + d * 864e5));
function branchOrders(seed: number, n: number): Order[] {
  return Array.from({ length: n }, (_, i) => {
    const k = (i * 7 + seed) % 11;
    const status = STAGES[k % 6];
    const price = 500 + ((i * 131 + seed * 17) % 12) * 100;
    return { id: seed * 1000 + i, customerId: i, customerName: 'x', items: [{ garment: 'shirt', measurements: {} }], status, price, advance: k % 3 ? 200 : price,
      delivery: day(k % 9 === 0 && status !== 'ready' && status !== 'delivered' ? -2 : (k % 7) + (status === 'delivered' ? -8 : 0)), createdAt: NOW - 10 * 864e5, updatedAt: NOW } as Order;
  });
}

export function Preview({ lang, section }: { lang: Lang; section?: 'branches' | 'uniforms' }) {
  const t = tr(lang);
  const branches = useMemo(() => [
    { hi: 'मेन रोड (यह दुकान)', en: 'Main Road (this shop)', orders: branchOrders(1, 34) },
    { hi: 'स्टेशन रोड', en: 'Station Road', orders: branchOrders(2, 21) },
    { hi: 'सिलाई यूनिट', en: 'Stitching unit', orders: branchOrders(3, 48) },
  ], []);
  const roll = useMemo(() => sampleRoll(120), []);
  const split = useMemo(() => sizeSplit(roll), [roll]);
  const shirt: Order = { id: 2214, customerId: 9, customerName: t('रमेश वर्मा', 'Ramesh Verma'), items: [{ garment: 'shirt', measurements: { chest: 40, shoulder: 18, sleeve_length: 24, wrist: 9, collar: 15.5 } }], status: 'cutting', createdAt: NOW - 864e5, updatedAt: NOW };
  const change = counterChange(shirt, 0, 'wrist', 9.5, t('ग्राहक को कफ़ ढीला चाहिए', 'Customer wants a looser cuff'), CHANGED)[0];
  const [sent, setSent] = useState<number>();
  const [seen, setSeen] = useState(false);
  const max = Math.max(...split.rows.map((r) => r.count));

  return <div className="main wide preview">
    <div className="preview-band"><I n="eye" s={18} />{t('झलक · नमूना डेटा · अभी चालू सुविधा नहीं', 'Preview · sample data · not a live feature yet')}</div>
    <div className="pagehead"><div className="titles"><h1>{section === 'uniforms' ? t('यूनिफ़ॉर्म उत्पादन', 'Uniform production') : section === 'branches' ? t('शाखाओं का काम', 'Branch handoffs') : t('बड़ी दुकानों के लिए', 'For bigger shops')}</h1>
      <p>{t('वही बही, वही नाप और वही बदलाव-लॉग: ब्रांच, कारीगर और यूनिफ़ॉर्म ऑर्डर तक।', 'The same book, measurements and change log, stretched to branches, cutters and uniform orders.')}</p></div></div>
    <div className="grid2">
      {section !== 'uniforms' && <><section className="card card-pad stack sample-frame">
        <h2 className="t-section hstack"><I n="building" s={20} />{t('ब्रांच एक नज़र में', 'Branches at a glance')}<span className="spacer" /><span className="chip chip-sample">{t('नमूना', 'Sample')}</span></h2>
        <div className="tblwrap"><table className="tbl"><thead><tr><th>{t('ब्रांच', 'Branch')}</th><th className="r">{t('चालू', 'Open')}</th><th className="r">{t('लेट', 'Late')}</th><th className="r">{t('तैयार', 'Ready')}</th><th className="r">{t('लेना है', 'To collect')}</th></tr></thead>
          <tbody>{branches.map((b) => { const d = shopDay(b.orders); return <tr key={b.en}><td><b>{t(b.hi, b.en)}</b></td><td className="r num">{d.open.length}</td>
            <td className={'r num' + (d.late.length ? ' late-t' : '')}>{d.late.length}</td><td className="r num ok-t">{d.ready.length}</td><td className="r num">{money(b.orders.reduce((s, o) => s + Math.max(0, balanceOf(o)), 0))}</td></tr>; })}</tbody></table></div>
        <p className="t-meta">{t(`सबसे ज़्यादा लेट: ${t(branches[2].hi, branches[2].en)} (${branches[2].orders.filter((o) => isLate(o)).length})। हर ब्रांच की बही अपने फ़ोन पर; मालिक को सिर्फ़ ये गिनतियाँ।`, `Most late: ${branches[2].en} (${branches[2].orders.filter((o) => isLate(o)).length}). Each branch keeps its own book; the owner sees only these counts.`)}</p>

        <h2 className="t-section hstack" style={{ marginTop: 8 }}><I n="scissors" s={20} />{t('काउंटर का बदलाव कारीगर तक', 'A counter change reaches the cutter')}</h2>
        <div className="cutter-flow">
          <div className="fl"><span className="ic"><I n="print" s={18} /></span><span>{t('कटिंग पर्ची छपी · रफ़ीक भाई', 'Cutter sheet printed · Rafiq')}<small>NP-2214 · {shirt.customerName} · {t('शर्ट', 'Shirt')}</small></span><span className="t-meta">{hm(PRINTED)}</span></div>
          <div className="fl chalk"><span className="ic"><I n="edit" s={18} /></span><span><b>{fieldLabel('wrist', lang)} {fmtNum(change.from!)} → {fmtNum(change.to!)}″</b><small>{change.reason} · {t('काउंटर पर बदला', 'changed at the counter')}</small></span><span className="t-meta">{hm(CHANGED)}</span></div>
          {!sent ? <div className="fl late"><span className="ic"><I n="alert" s={18} /></span><span><b>{t('रफ़ीक की पर्ची पुरानी है', 'Rafiq’s sheet is out of date')}</b><small>{t('कटिंग से पहले नई पर्ची भेजें', 'Send the new sheet before cutting')}</small></span>
            <button className="btn btn-primary btn-sm" onClick={() => setSent(Date.now())}>{t('नई पर्ची भेजो', 'Send new sheet')}</button></div>
            : <div className={'fl ' + (seen ? 'ok' : '')}><span className="ic"><I n={seen ? 'check' : 'clock'} s={18} /></span><span><b>{seen ? t('रफ़ीक ने नई पर्ची देखी', 'Rafiq saw the new sheet') : t('नई पर्ची भेजी · देखने का इंतज़ार', 'New sheet sent · waiting for Rafiq')}</b><small>{t('कफ़ 9½″ पर कटेगा', 'Cuff will be cut at 9½″')}</small></span>
              {!seen && <button className="btn btn-secondary btn-sm" onClick={() => setSeen(true)}>{t('रफ़ीक: देख लिया', 'Rafiq: seen')}</button>}</div>}
        </div>
      </section>

      </>}
      {section !== 'branches' && <section className="card card-pad stack sample-frame">
        <h2 className="t-section hstack"><I n="team" s={20} />{t('स्कूल यूनिफ़ॉर्म: 120 शर्ट', 'School uniform: 120 shirts')}<span className="spacer" /><span className="chip chip-sample">{t('नमूना', 'Sample')}</span></h2>
        <p className="t-meta">{t('हर बच्चे की छाती और लंबाई बोलकर लिखी; Naap ने साइज़ में बाँटा। जो किसी साइज़ में नहीं आते, उनका अलग नाप।', 'Each child’s chest and length spoken in; Naap split them into sizes. Those who fit no size are made to measure.')}</p>
        <div className="tblwrap"><table className="tbl"><thead><tr><th>{t('साइज़ (छाती)', 'Size (chest)')}</th><th className="r">{t('गिनती', 'Count')}</th><th /></tr></thead>
          <tbody>{split.rows.map((r) => <tr key={r.size}><td><b className="num">{r.size}″</b></td><td className="r num">{r.count}</td>
            <td><span className="sizebar" style={{ width: `${Math.round((r.count / max) * 100)}%` }} /></td></tr>)}</tbody>
          <tfoot><tr><td><b>{t('कुल', 'Total')}</b></td><td className="r num"><b>{split.rows.reduce((s, r) => s + r.count, 0)}</b></td><td className="t-meta">{t(`+ ${split.custom.length} अलग नाप`, `+ ${split.custom.length} made to measure`)}</td></tr></tfoot></table></div>
        {split.custom.length > 0 && <><h3 className="t-label hstack"><I n="tape" s={18} />{t('अलग नाप वाले', 'Made to measure')}</h3>
          <div className="rows card">{split.custom.slice(0, 5).map((k) => <div key={k.name} className="row"><span className="body"><span className="nm">{k.name}</span>
            <span className="sub num">{t('छाती', 'Chest')} {fmtNum(k.chest)}″ · {t('लंबाई', 'Length')} {fmtNum(k.length)}″</span></span><span className="chip chip-chalk">{t('अलग पर्ची', 'Own sheet')}</span></div>)}</div></>}
      </section>}
    </div>
  </div>;
}
