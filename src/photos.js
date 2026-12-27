// Homepage photography. Admins fill these from /admin. No database change: files live in the uploads folder.
const fs = require('node:fs');
const path = require('node:path');
const { db, UPLOADS } = require('./db');

// slot: [label, what to photograph, listing categories to borrow from, icon]
const SLOTS = {
  'hero-main': ['Your city', 'A lively local market street', [], 'store'],
  'hero-side': ['At home', 'A bright Indian home or balcony', ['property-rent','property-sale'], 'house'],
  'hero-small': ['Local craft', 'A shopkeeper or artisan at work', ['restaurants','fashion'], 'sparkles'],
  homes: ['Property', 'An apartment building or living room', ['property-sale','property-rent'], 'key-round'],
  cars: ['Cars and bikes', 'A well kept car or scooter on an Indian street', ['cars','bikes-scooters'], 'car'],
  furniture: ['Home finds', 'Furniture in a real room', ['furniture','home-appliances'], 'armchair'],
  services: ['Local services', 'A service professional at work', ['electricians','plumbers','home-cleaning','mechanics','home-maintenance','salons-beauty'], 'wrench'],
  rentals: ['Rentals', 'Equipment or a vehicle ready to hire', ['equipment-rentals','vehicle-rentals'], 'car-front'],
  electronics: ['Electronics', 'Phones and gadgets on a table', ['mobiles-tablets','electronics'], 'tv'],
  fashion: ['Fashion', 'Clothes on a shop rail', ['fashion'], 'shirt'],
  jobs: ['Jobs', 'People at work', ['jobs'], 'briefcase'],
  business: ['Your business', 'A local shop front with its owner', ['restaurants','salons-beauty'], 'store'],
};
const prefix = slot => `site-${slot}--`;
const current = slot => fs.readdirSync(UPLOADS).find(f => f.startsWith(prefix(slot)));
function remove(slot) { for (const f of fs.readdirSync(UPLOADS)) if (f.startsWith(prefix(slot))) fs.rmSync(path.join(UPLOADS, f), { force:true }); }
function save(slot, name, buf) { remove(slot); fs.writeFileSync(path.join(UPLOADS, prefix(slot) + name), buf); }
// The admin's photo, else a real listing photo from a related category, else null.
function resolve(slot) {
  const own = current(slot);
  if (own) return { file:own, alt:SLOTS[slot][1] };
  const cats = SLOTS[slot][2];
  if (!cats.length) return null;
  const l = db.prepare(`SELECT id,title,images FROM listings WHERE status='active' AND expires>CAST(strftime('%s','now') AS INTEGER)*1000 AND images<>'[]' AND category IN (${cats.map(()=>'?')}) ORDER BY featured DESC, id DESC LIMIT 1`).get(...cats);
  return l ? { file:JSON.parse(l.images)[0], alt:l.title, href:`/listing/${l.id}` } : null;
}
module.exports = { SLOTS, current, save, remove, resolve };
