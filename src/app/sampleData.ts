// The sample shop (?sample and ?demo). It lives in its own database (see workspace.ts) and is seeded once. Sample edits survive reloading an order.
//
// The data follows review/round2/slop.md §4: names in both scripts, landmark addresses the way shops note them,
// masked phone numbers (never fake-looking sequences), tier-2 stitching rates on the customer's own cloth with
// extras billed separately, bookings spread unevenly over three weeks, and deliveries bunched in wedding season.
import { db, upsertCustomer, type Order } from '../lib/db.ts';
import type { Material } from '../lib/billing.ts';
import type { Design } from '../lib/catalogue.ts';
import type { Lang } from '../lib/format.ts';
import type { Change, FitMark, Payment, Status } from '../lib/history.ts';
import { newUid, STAGES } from '../lib/history.ts';
import type { Item } from '../lib/parse.ts';
import { sampleShop } from '../lib/workspace.ts';

import { SAMPLE_SHOP } from './settings.ts';

type Two = [hi: string, en: string];
const astar = (m: number): Material => ({ name: 'अस्तर · Astar (lining)', quantity: m, unit: 'm', rate: 70 });
const extra = (name: string, rate: number): Material => ({ name, quantity: 1, unit: 'pc', rate });

interface Row {
  name: Two; knownAs?: Two; address?: Two; phone?: string;
  items: Item[]; price: number; materials?: Material[]; advance?: number;
  status: Status; booked: number; due?: number; rush?: boolean;
  payments?: { daysAgo: number; amount: number; method: Payment['method'] }[];
}

const blouse = (m: Item['measurements'], design?: Two, req?: Item['requirements']): Item => ({ garment: 'blouse', measurements: m, ...(design && { design: design[0] + ' · ' + design[1] }), ...(req && { requirements: req }) });
const PRIYA_BLOUSE = { chest: 34.5, waist: 28.5, shoulder: 14.25, length: 15, sleeve_length: 8, sleeve_round: 11.5, armhole: 16, neck_front: 7, neck_back: 9 };

