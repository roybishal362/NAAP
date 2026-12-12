import { cataloguePhotos } from '../lib/cataloguePhotos.ts';
import { garmentLabel, type Lang } from '../lib/format.ts';

export function CataloguePhoto({ garment,lang }: { garment:string; lang:Lang }) {
  const photo = cataloguePhotos[garment];
  if (!photo) return null;
  const hi = lang === 'hi';
  return <figure className="catalogue-photo">
    <img loading="lazy" decoding="async" src={'/catalogue/' + garment + '.webp'} alt={garmentLabel(garment,lang) + (hi ? ' · सिलाई संदर्भ' : ' · garment reference')} />
    <figcaption>
      <span>{hi ? 'कपड़े का संदर्भ' : 'Garment reference'}</span>
      <details><summary>{hi ? 'फ़ोटो का स्रोत' : 'Photo credit'}</summary>
        <a href={photo.source} target="_blank" rel="noreferrer">{photo.title}</a> · {photo.credit} · <a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>
        {photo.cropped && (hi ? ' · क्रॉप की गई' : ' · cropped')}
      </details>
    </figcaption>
  </figure>;
}
