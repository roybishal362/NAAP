/** Compact cuts open the waveform at navigation sizes. The print signature uses one ink. */
export function Logo({ size = 32, word = false, className = '', inverse = false, print = false }: {
  size?: number; word?: boolean; className?: string; inverse?: boolean; print?: boolean;
}) {
  let file = 'mark';
  if (word) {
    file = print ? 'signature-print' : size < 48 ? 'signature-compact' : 'signature';
    if (inverse && !print) file += '-inverse';
  } else if (size < 48) {
    file = inverse ? 'compact-inverse' : 'compact';
  }
  const src = !word && size < 20 ? '/favicon.svg' : '/brand/'+file+'.svg';
  return <img className={'naap-logo '+className} alt="Naap" src={src} width={word ? Math.round(size*276/74) : size}
    height={size} style={{display:'inline-block',objectFit:'contain',flexShrink:0}}/>;
}