const ROWS: Row[] = [
  { name: ['प्रिया शर्मा', 'Priya Sharma'], address: ['रोड नं. 4, राजेंद्र नगर', 'Road no. 4, Rajendra Nagar'], phone: '98••• ••203',
    items: [blouse(PRIYA_BLOUSE, ['अस्तर वाला ब्लाउज़', 'Blouse with astar'], { sleeve: 'short', lining: 'yes' })], price: 450, materials: [astar(1)], advance: 200, status: 'stitching', booked: 6, due: 0 },
  { name: ['निशा कुमारी', 'Nisha Kumari'], knownAs: ['पिंकी', 'Pinki'], address: ['गली नं. 3, महावीर कॉलोनी', 'Lane 3, Mahavir Colony'], phone: '70••• ••082',
    items: [blouse({ chest: 36, waist: 31, shoulder: 14.5, length: 14.5, sleeve_length: 10, armhole: 16.5, neck_front: 8, neck_back: 9.5 }, ['पैडेड ब्लाउज़', 'Padded blouse'], { cups: 'yes' }),
      blouse({ chest: 36, waist: 31, shoulder: 14.5, length: 14.5, sleeve_length: 6, armhole: 16.5, neck_front: 7, neck_back: 8 }, ['अस्तर वाला ब्लाउज़', 'Blouse with astar'], { lining: 'yes' })],
    price: 1200, materials: [extra('पैड कप · Pad cups', 80), astar(1)], advance: 500, status: 'cutting', booked: 5, due: 2 },
  { name: ['शबाना परवीन', 'Shabana Parveen'], address: ['मस्जिद वाली गली', 'Masjid lane'], phone: '93••• ••656',
    items: [{ garment: 'lehenga', measurements: { waist: 29, hip: 38, length: 41 } }, blouse({ chest: 35, waist: 30, shoulder: 14, length: 14.5, sleeve_length: 11, neck_front: 7.5, neck_back: 10 })],
    price: 2800, materials: [extra('कैन-कैन · Can-can', 250), extra('लटकन जोड़ी · Latkan pair', 120)], advance: 1000, status: 'stitching', booked: 12, due: 5, rush: true },
  { name: ['रिंकी गुप्ता', 'Rinki Gupta'], knownAs: ['गुप्ता जी की बहू', "Gupta ji's daughter-in-law"], address: ['स्टेशन रोड', 'Station Road'], phone: '99••• ••318',
    items: [blouse({ chest: 34, waist: 29, shoulder: 14, length: 14, sleeve_length: 7, neck_front: 7, neck_back: 11 }, ['डिज़ाइनर बैक, डोरी-लटकन', 'Designer back, dori and latkan'], { lace: 'no' })],
    price: 1100, materials: [extra('लटकन जोड़ी · Latkan pair', 120)], advance: 500, status: 'ready', booked: 15, due: -1, payments: [{ daysAgo: 4, amount: 300, method: 'upi' }] },
  { name: ['संगीता झा', 'Sangeeta Jha'], address: ['सरकारी स्कूल के पीछे', 'Behind the government school'],
    items: [blouse({ chest: 38, waist: 34, shoulder: 15, length: 15, sleeve_length: 11 }), { garment: 'petticoat', measurements: { waist: 34, length: 39 } }],
    price: 700, status: 'new', booked: 1, due: 6 },
  { name: ['मौसुमी दास', 'Mousumi Das'], address: ['काली बाड़ी लेन', 'Kali Bari Lane'], phone: '83••• ••540',
    items: [blouse({ chest: 33, waist: 28, shoulder: 13.5, length: 14, sleeve_length: 6, neck_front: 6.5, neck_back: 8 }, ['बोट नेक', 'Boat neck'])], price: 450, advance: 200, status: 'ready', booked: 9, due: 0 },
  { name: ['कविता यादव', 'Kavita Yadav'], address: ['फ़्लैट 203, सरस्वती अपार्टमेंट', 'Flat 203, Saraswati Apartment'], phone: '79••• ••114',
    items: [1, 2, 3].map(() => ({ garment: 'kurti', measurements: { chest: 37, waist: 33, hip: 40, shoulder: 14.5, length: 40, sleeve_length: 16 } })), price: 1200, advance: 500, status: 'cutting', booked: 5, due: 3 },
  { name: ['बबीता देवी', 'Babita Devi'], knownAs: ['गुड्डी की मम्मी', "Guddi's mother"], address: ['पानी टंकी के पास', 'Near the water tank'], phone: '62••• ••907',
    items: [blouse({ chest: 40, waist: 36, shoulder: 15, length: 15.5, sleeve_length: 12 }), blouse({ chest: 40, waist: 36, shoulder: 15, length: 15.5, sleeve_length: 12 })], price: 900, advance: 300, status: 'stitching', booked: 16, due: -2 },
  { name: ['ख़ुशबू कुमारी', 'Khushboo Kumari'], address: ['वार्ड 12', 'Ward 12'],
    items: [{ garment: 'lehenga', measurements: { waist: 27, hip: 36, length: 40 } }], price: 1800, materials: [extra('कैन-कैन · Can-can', 250)], advance: 800, status: 'new', booked: 0, due: 9 },
  { name: ['अंजलि श्रीवास्तव', 'Anjali Srivastava'],
    items: [{ garment: 'suit', measurements: { waist: 30 }, design: 'कमर ठीक करना (ऑल्टरेशन) · Waist alteration' }], price: 150, advance: 150, status: 'delivered', booked: 8, due: -3 },
  { name: ['पूजा सिंह', 'Pooja Singh'], phone: '88••• ••275',
    items: [{ garment: 'kurti', measurements: { chest: 36, waist: 32, hip: 39, shoulder: 14, length: 42, sleeve_length: 17 } }, { garment: 'salwar', measurements: { waist: 32, hip: 39, length: 38, bottom: 14 } }],
    price: 650, materials: [astar(2)], advance: 200, status: 'stitching', booked: 5, due: 1 },
  // Men's wear: the same shop stitches for the men of the same families.
  { name: ['मोहन लाल', 'Mohan Lal'], address: ['पुराना बाज़ार', 'Old Bazaar'], phone: '94••• ••630',
    items: [{ garment: 'kurta', measurements: { chest: 40, waist: 38, hip: 41, shoulder: 17.5, length: 40, sleeve_length: 24, neck: 15.5 } },
      { garment: 'pant', measurements: { waist: 36, hip: 41, length: 40, bottom: 16 }, design: 'पायजामा · Pyjama' }],
    price: 850, advance: 400, status: 'ready', booked: 7, due: 0 },
  { name: ['रमेश वर्मा', 'Ramesh Verma'], phone: '90••• ••451',
    items: [1, 2].map(() => ({ garment: 'shirt', measurements: { chest: 39, waist: 35, shoulder: 17, length: 29, sleeve_length: 24.5, collar: 15.5 } })),
    price: 900, advance: 200, status: 'stitching', booked: 3, due: 3 },
];

