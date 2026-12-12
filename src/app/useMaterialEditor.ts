import { useRef, useState } from 'react';
import type { Material } from '../lib/billing.ts';

export function useMaterialEditor(initial?: Material[]) {
  const nextId = useRef(initial?.length ?? 0);
  const [lines, setLines] = useState(() => (initial ?? []).map((m,i) =>
    ({ key: i, name: m.name, quantity: String(m.quantity), unit: m.unit, rate: String(m.rate) })));
  const materials: Material[] = lines.map((m) => ({ name: m.name.trim(), quantity: Number(m.quantity), unit: m.unit.trim(), rate: Number(m.rate) }));
  const updateLine = (index: number, patch: Partial<typeof lines[number]>) => setLines((prev) => prev.map((line,i) => i === index ? { ...line, ...patch } : line));
  const addLine = () => setLines([...lines,{ key:nextId.current++,name:'',quantity:'1',unit:'pcs',rate:'' }]);
  const removeLine = (key: number) => setLines(lines.filter((line) => line.key !== key));
  const replaceMaterials = (next: Material[]) => setLines(next.map(m => ({
    key: nextId.current++, name: m.name, quantity: String(m.quantity), unit: m.unit, rate: String(m.rate),
  })));
  const appendMaterials = (added: Material[]) => {
    const entries = added.map(m => ({key:nextId.current++, name:m.name, quantity:String(m.quantity), unit:m.unit, rate:String(m.rate)}));
    setLines(prev=>[...prev,...entries]);
  };
  return { lines, materials, updateLine, addLine, removeLine, replaceMaterials, appendMaterials };
}
