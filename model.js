export const SCHEMA = 1;
export const STORAGE_KEY = 'atlanta-trip-2026-restored-v1';
export const STATUSES = ['Paid', 'Verify', 'To pay'];
export const cents = n => Math.round(Number(n) * 100);
export const dollars = n => n / 100;
export const money = n => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);

export function defaults(data) {
  return {schema:SCHEMA, section:0,day:0,foodArea:0,transport:'Balanced',
    statuses:data.expense.map((_,i)=>i<3?'Paid':i<7?'Verify':'To pay'),
    actuals:data.expense.map(()=>null),extras:[],reserve:false,checks:[],picks:[],
    location:'',notes:'',updatedAt:null};
}

export function validateState(value,data) {
  if(!value||value.schema!==SCHEMA)throw Error('This is not an Atlanta trip progress file.');
  const out=defaults(data);
  const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
  if(!integer(value.section,0,7)||!integer(value.day,0,4)||!integer(value.foodArea,0,5))throw Error('Invalid navigation state.');
  if(!data.transOptions.some(t=>t[0]===value.transport))throw Error('Invalid transport scenario.');
  if(!Array.isArray(value.statuses)||value.statuses.length!==data.expense.length||value.statuses.some(s=>!STATUSES.includes(s)))throw Error('Invalid payment statuses.');
  if(!Array.isArray(value.actuals)||value.actuals.length!==data.expense.length||value.actuals.some(a=>a!==null&&(typeof a!=='number'||!Number.isFinite(a)||a<0||a>100000)))throw Error('Invalid actual expense amounts.');
  for(const [key,max] of [['checks',data.todo.length-1],['extras',data.options.length-1]]){
    if(!Array.isArray(value[key])||value[key].some(i=>!integer(i,0,max))||new Set(value[key]).size!==value[key].length)throw Error('Invalid '+key+'.');
  }
  const ids=new Set(data.restaurants.map(r=>r.id));
  if(!Array.isArray(value.picks)||value.picks.some(id=>!ids.has(id))||new Set(value.picks).size!==value.picks.length)throw Error('Invalid restaurant picks.');
  if(typeof value.reserve!=='boolean'||typeof value.notes!=='string'||value.notes.length>20000||typeof value.location!=='string'||value.location.length>500)throw Error('Invalid trip notes.');
  for(const key of Object.keys(out))if(key in value)out[key]=value[key];
  return out;
}

export function calculate(data,state) {
  const rows=data.expense.map(([name,category,planned],i)=>({id:i,name,category,planned,amount:state.actuals[i]??planned,status:state.statuses[i]}));
  const sum=rows=>dollars(rows.reduce((s,r)=>s+cents(r.amount),0));
  const baseline=sum(rows);
  const transport=data.transOptions.find(t=>t[0]===state.transport)[1];
  const adjustment=dollars(cents(transport)-cents(data.balancedTransportBaseline??365.90));
  const optional=dollars(state.extras.reduce((s,i)=>s+cents(data.options[i][1]),0));
  const contingency=state.reserve?200:0;
  const total=dollars(cents(baseline)+cents(adjustment)+cents(optional)+cents(contingency));
  const byStatus=Object.fromEntries(STATUSES.map(s=>[s,sum(rows.filter(r=>r.status===s))]));
  const categories=['Hotel','Attractions','Transportation','Food'].map(name=>({name,total:sum(rows.filter(r=>r.category===name)),...Object.fromEntries(STATUSES.map(s=>[s,sum(rows.filter(r=>r.category===name&&r.status===s))]))}));
  return {rows,baseline,transport,adjustment,optional,contingency,total,byStatus,categories,
    notRecordedPaid:dollars(cents(total)-cents(byStatus.Paid)),unallocated:dollars(cents(adjustment)+cents(optional)+cents(contingency))};
}

export function report(data,state) {
  const c=calculate(data,state);
  const selected=data.days[state.day];
  return ['ATLANTA CHRISTMAS FAMILY TRIP · DECEMBER 25–29, 2026',
    'Viewed day: '+selected.date+' · '+selected.title,
    'Location: '+(state.location||'Not provided; do not infer my current location'),
    'Trip notes: '+(state.notes||'None recorded'),
    '', 'BUDGET', 'Scenario: '+state.transport,'Selected cash budget: '+money(c.total),
    'Recorded paid: '+money(c.byStatus.Paid),'Payment unverified: '+money(c.byStatus.Verify),
    'Ledger to pay: '+money(c.byStatus['To pay']),
    'Scenario / optional / reserve adjustments without payment statuses: '+money(c.unallocated),
    'Not recorded paid (selected budget minus recorded paid): '+money(c.notRecordedPaid),
    '',...c.rows.map(r=>r.category+' | '+r.name+' | '+money(r.amount)+' | '+r.status+(r.amount!==r.planned?' | original plan '+money(r.planned):'')),
    '', 'OPTIONAL SELECTIONS', ...state.extras.map(i=>data.options[i][0]+' '+money(data.options[i][1])),
    'Contingency: '+money(c.contingency),'', 'SAVED RESTAURANTS',
    ...data.restaurants.filter(r=>state.picks.includes(r.id)).map(r=>r.name+' · '+r.area+' · $'+r.price+' · '+r.description),
    '', 'OPEN PREPARATION ITEMS',...data.todo.filter((_,i)=>!state.checks.includes(i)).map(t=>'- '+t),
    '', 'Plan audit: '+data.auditDate+'. Estimates and unverified branches/hours stay unverified until checked.',
    'Please answer using this trip plan and the update above; verify current details when necessary.'
  ].join('\n');
}
