// Date words → a real calendar date, in code (the language model only says WHAT was said: "Friday", "15 tarikh",
// "ek hafte mein"; it never counts days, because models get day arithmetic wrong; seen in eval: "Friday" said on
// Sunday 13 Dec 2026 came back as the 20th instead of the 18th). Shared by the server and the phone.

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** 'YYYY-MM-DD' → a UTC Date at noon (noon keeps it on the same day in every timezone). */
const at = iso => new Date(iso + 'T12:00:00Z');
const iso = d => d.toISOString().slice(0, 10);
const plus = (d, days) => new Date(d.getTime() + days * 86400000);
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1..12

/**
 * Resolve one date the Billing agent heard. Returns 'YYYY-MM-DD', or null when it cannot be pinned down (Naap then
 * asks for the date instead of guessing).
 * when: today | tomorrow | day_after | weekday | in_days | day_of_month | date | unclear
 */
export function resolveWhen(today, d) {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(today ?? '')) return null;
  const t = at(today);
  const n = Number(d.n);
  switch (d.when) {
    case 'today': return iso(t);
    case 'tomorrow': return iso(plus(t, 1));
    case 'day_after': return iso(plus(t, 2));
    case 'in_days': return Number.isInteger(n) && n >= 0 && n <= 120 ? iso(plus(t, n)) : null;
    case 'weekday': {
      const w = WEEKDAYS.indexOf(String(d.weekday ?? '').toLowerCase());
      if (w < 0) return null;
      const now = t.getUTCDay();
      if (d.next_week) {
        // the weekday in the next calendar week (weeks start on Monday, as on Indian calendars)
        const toMonday = ((8 - now) % 7) || 7;
        const monday = plus(t, toMonday);
        return iso(plus(monday, (w + 6) % 7));
      }
      return iso(plus(t, ((w - now + 7) % 7) || 7)); // the coming one, never today
    }
    case 'day_of_month': {
      if (!Number.isInteger(n) || n < 1 || n > 31) return null;
      let y = t.getUTCFullYear(), m = t.getUTCMonth() + 1;
      if (n < t.getUTCDate()) { m += 1; if (m > 12) { m = 1; y += 1; } }
      if (n > daysIn(y, m)) return null;
      return `${y}-${String(m).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
    }
    case 'date': {
      const m = Number(d.month);
      if (!Number.isInteger(n) || !Number.isInteger(m) || m < 1 || m > 12 || n < 1) return null;
      let y = t.getUTCFullYear();
      if (n > daysIn(y, m)) return null;
      if (`${y}-${String(m).padStart(2, '0')}-${String(n).padStart(2, '0')}` < today) y += 1;
      if (n > daysIn(y, m)) return null;
      return `${y}-${String(m).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
    }
    default: return null;
  }
}

/** Days from today to iso (negative = past). */
export const daysFrom = (today, date) => Math.round((at(date) - at(today)) / 86400000);
