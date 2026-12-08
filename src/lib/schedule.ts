import type { Order } from './db.ts';
import { daysFromToday, type Lang } from './format.ts';

export const localDay = (d: Date) => [String(d.getFullYear()), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
export const bookedOn = (o: Pick<Order,'orderedOn'|'createdAt'>) => o.orderedOn || localDay(new Date(o.createdAt));
export function priority(o: Pick<Order,'rush'|'delivery'|'status'>, today: Date) {
  if (o.status === 'delivered') return 'complete';
  const days = daysFromToday(o.delivery,today);
  if (days !== undefined && days < 0) return 'late';
  if (days === 0) return 'today';
  if (o.rush) return 'rush';
  if (days !== undefined && days <= 2) return 'soon';
  return days === undefined ? 'undated' : 'planned';
}
const labels = {complete:['Delivered','दे दिया'],late:['Overdue','तारीख निकल गई'],today:['Due today','आज देना है'],rush:['Urgent','ज़रूरी'],soon:['Due soon','जल्द देना है'],undated:['No due date','तारीख तय नहीं'],planned:['Scheduled','समय पर']} as const;
export const priorityLabel = (p:keyof typeof labels, lang:Lang) => labels[p][lang === 'hi' ? 1 : 0];
export function eventsOn(orders:Order[], day:string) {
  return orders.filter(o => bookedOn(o) === day || o.delivery === day)
    .map(order => ({order,booked:bookedOn(order) === day,due:order.delivery === day}));
}

export function reminderFile(o: Order, lang: Lang) {
  if (!o.delivery || o.status === 'delivered') return;
  const escape = (v:string) => v.replaceAll('\\','\\\\').replace(/[\r\n]+/g,'\\n').replaceAll(',','\\,').replaceAll(';','\\;');
  const next = new Date(o.delivery+'T12:00:00'); next.setDate(next.getDate()+1);
  const summary = escape((lang==='hi' ? 'डिलीवरी · ' : 'Delivery · ')+o.customerName+' · NP-'+String(o.id).padStart(4,'0'));
  const stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Naap//Studio calendar//EN','BEGIN:VEVENT',
    'UID:order-'+o.id+'-'+o.createdAt+'@naap.local','DTSTAMP:'+stamp,
    'DTSTART;VALUE=DATE:'+o.delivery.replaceAll('-',''),'DTEND;VALUE=DATE:'+localDay(next).replaceAll('-',''),
    'SUMMARY:'+summary,'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-P1D','DESCRIPTION:'+summary,
    'END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
