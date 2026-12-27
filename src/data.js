// [slug, name, icon, group, default listing type]
const CATEGORIES = [
  ['cars','Cars','car','buy','sale'], ['bikes-scooters','Bikes & Scooters','bike','buy','sale'],
  ['property-sale','Properties for Sale','house','property','sale'], ['property-rent','Properties for Rent','key-round','property','rent'],
  ['mobiles-tablets','Mobiles & Tablets','smartphone','buy','sale'], ['electronics','Electronics','tv','buy','sale'],
  ['furniture','Furniture','armchair','buy','sale'], ['home-appliances','Home Appliances','washing-machine','buy','sale'],
  ['fashion','Fashion','shirt','buy','sale'], ['jobs','Jobs','briefcase','jobs','job'],
  ['home-cleaning','Home Cleaning','sparkles','services','service'], ['electricians','Electricians','zap','services','service'],
  ['plumbers','Plumbers','wrench','services','service'], ['mechanics','Mechanics','cog','services','service'],
  ['home-maintenance','Home Maintenance','hand-helping','services','service'],
  ['labourers','Labourers','hard-hat','services','service'], ['packers-movers','Packers & Movers','truck','services','service'],
  ['restaurants','Restaurants','utensils','business','business'], ['salons-beauty','Salons & Beauty','scissors','services','service'],
  ['equipment-rentals','Equipment Rentals','forklift','rentals','rent'], ['vehicle-rentals','Vehicle Rentals','car-front','rentals','rent'],
].map(([slug,name,icon,group,type]) => ({ slug, name, icon, group, type }));

// Landing pages that group several categories: path -> [title, intro, category slugs, listing type]
const HUBS = {
  '/properties': ['Real estate','Homes and commercial space to buy or rent.', ['property-sale','property-rent']],
  '/vehicles': ['Cars and vehicles','Cars, bikes, scooters and vehicles to hire.', ['cars','bikes-scooters','vehicle-rentals']],
  '/electronics': ['Electronics','Phones, tablets and electronics from people nearby.', ['mobiles-tablets','electronics']],
  '/home-living': ['Home and living','Furniture, appliances and things for the home.', ['furniture','home-appliances']],
  '/services': ['Local services','Electricians, plumbers, cleaners, movers, salons and more.', CATEGORIES.filter(c=>c.group==='services').map(c=>c.slug)],
  '/rentals': ['Rentals','Vehicles, equipment, furniture, appliances and homes to rent.', null, 'rent'],
  '/businesses': ['Local businesses','Restaurants and other businesses near you.', null, 'business'],
};

const num = (k,label) => ({ k, label, type:'number' }), pick = (k,label,options) => ({ k, label, options }), text = (k,label) => ({ k, label });
const condition = pick('condition','Condition',['New','Like new','Good','Fair','For parts']);
const vehicle = [num('year','Year'), num('km','Kilometres driven'), pick('fuel','Fuel',['Petrol','Diesel','CNG','Electric','Hybrid']), pick('owners','Owners',['1st','2nd','3rd or more'])];
const property = [pick('bedrooms','Bedrooms',['Studio','1','2','3','4','5+']), num('area','Area (sq ft)'), pick('furnishing','Furnishing',['Furnished','Semi-furnished','Unfurnished'])];
const gadget = [text('brand','Brand'), condition];
const SPECS = { cars:vehicle, 'bikes-scooters':vehicle, 'property-sale':property, 'property-rent':property, 'mobiles-tablets':gadget, electronics:gadget,
  furniture:[text('material','Material'), condition], 'home-appliances':gadget, fashion:[text('size','Size'), condition],
  jobs:[pick('jobtype','Job type',['Full-time','Part-time','Contract','Internship']), text('experience','Experience needed')] };
for (const c of CATEGORIES) if (c.group==='services') SPECS[c.slug] = [text('areas','Areas served'), text('hours','Working hours')];

const CITIES = ['Agra','Ahmedabad','Amritsar','Bengaluru','Bhopal','Bhubaneswar','Chandigarh','Chennai','Coimbatore','Dehradun','Delhi','Faridabad','Ghaziabad','Gurugram','Guwahati','Hyderabad','Indore','Jaipur','Kanpur','Kochi','Kolkata','Lucknow','Ludhiana','Madurai','Mangaluru','Meerut','Mumbai','Mysuru','Nagpur','Nashik','Noida','Patna','Pune','Raipur','Rajkot','Ranchi','Surat','Thane','Thiruvananthapuram','Vadodara','Varanasi','Vijayawada','Visakhapatnam'];
const TYPES = { sale:'For sale', rent:'For rent', service:'Service', job:'Job', business:'Business' };
const UNITS = { '':'', hour:'per hour', day:'per day', month:'per month', visit:'per visit', year:'per year' };
const REASONS = { spam:'Spam or duplicate', fraud:'Looks like a scam', wrong:'Wrong or misleading details', sold:'Already sold or unavailable', offensive:'Offensive or illegal', other:'Something else' };
const CONTACT = { email:'nitgod10@gmail.com', phone:'+91 9306373500', mail:'mailto:nitgod10@gmail.com', tel:'tel:+919306373500', whatsapp:'https://wa.me/919306373500' };
module.exports = { CONTACT, CATEGORIES, HUBS, SPECS, CITIES, TYPES, UNITS, REASONS, cat: s => CATEGORIES.find(c => c.slug === s) };
