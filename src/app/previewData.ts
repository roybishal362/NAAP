import { db, type Order, type Status } from '../lib/db.ts';
import { nameKey } from '../lib/translit.ts';
import type { Studio } from '../lib/billing.ts';
import type { Item } from '../lib/parse.ts';
import type { Design } from '../lib/catalogue.ts';
import { previewId } from './themes.ts';

const designs: Omit<Design,'updatedAt'>[] = [
  { title:'Gulab brocade blouse', garment:'blouse', kind:'portfolio', photo:'/demo-banarasi.webp',
    description:'A scoop neck and short sleeves, finished with a narrow gold edge.', price:950,
    materials:[{name:'Brocade silk',quantity:1,unit:'m',rate:420},{name:'Cotton lining',quantity:0.75,unit:'m',rate:80}] },
  { title:'Neel block-print kurti', garment:'kurti', kind:'offering', photo:'/demo-indigo.webp',
    description:'A straight-cut printed cotton kurti with three-quarter sleeves and side slits.', price:550,
    materials:[{name:'Printed cotton',quantity:2.5,unit:'m',rate:180},{name:'Interfacing',quantity:0.25,unit:'m',rate:60}] },
  { title:'Bandhani lehenga', garment:'lehenga', kind:'portfolio', photo:'/demo-bandhani.webp',
    description:'A gathered dotted skirt with a saffron hem and adjustable waistband.', price:1250,
    materials:[{name:'Bandhani cotton',quantity:4,unit:'m',rate:240},{name:'Hem border',quantity:3,unit:'m',rate:50}] },
  { title:'Kantha jacket blouse', garment:'blouse', kind:'offering', photo:'/demo-kantha.webp',
    description:'An ochre embroidered jacket blouse with a soft ivory lining.', price:1100,
    materials:[{name:'Embroidered cotton',quantity:1.25,unit:'m',rate:360},{name:'Ivory lining',quantity:1,unit:'m',rate:90}] },
];

const fittings: {name:string; nickname:string; address:string; preference:string; design:number; status:Status; due:number; advance:number; item:Pick<Item,'measurements'|'requirements'>}[] = [
  {name:'Priya Sharma',nickname:'Pihu',address:'Gulab House, Lane 2',preference:'Soft lining and a little room at the side seams.',design:0,status:'stitching',due:0,advance:500,item:{measurements:{chest:34.5,waist:28,shoulder:14.25,length:15,sleeve_length:7,neck_front:7.5,neck_back:9},requirements:{sleeve:'short',neckline:'deep',cups:'yes',lining:'yes',lace:'no',instructions:'Leave an extra inch at the side seam.'}}},
  {name:'Sunita Devi',nickname:'Suni',address:'Amaltas House, Lane 4',preference:'Breathable cotton and a pocket on the right.',design:1,status:'ready',due:0,advance:400,item:{measurements:{chest:38,waist:34,length:42,shoulder:14.5,sleeve_length:16},requirements:{sleeve:'threeQuarter',neckline:'regular',cuffs:'no',instructions:'Add one pocket on the right.'}}},
  {name:'Rekha Agarwal',nickname:'Rekhu',address:'12, Neem Road',preference:'Adjustable waistband.',design:2,status:'cutting',due:1,advance:1000,item:{measurements:{waist:30,hip:39,length:40},requirements:{instructions:'Use a drawstring waist with a concealed side zip.'}}},
  {name:'Fatima Sheikh',nickname:'Fati',address:'Champa House, Lane 6',preference:'Cotton-lined sleeves.',design:3,status:'new',due:3,advance:500,item:{measurements:{chest:36,waist:30,shoulder:14,length:16},requirements:{sleeve:'full',cuffs:'yes',cups:'no'}}},
  {name:'Meena Verma',nickname:'Meenu',address:'Peepal House, Old Market',preference:'Elbow-length sleeves.',design:0,status:'ready',due:-1,advance:700,item:{measurements:{chest:35,waist:30,length:15.5,sleeve_length:11},requirements:{sleeve:'elbow',cups:'no'}}},
];

export async function populatePreview(studio: Studio) {
  if (!previewId) throw new Error('A preview studio is required');
  const now = new Date();
  const delivery = (offset:number) => {
    const d = new Date(now);
    d.setDate(d.getDate()+offset);
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  };
  const seller: Studio = {shopName:studio.shopName, tailorName:studio.tailorName, shopPhone:studio.shopPhone, shopAddress:studio.shopAddress};
  await db.transaction('rw',db.customers,db.orders,db.designs,async () => {
    if (await db.customers.count()) return;
    await db.designs.bulkAdd(designs.map((d,i) => ({...d,updatedAt:now.getTime()-i})));
    for (const [i,f] of fittings.entries()) {
      const at = now.getTime()-(3+i)*86400000;
      const phone = '00000 0120'+i;
      const customerId = await db.customers.add({name:f.name,key:nameKey(f.name),homeName:f.nickname,address:f.address,phone,preferences:f.preference,createdAt:at-30*86400000});
      const design = designs[f.design];
      const order: Order = {customerId, customerName:f.name, homeName:f.nickname,address:f.address,phone,studio:seller,
        items:[{garment:design.garment,catalogueTitle:design.title,design:design.description,...f.item}],
        materials:design.materials,price:design.price,advance:f.advance,status:f.status,rush:i===2,delivery:delivery(f.due),createdAt:at,updatedAt:at};
      await db.orders.add(order);
      if (i===0) await db.orders.add({...order,id:undefined,items:[{...order.items[0],measurements:{...f.item.measurements,chest:34}}],
        delivery:delivery(-28), status:'delivered',advance:1430,createdAt:at-30*86400000,updatedAt:at-28*86400000});
    }
  });
}
