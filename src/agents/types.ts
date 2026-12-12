// What the agent pipeline (api/ai/_agents.js) returns. Everything here is a PROPOSAL from a language model: the phone
// checks each value (checker.ts) before it reaches the slip.

export type AgentName = 'customer' | 'measurement' | 'design' | 'billing' | 'book';
export type Control = 'yes' | 'no' | 'done' | 'undo' | 'repeat' | 'skip' | 'more' | 'none';
export type Visit = 'new_order' | 'trial' | 'ready' | 'pickup' | 'question' | 'alteration' | 'unknown';

export interface Route {
  small_talk: boolean;
  visit: Visit;
  /** The first garment named (set by the server from `garments`). */
  garment: string | null;
  /** Every garment named in the sentence, in the order said ("blazer aur pant" → coat, pant). */
  garments?: string[];
  control: Control;
  answers_last_question: boolean;
  parts: { agent: AgentName; text: string }[];
  /** Set by the server when code re-routed a sentence the orchestrator gave to no agent ("cloth"). */
  repaired?: string;
}
export interface CustomerOut {
  name: string | null; heard: string | null; relation: string | null; phone_words: string | null; area: string | null;
  status: 'new' | 'old' | 'unknown'; unclear: boolean;
}
export interface MeasureOut {
  items: { field: string; label: string | null; number_words: string; value: number; change: 'set' | 'add' | 'subtract'; garment: string | null }[];
  repeat_last: boolean;
}
export interface DesignOut {
  choices: { key: string; value: string; garment: string | null }[];
  cups_from?: 'customer' | 'shop' | 'unknown' | null;
  notes: string[];
  latkan_count: number | null;
  cloth: { owner: 'customer' | 'shop' | 'unknown'; fabric: string | null; meters_words: string | null; color: string | null } | null;
  same_as_last: boolean;
}
export interface DateOut {
  words: string;
  when: 'today' | 'tomorrow' | 'day_after' | 'weekday' | 'in_days' | 'day_of_month' | 'date' | 'unclear';
  weekday: string | null; next_week: boolean; n: number | null; month: number | null;
  by: 'customer' | 'tailor' | 'unknown';
  status: 'asked' | 'offered' | 'declined' | 'accepted';
  kind: 'delivery' | 'trial';
}
export interface BillingOut {
  price_words: string | null; price: number | null;
  advance_words: string | null; advance: number | null; method: 'cash' | 'upi' | 'card' | 'unknown' | null;
  lace_words: string | null; lace_amount: number | null;
  cups_from: 'customer' | 'shop' | 'unknown' | null;
  rush: boolean | null;
  dates: DateOut[];
}
export interface BookOut {
  action: 'balance' | 'status' | 'list' | 'set_status' | 'pay' | 'remind' | 'customer' | 'money' | 'unknown';
  name: string | null; garment: string | null;
  status: 'cutting' | 'stitching' | 'trial' | 'ready' | 'delivered' | null;
  amount_words: string | null; amount: number | null; method: 'cash' | 'upi' | 'card' | 'unknown' | null;
  which: 'due' | 'tomorrow' | 'week' | 'late' | 'ready' | 'collect' | 'open' | 'trial' | null;
  detail: string | null;
}
export interface TraceStep {
  agent: string;
  ms: number;
  by?: { provider: string; account: number; model: string };
  failed?: boolean;
  tried?: string[];
  text?: string;
}
export interface AgentOut { customer?: CustomerOut | null; measurement?: MeasureOut | null; design?: DesignOut | null; billing?: BillingOut | null; book?: BookOut | null }
export interface AgentRun { route: Route; out: AgentOut; trace: TraceStep[] }
