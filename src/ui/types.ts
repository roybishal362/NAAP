/** What the Naap Call front desk already understood about a question it hands to Ask Naap. */
export interface AskHint { intent: string; name?: string }
import type { Order } from '../lib/db.ts';
import type { Draft } from '../lib/draft.ts';

/** The shop details screens need (a subset of Settings). */
export interface Shop { shopName: string; tailorName?: string; shopPhone?: string; shopAddress?: string; upiId?: string; brand?: string }

export type Screen =
  | { name: 'today'; filter?: OrdersFilter } | { name: 'orders'; filter?: OrdersFilter } | { name: 'order'; id: number }
  | { name: 'customers'; query?: string } | { name: 'customer'; id: number } | { name: 'money' } | { name: 'ask'; q?: string; voice?: boolean; hint?: AskHint }
  | { name: 'settings' } | { name: 'rates' } | { name: 'catalogue' } | { name: 'showroom' } | { name: 'preview'; section?: 'branches' | 'uniforms' } | { name: 'more' }
  | { name: 'fitting'; initial?: Draft; demo?: string[]; key: number; autoStart?: boolean };

export type OrdersFilter = 'all' | 'open' | 'collect' | 'due' | 'ready' | 'late' | 'week';
export type OpenOrder = (o: Order | number) => void;
