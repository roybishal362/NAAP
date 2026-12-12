/** Garment sketches use the same sheet coordinates in the editor, backup and cutter copy. */
export const sketchWidth = 600;
export const sketchHeight = 320;
export const maxStrokes = 128;
export const maxStrokePoints = 2048;

export function isGarmentSketch(value: unknown): value is number[][][] {
  return Array.isArray(value) && value.length <= maxStrokes && value.every(stroke =>
    Array.isArray(stroke) && stroke.length > 0 && stroke.length <= maxStrokePoints && stroke.every(point =>
      Array.isArray(point) && point.length === 2 && point.every(Number.isInteger) &&
      point[0] >= 0 && point[0] <= sketchWidth && point[1] >= 0 && point[1] <= sketchHeight));
}

/** A single tap leaves a round dot. */
export function strokePath(points: number[][]) {
  if (!points.length) return '';
  const [first, ...rest] = points;
  return 'M' + first.join(' ') + (rest.length ? 'L' + rest.map(point => point.join(' ')).join(' ') : 'l0.01 0');
}

interface InkStroke { addPoint(point: { x: number; y: number }): void }
interface InkRecognizer {
  startDrawing(hints: { recognitionType: string; inputType: string }): {
    addStroke(stroke: InkStroke): void;
    getPrediction(): Promise<{ text: string }[]>;
  };
  finish(): Promise<void>;
}
type InkNavigator = Navigator & {
  createHandwritingRecognizer?: (options: { languages: string[] }) => Promise<InkRecognizer>;
};
type InkWindow = Window & { HandwritingStroke?: new () => InkStroke };

export function canTranscribeInk() {
  return typeof (navigator as InkNavigator).createHandwritingRecognizer === 'function' &&
    typeof (window as InkWindow).HandwritingStroke === 'function';
}

export async function transcribeInk(sketch: number[][][], lang: string) {
  const create = (navigator as InkNavigator).createHandwritingRecognizer;
  const Stroke = (window as InkWindow).HandwritingStroke;
  if (!create || !Stroke || !sketch.length) return '';
  const recognizer = await create.call(navigator, { languages: [lang] });
  try {
    const drawing = recognizer.startDrawing({ recognitionType: 'text', inputType: 'pen' });
    for (const points of sketch) {
      const stroke = new Stroke();
      points.forEach(([x, y]) => stroke.addPoint({ x, y }));
      drawing.addStroke(stroke);
    }
    return (await drawing.getPrediction())[0]?.text.trim() ?? '';
  } finally {
    await recognizer.finish();
  }
}
