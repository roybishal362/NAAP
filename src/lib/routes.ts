// Real addresses for every screen, so a page can be refreshed, bookmarked, shared and reached with the back button:
//   /                    the website
//   /app                 Today          /app/orders[/12]     /app/customers[/3]   /app/money   /app/ask
//   /app/catalogue       /app/showroom  /app/settings  /app/rates  /app/preview         /app/more    /app/fitting
// The workspace flags (?sample, ?demo) ride along on every address, so the sample shop stays the sample shop.
import type { OrdersFilter, Screen } from '../ui/types.ts';

export const APP = '/app';
const FILTERS: OrdersFilter[] = ['all', 'open', 'collect', 'due', 'ready', 'late', 'week'];
const KEEP = ['sample', 'demo', 'lang', 'view'];

export function toPath(sc: Screen): string {
  switch (sc.name) {
    case 'today': return APP;
    case 'order': return `${APP}/orders/${sc.id}`;
    case 'customer': return `${APP}/customers/${sc.id}`;
    case 'orders': case 'customers': case 'money': case 'ask': case 'catalogue': case 'showroom': case 'settings': case 'rates': case 'preview': case 'more': case 'fitting':
      return `${APP}/${sc.name}`;
  }
}

/** The address for a screen, keeping the workspace flags of the current address. */
export function toUrl(sc: Screen, search = typeof location === 'undefined' ? '' : location.search): string {
  const from = new URLSearchParams(search), q = new URLSearchParams();
  for (const k of KEEP) if (from.has(k)) q.set(k, from.get(k)!);
  if ((sc.name === 'today' || sc.name === 'orders') && sc.filter && sc.filter !== 'all' && !(sc.name === 'orders' && sc.filter === 'open')) q.set('f', sc.filter);
  if (sc.name === 'customers' && sc.query) q.set('q', sc.query);
  if (sc.name === 'ask' && sc.q) q.set('ask', sc.q);
  if (sc.name === 'preview' && sc.section) q.set('section', sc.section);
  const s = q.toString();
  return toPath(sc) + (s ? '?' + s : '');
}

export function fromUrl(pathname: string, search: string): Screen | undefined {
  if (pathname !== APP && !pathname.startsWith(APP + '/')) return undefined;
  const parts = pathname.slice(APP.length).split('/').filter(Boolean);
  const q = new URLSearchParams(search);
  const f = q.get('f') as OrdersFilter | null;
  const filter = f && FILTERS.includes(f) ? f : undefined;
  const id = Number(parts[1]);
  switch (parts[0]) {
    case undefined: return filter ? { name: 'today', filter } : { name: 'today' };
    case 'orders': return Number.isInteger(id) && id > 0 ? { name: 'order', id } : filter ? { name: 'orders', filter } : { name: 'orders' };
    case 'customers': return Number.isInteger(id) && id > 0 ? { name: 'customer', id } : q.get('q') ? { name: 'customers', query: q.get('q')! } : { name: 'customers' };
    case 'money': return { name: 'money' };
    case 'ask': return q.get('ask') ? { name: 'ask', q: q.get('ask')! } : { name: 'ask' };
    case 'catalogue': return { name: 'catalogue' };
    case 'showroom': return { name: 'showroom' };
    case 'settings': return { name: 'settings' };
    case 'rates': return { name: 'rates' };
    case 'preview': {
      const section = q.get('section');
      return section === 'branches' || section === 'uniforms' ? { name: 'preview', section } : { name: 'preview' };
    }
    case 'more': return { name: 'more' };
    case 'fitting': return { name: 'fitting', key: 1 };
    default: return { name: 'today' };
  }
}
