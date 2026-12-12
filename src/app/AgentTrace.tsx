// The agent trace under Naap's line: which agents read the last sentence, how long each took, what the checker
// wrote or refused, and whether the on-phone rules had to take over. Tap to see models and reasons.
import type { Lang } from '../lib/format.ts';
import type { TraceStep } from '../agents/types.ts';
import './agentTrace.css';

export interface TraceView {
  steps: TraceStep[];
  written: number;
  refused: string[];
  reply?: TraceStep;
  fallback?: boolean;
  ms: number;
}
const NAMES: Record<string, [string, string]> = {
  orchestrator: ['Orchestrator', 'ऑर्केस्ट्रेटर'], customer: ['Customer', 'ग्राहक'], measurement: ['Measurement', 'नाप'],
  design: ['Design & cloth', 'डिज़ाइन'], billing: ['Billing & dates', 'बिल व तारीख'], book: ['Book', 'बही'], conversation: ['Naap', 'नाप (जवाब)'],
};
const name = (a: string, lang: Lang) => NAMES[a]?.[lang === 'hi' ? 1 : 0] ?? a;
const sec = (ms: number) => (ms / 1000).toFixed(1) + 's';

export function AgentTrace({ trace, lang }: { trace?: TraceView; lang: Lang }) {
  if (!trace) return null;
  const hi = lang === 'hi';
  if (trace.fallback) return <p className="agent-trace fallback" role="status">{hi ? 'AI धीमा था: फ़ोन के अपने नियमों ने लिखा' : 'AI was slow: the on-phone rules wrote this'}</p>;
  const steps = [...trace.steps, ...(trace.reply ? [trace.reply] : [])];
  return <details className="agent-trace">
    <summary>
      {steps.map((s, i) => <span key={i} className={'chip' + (s.failed ? ' failed' : '') + (s.tried?.length ? ' retried' : '')}>{name(s.agent, lang)} <small>{sec(s.ms)}</small></span>)}
      <span className="chip check">{hi ? `जाँच: ${trace.written} लिखा` : `Checker: ${trace.written} written`}{trace.refused.length ? (hi ? `, ${trace.refused.length} रोका` : `, ${trace.refused.length} refused`) : ''}</span>
      <small className="total">{sec(trace.ms)}</small>
    </summary>
    <ul>
      {steps.map((s, i) => <li key={i}><b>{name(s.agent, lang)}</b> {s.failed ? (hi ? 'नहीं चला' : 'failed') : `${s.by?.model ?? ''}${s.by ? ` · ${hi ? 'खाता' : 'account'} ${s.by.account}` : ''}`} · {sec(s.ms)}{s.text ? <> · “{s.text}”</> : null}{s.tried?.length ? <small> ({hi ? 'पहले आज़माया' : 'tried first'}: {s.tried.length})</small> : null}</li>)}
      {trace.refused.map((r, i) => <li key={'r' + i} className="refused">{hi ? 'रोका' : 'Refused'}: {r}</li>)}
    </ul>
  </details>;
}
