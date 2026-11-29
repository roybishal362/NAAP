import { useEffect, useState, type CSSProperties } from 'react';
import type { Settings } from './settings.ts';
import { defaultColour, localText, palette, textileKeys, textiles, type Theme } from './themes.ts';
import { Icon } from './icons.tsx';

const toneStyle = (theme:Theme) => palette(theme) as CSSProperties;

/** The five looks as cloth swatches. Choosing one recolours the whole app at once. */
export function TextileChoice({ theme, lang, choose }: { theme: Theme; lang: 'hi'|'en'; choose: (t: Theme) => void }) {
  const hi = lang === 'hi';
  return <div className="textile-options">{([...textileKeys, 'plain'] as const).map((id) => <button type="button" key={id}
    aria-pressed={theme===id} onClick={()=>choose(id)}>
    <span className="mini-cloth" data-pattern={id} aria-hidden="true" style={toneStyle(id)} />
    <span>{id==='plain' ? (hi ? 'सादा' : 'Plain ledger') : localText(textiles[id].name,lang)}</span>
    {theme===id && <Icon name="check" size={15}/>}</button>)}</div>;
}

export function Appearance({ s, set }: {s:Settings; set:(p:Partial<Settings>)=>void}) {
  const hi=s.lang==='hi';
  return <section className="panel appearance"><div className="panel-title"><h2>{hi ? 'रंग और कपड़े की शैली' : 'Colours & textiles'}</h2></div>
    <div className="appearance-body"><fieldset><legend>{hi ? 'कपड़े की शैली' : 'Textile preset'}</legend>
      <TextileChoice theme={s.theme} lang={s.lang} choose={(theme)=>set({theme,accent:undefined,themeChosen:true})}/>
    </fieldset>
    <div className="dye-control"><label><input type="color" value={s.accent || defaultColour(s.theme)} onChange={(e)=>set({accent:e.target.value,themeChosen:true})}/>
      <span>{hi ? 'अपना रंग चुनें' : 'Custom colour'}<small>{(s.accent || defaultColour(s.theme)).toUpperCase()}</small></span></label>
      {s.accent && <button type="button" className="text-button" onClick={()=>set({accent:undefined})}>{hi ? 'मूल रंग' : 'Reset colour'}</button>}</div>
    <a className="text-button" href={'?themes=1&lang='+s.lang}>{hi ? 'चारों डेमो देखें' : 'Compare the four demos'}<Icon name="arrow" size={16}/></a>
    </div></section>;
}

export function ThemeGallery() {
  const [lang,setLang] = useState<'hi'|'en'>(()=>new URLSearchParams(location.search).get('lang')==='hi'?'hi':'en');
  const hi=lang==='hi';
  useEffect(()=>{
    document.documentElement.lang=lang;
    document.title=hi ? 'नाप · स्टूडियो थीम' : 'Naap · Studio themes';
  },[hi,lang]);
  return <main className="theme-gallery" lang={lang}>
    <header className="gallery-top"><a href="./" className="gallery-wordmark">Naap<span>.</span></a>
      <button type="button" className="secondary" onClick={()=>setLang(hi?'en':'hi')}>{hi ? 'English' : 'हिन्दी'}</button></header>
    <div className="gallery-heading"><h1>{hi ? 'अपने स्टूडियो का रंग चुनें' : 'Find your studio’s colours'}</h1>
      <p>{hi ? 'चारों डेमो में एक ही नमूना दुकान है। ग्राहकों, कैटलॉग और बिलों को खोलकर देखें।' : 'Explore the same sample studio in four textiles. Each demo includes customers, fittings, catalogue designs and bills.'}</p></div>
    <div className="theme-grid">{textileKeys.map((id)=><a className="theme-card" key={id} style={toneStyle(id)} href={'?preview='+id+'&lang='+lang}>
      <div className="swatch-cover" aria-hidden="true"><div className="fabric-face"/><img src={'/demo-'+id+'.webp'} alt=""/></div>
      <div className="theme-caption"><div><h2>{localText(textiles[id].name,lang)}</h2><p>{localText(textiles[id].description,lang)}</p></div><Icon name="arrow" size={21}/></div>
    </a>)}</div>
  </main>;
}