const designs = (lang: Lang): Omit<Design, 'id'>[] => {
  const pick = (t: Two) => lang === 'hi' ? t[0] : t[1];
  return [
    { title: pick(['प्रिंसेस-कट ब्लाउज़, पीछे डोरी', 'Princess-cut blouse, tie-back']), garment: 'blouse', kind: 'offering', price: 750,
      description: pick(['प्रिंसेस-कट, पैड कप, पीछे डोरी-लटकन।', 'Princess cut with pad cups and a dori-latkan back.']), materials: [extra('पैड कप · Pad cups', 80)], updatedAt: 3 },
    { title: pick(['बोट नेक कुर्ती', 'Boat-neck kurti']), garment: 'kurti', kind: 'offering', price: 400,
      description: pick(['बोट गला, थ्री-फ़ोर्थ बाजू, साइड में कट।', 'Boat neck, three-quarter sleeves, side slits.']), materials: [], updatedAt: 2 },
    { title: pick(['कुर्ता-पायजामा', 'Kurta-pyjama']), garment: 'kurta', kind: 'offering', price: 850,
      description: pick(['सीधा कुर्ता, बटन पट्टी, साथ में पायजामा।', 'Straight kurta with a button placket, with pyjama.']), materials: [], updatedAt: 1 },
  ];
};

const DAY = 864e5;

