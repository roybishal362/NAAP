export interface WhenSpec {
  when: 'today' | 'tomorrow' | 'day_after' | 'weekday' | 'in_days' | 'day_of_month' | 'date' | 'unclear';
  weekday?: string | null; next_week?: boolean; n?: number | null; month?: number | null;
}
export declare function resolveWhen(today: string, d: WhenSpec | null | undefined): string | null;
export declare const daysFrom: (today: string, date: string) => number;
