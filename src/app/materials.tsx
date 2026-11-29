import type { useMaterialEditor } from './useMaterialEditor.ts';
import { money, materialAmount } from '../lib/billing.ts';
import type { Lang } from '../lib/format.ts';
import { Icon } from './icons.tsx';
import { t } from './i18n.ts';

export function MaterialFields({ editor, lang }: { editor: ReturnType<typeof useMaterialEditor>; lang: Lang }) {
  const { lines, materials, updateLine, addLine, removeLine } = editor;
  return <>
    <h3>{t('materials',lang)}</h3>
    {lines.map((line,i) => <div key={line.key} className="material-entry">
      <label className="form-field"><span>{t('materialName',lang)}</span><input required pattern=".*\S.*" value={line.name} onChange={(e) => updateLine(i,{ name: e.target.value })} /></label>
      <div className="material-values">
        <label className="form-field"><span>{t('qty',lang)}</span><input required type="number" min=".001" step=".001" value={line.quantity} onChange={(e) => updateLine(i,{ quantity:e.target.value })} /></label>
        <label className="form-field"><span>{t('unit',lang)}</span><input required pattern=".*\S.*" placeholder="m / pcs" value={line.unit} onChange={(e) => updateLine(i,{ unit:e.target.value })} /></label>
        <label className="form-field"><span>{t('rate',lang)}</span><input required type="number" min="0" step=".01" value={line.rate} onChange={(e) => updateLine(i,{ rate:e.target.value })} /></label>
      </div>
      <div className="material-footer"><button className="text-button" type="button" onClick={() => removeLine(line.key)}>{t('remove',lang)}</button><b>{money(materialAmount(materials[i]))}</b></div>
    </div>)}
    <button className="secondary wide" type="button" onClick={addLine}>
      <Icon name="plus" size={16} />{t('addMaterial',lang)}</button>
  </>;
}