/** Initializes an empty sample shop. Refuses to run anywhere except the sample database. */
export async function seedSampleShop(lang: Lang = 'hi') {
  if (!sampleShop) throw new Error('The sample shop has its own database; refusing to write to a real book');
  const now = Date.now();
  const iso = (days: number) => { const d = new Date(now + days * DAY); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
  const pick = (t?: Two) => t && (lang === 'hi' ? t[0] : t[1]);
  // Shops open about 10 to 8: every sample event lands in those hours (never at 2 a.m.), never in the future, in order.
  const inShop = (at: number) => { const d = new Date(at); const h = d.getHours(); if (h < 10 || h >= 20) d.setHours(10 + (Math.floor(at / 3.6e6) % 9)); return Math.min(d.getTime(), now - 6e5); };
  const ordered = (ats: number[]) => ats.map(inShop).reduce<number[]>((l, a) => [...l, l.length ? Math.max(a, l[l.length - 1] + 6e4) : a], []);
  await db.transaction('rw', db.customers, db.orders, db.designs, async () => {
    // The transaction serializes concurrent first opens. Existing sample orders and their printed IDs survive refresh.
    if (await db.customers.count() || await db.orders.count() || await db.designs.count()) return;
    await db.designs.bulkAdd(designs(lang).map((d) => ({ ...d, updatedAt: now - d.updatedAt })));
    for (const r of ROWS) {
      const c = await upsertCustomer(pick(r.name)!, r.phone, undefined, { address: pick(r.address), homeName: pick(r.knownAs) });
      const at = now - r.booked * DAY - 3.6e6 * (1 + (r.booked % 5));
      const reached = STAGES.indexOf(r.status);
      const ats = ordered(STAGES.slice(0, reached + 1).map((_, i) => (i === 0 ? at : Math.min(now - 3.6e6, at + i * Math.max(1, r.booked / (reached + 1)) * DAY))));
      const statusHistory = STAGES.slice(0, reached + 1).map((status, i) => ({ status, at: ats[i] }));
      const order: Order = { customerId: c.id!, customerName: c.name, phone: c.phone, address: c.address, homeName: c.homeName, studio: { ...SAMPLE_SHOP[lang], shopPhone: SAMPLE_SHOP.shopPhone },
        items: r.items, price: r.price, materials: r.materials, advance: r.advance, delivery: r.due === undefined ? undefined : iso(r.due), rush: r.rush,
        status: r.status, createdAt: ats[0], updatedAt: statusHistory[statusHistory.length - 1].at, uid: newUid(), statusHistory,
        payments: r.payments?.map((p) => ({ at: inShop(now - p.daysAgo * DAY), amount: p.amount, method: p.method })) };
      await db.orders.add(order);
    }
    // Priya's previous blouse: first fitting, a trial alteration (waist loose), then marked as fitting well.
    // The ?demo Naap Check and the repeat fitting start from this history.
    const priya = (await db.customers.toArray()).find(c => /priya|प्रिया/i.test(c.name))!;
    const [booked, cut, stitch, trial, done] = ordered([now - 34 * DAY, now - 31 * DAY, now - 29 * DAY, now - 24 * DAY, now - 22 * DAY]);
    const recorded = inShop(now - DAY);
    await db.orders.add({
      customerId: priya.id!, customerName: priya.name, phone: priya.phone, address: priya.address,
      studio: { ...SAMPLE_SHOP[lang], shopPhone: SAMPLE_SHOP.shopPhone },
      uid: 'sample-priya-kurti', status: 'new', createdAt: recorded, updatedAt: recorded, delivery: iso(2), price: 500,
      statusHistory: [{ status: 'new', at: recorded }],
      items: [{ garment: 'kurti', measurements: { shoulder: 14, chest: 36, length: 42, sleeve_length: 12 },
        requirements: { sleeve: 'elbow' }, decisions: [
          { id: 'sample-sleeve-price', kind: 'discussion', at: recorded, text: pick(['पूरी बाजू का दाम पूछा', 'Asked about the price of full sleeves'])! },
          { id: 'sample-pocket-depth', kind: 'question', at: recorded, text: pick(['बाईं जेब कितनी गहरी रखें?', 'How deep should the left pocket be?'])! }
        ] }]
    });
    const changes: Change[] = [{ at: trial, item: 0, field: 'waist', from: 29, to: 28.5, source: 'tap', reason: lang === 'hi' ? 'ट्रायल में कमर ढीली' : 'Waist loose at the trial' }];
    const fitted: FitMark[] = [{ item: 0, at: done }];
    await db.orders.add({ customerId: priya.id!, customerName: priya.name, phone: priya.phone, address: priya.address, studio: { ...SAMPLE_SHOP[lang], shopPhone: SAMPLE_SHOP.shopPhone },
      items: [blouse(PRIYA_BLOUSE, ['अस्तर वाला ब्लाउज़', 'Blouse with astar'], { sleeve: 'short', lining: 'yes' })], price: 450, materials: [astar(1)], advance: 450,
      status: 'delivered', delivery: iso(-22), createdAt: booked, updatedAt: done, uid: newUid(), changes, fitted,
      statusHistory: [{ at: booked, status: 'new' }, { at: cut, status: 'cutting' }, { at: stitch, status: 'stitching' }, { at: trial, status: 'ready' }, { at: done, status: 'delivered' }] });
  });
}

/**
 * Switching language inside the sample shop re-labels it (names, addresses, catalogue) without touching anything the
 * visitor did there: payments, statuses and measurements stay as they are.
 */
export async function relocalizeSample(lang: Lang) {
  if (!sampleShop) return;
  const pick = (t?: Two) => t && (lang === 'hi' ? t[0] : t[1]);
  const shop = { ...SAMPLE_SHOP[lang], shopPhone: SAMPLE_SHOP.shopPhone };
  await db.transaction('rw', db.customers, db.orders, db.designs, async () => {
    const customers = await db.customers.toArray();
    for (const r of ROWS) {
      const c = customers.find((x) => x.name === r.name[0] || x.name === r.name[1]);
      if (!c) continue;
      const patch = { name: pick(r.name)!, address: pick(r.address), homeName: pick(r.knownAs) };
      await db.customers.update(c.id!, patch);
      await db.orders.where('customerId').equals(c.id!).modify((o: Order) => { o.customerName = patch.name; o.address = patch.address; o.homeName = patch.homeName; o.studio = shop; });
    }
    const rows = await db.designs.orderBy('id').toArray();
    const original = designs(lang === 'en' ? 'hi' : 'en');
    for (const [i, translated] of designs(lang).entries()) {
      const row = rows.find(d => d.title === original[i].title && d.description === original[i].description);
      if (row?.id) await db.designs.update(row.id, { title: translated.title, description: translated.description });
    }
  });
}
