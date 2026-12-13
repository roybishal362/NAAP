/**
 * Up to ten Groq accounts. Each must be a separate Groq organization: rate limits are per organization, not per key.
 * Checked 13 Dec 2026 (scratch probe on an unused model): ten keys, ten separate daily request counters.
 */
export const GROQ_KEY_NAMES = ['GROQ_API_KEY', ...Array.from({ length: 9 }, (_, i) => `GROQ_API_KEY_${i + 2}`)];
