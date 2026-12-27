import {defaults,validateState,calculate,report,money,STORAGE_KEY} from './model.js';

const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const maps=q=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);
const route=(a,b,m='driving')=>{if(a==='Ponce City Market, Atlanta, GA'&&/^(Botiwalla|H&F Burger) Ponce City Market/.test(b))m='walking';return 'https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent(a)+'&destination='+encodeURIComponent(b)+'&travelmode='+m;};
const menu=q=>'https://www.google.com/search?q='+encodeURIComponent(q+' Atlanta official menu prices');
const link=(url,label,primary=false)=>`<a class="button${primary?' primary':''}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
const badge=(s,color='')=>`<span class="tag ${color}">${esc(s)}</span>`;
let toastTimer;
function say(text){$('toast').textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',6500)}

let data,photos,state,allFoods=false,search='',foodFilter='All',activeMap=0,serviceWorker=null,offlineBusy=false;
const editors=new Set();
const attractionPhotos=['Georgia Aquarium','Centennial Olympic Park','SkyView Atlanta','World of Coca-Cola','National Center for Civil and Human Rights Atlanta','Atlantic Station Atlanta','Atlantic Station ice skating','Six Flags Over Georgia Holiday in the Park','Zoo Atlanta','Ponce City Market','Atlanta BeltLine Eastside Trail','Skyline Park Ponce City Market','Krog Street Market','Fernbank Museum','College Football Hall of Fame Atlanta'];
const nightPhotos=['SkyView Atlanta','Atlantic Station Atlanta','Atlantic Station ice skating','Ponce City Market','Skyline Park Ponce City Market','Atlanta Botanical Garden Garden Lights Holiday Nights','The Battery Atlanta','Stone Mountain Christmas','Lights of Life Marietta','Regal Atlantic Station cinema'];
try {
  const responses=await Promise.all([fetch('./data/trip.json'),fetch('./data/photos.json')]);
  if(responses.some(r=>!r.ok))throw Error('The trip data could not be loaded.');
  [data,photos]=await Promise.all(responses.map(r=>r.json()));
  state=defaults(data);
  try{const saved=localStorage.getItem(STORAGE_KEY);if(saved)state=validateState(JSON.parse(saved),data)}catch{say('Saved progress could not be read. The original plan is open; you can import a backup.');}
  const sectionFromHash=data.sections.findIndex((_,i)=>location.hash==='#section-'+i);
  if(sectionFromHash>=0)state.section=sectionFromHash;
  $('section').innerHTML=data.sections.map((s,i)=>`<option value="${i}">${i+1}. ${esc(s)}</option>`).join('');
  $('section').disabled=false;
  render();
  initEvents();
  registerOffline();
}catch(error){$('content').innerHTML=`<div class="warning"><h2>Planner couldn’t open</h2><p>${esc(error.message)}</p><p>Open the hosted website in Safari or Chrome. Files opened in a document preview may not run the app.</p><button onclick="location.reload()">Try again</button></div>`;}

function persist(){
  state.updatedAt=new Date().toISOString();
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state));$('save-state').textContent='Progress saved on this browser'}catch{$('save-state').textContent='Browser storage unavailable · export progress';say('Changes are in this session. Export progress to keep a copy.');}
}

function photo(name,hero=false){
  const p=photos.find(p=>p.name===name);
  if(!p?.local)return `<div class="photo-missing">Photo unavailable · ${esc(name)}</div>`;
  return `<figure><img class="${hero?'hero-photo':'card-photo'}" src="${esc(p.local.startsWith('data:')?p.local:'./'+p.local)}" alt="${esc(p.caption||name)}" loading="${hero?'eager':'lazy'}" decoding="async" width="960" height="540"><figcaption class="photo-credit">${esc(p.kind||'Venue photo')} · <a href="${esc(p.page)}" target="_blank" rel="noopener noreferrer">${esc(new URL(p.page).hostname.replace('www.',''))}</a></figcaption></figure>`;
}

function endNav(){return `<div class="section-footer"><span>Section ${state.section+1} of 8 · ${esc(data.sections[state.section])}</span><button data-nav="0">Overview</button></div><div class="end-nav"><button data-nav="${state.section-1}" ${state.section===0?'disabled':''}>Previous section</button><button class="primary" data-nav="${state.section+1}" ${state.section===7?'disabled':''}>Next section</button></div>`}
function showSection(i,scroll=true){if(i<0||i>7)return;state.section=i;persist();render();history.replaceState(null,'','#section-'+i);if(scroll)$('section').scrollIntoView({behavior:'instant',block:'start'})}
function render(){
  $('section').value=String(state.section);
  $('section-count').textContent=`Section ${state.section+1} of 8`;
  document.querySelectorAll('.quick-nav [data-section]').forEach(b=>b.setAttribute('aria-current',+b.dataset.section===state.section?'page':'false'));
  $('content').innerHTML=[overview,dayView,attractions,foodView,transportView,budgetView,nightView,checklistView][state.section]()+endNav();
  $('save-state').textContent=state.updatedAt?'Progress saved on this browser':'Original plan · no changes yet';
  updateConnection();
}

function overview(){
  const c=calculate(data,state);
  return `<h2>Overview & map</h2><div class="card photo-card">${photo('SpringHill Suites Atlanta Downtown')}<div class="card-body"><h3>${esc(data.hotel.name)}</h3><p>${esc(data.hotel.address)}<br>Four nights · Breakfast included</p><div class="metrics"><div><small>Hotel cash · recorded paid</small><div class="value">$136.34</div></div><div><small>Hotel redeemed miles</small><div class="value">23,096</div></div></div><hr>${data.flights.map(f=>`<p><strong>${esc(f.day)}</strong><br>${esc(f.from)} ${esc(f.departure)} → ${esc(f.to)} ${esc(f.arrival)}<br><small>${f.miles.toLocaleString()} redeemed miles</small></p>`).join('')}<div class="links">${link(route('Hartsfield-Jackson Atlanta International Airport, GA',data.hotel.address),'Airport to hotel directions',true)}</div></div></div>
  <div class="card"><div class="row wrap"><div><small>Selected cash budget</small><div class="value">${money(c.total)}</div></div><button data-nav="5">Budget & payments</button></div><p class="note">${money(c.byStatus.Paid)} recorded paid · ${money(c.notRecordedPaid)} not recorded paid</p></div>
  <h3>Five-day overview</h3>${data.days.map((d,i)=>`<button class="day-card" data-day-open="${i}"><span><small>${esc(d.date)}</small><strong>${esc(d.title)}</strong><span class="muted">Food allowance $${d.food}</span></span><span aria-hidden="true">›</span></button>`).join('')}
  <h3>Map & directions</h3><label for="map-place">Choose a place</label><select id="map-place"><option value="0">${esc(data.hotel.name)}</option>${mapPlaces().slice(1).map((a,i)=>`<option value="${i+1}" ${activeMap===i+1?'selected':''}>${esc(a.name)}</option>`).join('')}</select><div id="map-container">${mapPanel()}</div><p class="note">The live map and turn-by-turn directions need an internet connection. Addresses and your itinerary are included in the offline plan.</p>
  <details class="archive"><summary>Recovered audit & planning notes</summary><div><p>Audit dated ${esc(data.auditDate)}. These statements are preserved from the recovered master; they have not been rechecked for today.</p>${data.audit.map(t=>`<p>${esc(t)}</p>`).join('')}<p>${esc(data.mealPolicy)}</p><p>The eight sections, selected itinerary, historical family estimates and itemized payment ledger are retained. Earlier price and description variants appear in each restaurant’s planning notes.</p><p>No booking codes, tickets or full conversation transcripts are published in this app.</p></div></details>`;
}

function mapPlaces(){const places=[{name:data.hotel.name,address:data.hotel.address},...data.attractions.map(a=>({name:a[0],address:a[3]}))];for(const p of data.mapPoints)if(!places.some(x=>x.name===p.name))places.push(p);return places;}
function mapPanel(){const address=mapPlaces()[activeMap].address;return `<iframe class="map-frame" title="Map of ${esc(address)}" src="https://maps.google.com/maps?q=${encodeURIComponent(address)}&z=14&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe><p>${esc(address)}</p><div class="links">${link(maps(address),'Open in Maps')}${link(route(data.hotel.address,address),'Directions from hotel')}</div>`}

function mealContext(time,stop){
 const text=stop.toLowerCase();
 if(!/breakfast|lunch|dinner|snack|warm drink/.test(text)||/departure|collect luggage|checkout|ends 9:30/.test(text))return '';
 let area=state.day,groups=[],origin=data.hotel.address,place='near the hotel',note='Confirm the exact branch, opening hours and walking route before choosing.';
 const snack=/snack|warm drink/.test(text)&&!/lunch|dinner/.test(text);
 if(/hotel breakfast/.test(text))return `<p class="meal-note">Included hotel breakfast · ${state.day===1||state.day===2?'7–10 AM':'6:30–9:30 AM'}. No restaurant transfer needed.</p>`;
 if(state.day===0||state.day===1&&/noon|lunch|3:15/.test(time+' '+text)||state.day===2&&/11:30/.test(time)){area=0;groups=snack?['Dessert / coffee']:['Lunch / dinner'];origin=state.day===1?'World of Coca-Cola, Atlanta, GA':state.day===0&&/snack/.test(text)?'Georgia Aquarium, Atlanta, GA':data.hotel.address;place='downtown attraction cluster';}
 else if(state.day===1){groups=snack?['Coffee / sweets']:['Meals'];origin='Atlantic Station, Atlanta, GA';place='Atlantic Station';}
 else if(state.day===2){const museum=/Fernbank|Bean Sprouts|12:30/.test(stop+' '+time);area=museum?4:3;groups=museum?['Museum / airport']:snack?['Coffee / sweets']:['Ponce meals'];origin=museum?'Fernbank Museum, Atlanta, GA':'Ponce City Market, Atlanta, GA';place=museum?'Fernbank':'Ponce City Market';}
 else if(state.day===3){groups=/11:30|Zoo/.test(time+' '+stop)?['Zoo / Grant Park']:snack?['Coffee / sweets']:['Ponce meals'];origin=groups[0]==='Zoo / Grant Park'?'Zoo Atlanta, Atlanta, GA':'Ponce City Market, Atlanta, GA';place=groups[0]==='Zoo / Grant Park'?'Zoo / Grant Park':'Ponce City Market';note='Choose within the current complex first. Brand/stall locations and holiday service still require confirmation; Krog and other detours stay in the full directory.';}
 else if(state.day===4&&!/airport|flight|terminal/i.test(stop)){area=0;groups=snack?['Dessert / coffee']:['Lunch / dinner'];origin=data.hotel.address;place='downtown near hotel';}
 else {groups=['Museum / airport'];origin=/airport|4 PM/.test(time+' '+text)?'ATL Airport Domestic Terminal, Atlanta, GA':'Fernbank Museum, Atlanta, GA';place=origin.startsWith('ATL')?'airport, after the hotel transfer':'Fernbank';note='Airport choices are terminal/concourse dependent. Do not leave your departure area to chase a restaurant. At Fernbank, confirm cafe hours on arrival.';}
 let list=data.restaurants.filter(r=>r.areaIndex===area&&groups.includes(r.group)&&!/pizza|wings/i.test(r.name+' '+r.description));
 if(state.day===4&&area===4)list=list.filter(r=>origin.startsWith('ATL')?/Airport/.test(r.name):/Fernbank/.test(r.name));
 if(state.day===3&&groups[0]==='Zoo / Grant Park')list=list.filter(r=>/Zoo Nourish|Sips|Go Dogs/.test(r.name));
 list.sort((a,b)=>(b.flag==='R')-(a.flag==='R'));
 return `<div class="meal-context"><p><strong>${snack?'Snack / warm-up':'Meal options'} · ${esc(place)}</strong></p><p class="note">${esc(note)} All prices below are retained family estimates, not current quotes. Choose one option; these are not added meals.</p><div class="meal-options">${list.slice(0,2).map(r=>`<article class="card photo-card meal-choice">${photo(r.name)}<div class="card-body"><h4>${esc(r.name)}</h4><p>${esc(r.description)}</p><p><strong>$${esc(r.price)}</strong> <small>family estimate</small></p>${badge(r.flag==='U'?'Verify location':'Researched option',r.flag==='U'?'orange':'blue')}<div class="links">${link(menu(r.name),'Menu & current prices')}${link(route(origin,r.name+' '+place+' Atlanta GA','walking'),'Walk from this activity')}</div><p class="note">Maps checks the exact branch and live walking duration. No unverified minute estimate is presented as measured.</p></div></article>`).join('')}</div><button data-day-food>All researched dining options for this day</button></div>`;
}

function travelCard(leg,i){
 const [from,to,mode,title,duration,instructions]=leg;
 const optional=/backup/i.test(title);const label=mode==='walking'?'Walk':mode==='transit'?'MARTA / shuttle':'Uber / Lyft';
 const parts=duration.split(/\s*(?:\+|;)\s*/).filter(Boolean);
 const steps=instructions.split(/(?<=[.!?])\s+/).filter(Boolean);
 return `<article class="card travel-card"><div class="travel-heading"><span class="leg-number" aria-hidden="true">${i+1}</span><div><small>${optional?'Alternative':'Planned route'} · ${esc(label)}</small><h4>${esc(title)}</h4></div></div><div class="travel-route"><div><small>From</small><strong>${esc(from)}</strong></div><div><small>To</small><strong>${esc(to)}</strong></div></div><div class="travel-duration"><small>Time allowance · estimate</small><ul class="duration-bullets">${parts.map(p=>`<li>${esc(p)}</li>`).join('')}</ul></div><p class="note">${mode==='walking'?'Convenient for this short/local connection. Allow extra time for crossings, cold weather and breaks.':mode==='transit'?'Useful for avoiding traffic and parking. Check walking access, platform wait and service alerts before leaving.':'Direct connection for farther stops; check pickup wait and fare in Uber/Lyft before committing. No rental car needed.'}</p><details class="travel-steps"><summary>Steps & fare notes</summary><ol>${steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol></details><div class="links">${link(route(from,to,mode),'Google Maps · '+label,true)}${mode==='walking'?'':link(route(from,to,mode==='transit'?'driving':'transit'),mode==='transit'?'Compare driving route':'Check transit alternative')}</div>${mode==='driving'?'<p class="note">A transit link is a route check, not a verified recommendation. Compare total door-to-door time before switching.</p>':''}</article>`;
}

function daySupport(d){
 return `<h3>Getting around today</h3><p class="note">Door-to-door planning estimates include waits where stated. Traffic, holiday service, security and weather can add time. Maps opens current routing, not a reserved ride.</p>${(d.travel||[]).map(travelCard).join('')}<h3>Food, essentials & flexible backups</h3><p class="note">These are optional alternatives. Holiday openings and individual shops must be checked before setting out. No extra spending has been selected automatically.</p>${(d.nearby||[]).map(([title,place,detail,cost])=>`<article class="card"><h4>${esc(title)}</h4><p><strong>${esc(place)}</strong></p><p>${esc(detail)}</p><p class="note">${esc(cost)}</p><div class="links">${link(maps(place),'Location & current hours')}${link(route(state.day===3?'Ponce City Market, Atlanta, GA':state.day===1?'Atlantic Station, Atlanta, GA':data.hotel.address,place,'walking'),'Walking directions')}</div></article>`).join('')}`;
}
function scheduleItem(time,stop,i){
 const t=stop.toLowerCase();
 const [kind,symbol]=/rideshare|transfer|uber|leave for atl|return to hotel|back to hotel/.test(t)?['Travel','↗']:/breakfast|lunch|dinner/.test(t)?['Meal','◷']:/snack|warm drink/.test(t)?['Snack & break','◷']:/rest|relax|flexible|browsing|stroll/.test(t)?['Flexible time','◇']:/checkout|luggage|flight|frontier|arrive atl|arrive fll/.test(t)?['Trip logistics','→']:['Activity','●'];
 const sentences=stop.split(/;\s*|(?<=[.!?])\s+/).filter(Boolean);
 const title=sentences.shift().trim();
 const meal=mealContext(time,stop);
 return `<li class="schedule-item" data-kind="${esc(kind)}"><div class="schedule-top"><span class="schedule-symbol" aria-hidden="true">${symbol}</span><time>${esc(time)}</time><span class="schedule-kind">${kind}</span></div><ul class="schedule-content"><li><h4>${esc(title)}</h4></li>${sentences.map(x=>`<li>${esc(x.trim())}</li>`).join('')}</ul>${meal?`<details class="schedule-dining"><summary>${meal.includes('meal-choice')?'View nearby dining options':'Breakfast details'}</summary>${meal}</details>`:''}</li>`;
}
function dayView(){
  const d=data.days[state.day];
  return `<h2>Daily itinerary</h2><div class="day-tabs" aria-label="Trip day">${data.days.map((d,i)=>`<button data-day="${i}" aria-pressed="${state.day===i}">${['Fri 25','Sat 26','Sun 27','Mon 28','Tue 29'][i]}</button>`).join('')}</div><div class="card"><small>${esc(d.date)}</small><h3>${esc(d.title)}</h3>${badge('Food budget $'+d.food,'green')}<div class="day-scan"><span>${d.stops.length} planned windows</span><span>Meals + rest included</span></div>${d.weather?`<div class="weather-plans"><h4>Weather choices & costs</h4>${d.weather.map(([title,detail])=>`<details class="travel-steps" open><summary>${esc(title)}</summary><ul class="duration-bullets"><li>${esc(detail)}</li></ul></details>`).join('')}</div>`:''}<ol class="schedule-list">${d.stops.map(([time,stop],i)=>scheduleItem(time,stop,i)).join('')}</ol><p class="warning">${esc(d.note)}</p></div>${daySupport(d)}<div class="links"><button data-day-prev ${state.day===0?'disabled':''}>Previous day</button><button data-day-next ${state.day===4?'disabled':''}>Next day</button></div><div class="links"><button class="primary" data-day-food>Restaurants for this day</button><button data-nav="6">Evening options</button></div>`;
}

function attractions(){return `<h2>Attractions & places</h2><p class="note">Five CityPASS selections, planned add-ons and retained alternatives. Admission marked “planned” or “CityPASS” keeps its original payment verification flag.</p><div class="cards">${data.attractions.map((a,i)=>`<article class="card photo-card">${photo(attractionPhotos[i])}<div class="card-body"><small>${esc(a[1])}</small><h3>${esc(a[0])}</h3><div class="tags">${badge(a[2],/CityPASS|Free/.test(a[2])?'green':'')}${/CityPASS|planned/.test(a[2])?badge('Payment verify','orange'):''}</div><p>${esc(a[3])}</p><p class="note">${i===7?'Austell rideshare':i===8||i===13?'Rideshare':i>=9&&i<=12?'Ponce / BeltLine':'Downtown / detour'}</p><div class="links">${link(a[4],'Official website')}${link(route(data.hotel.address,a[3]),'Directions',true)}</div></div></article>`).join('')}</div>`}

function foodView(){
  const areas=data.foodRaw.map(x=>x[0]);areas[2]='Sunday · Fernbank / Ponce';areas[3]='Monday · Zoo / optional Ponce';areas[4]='Tuesday · Downtown / airport';
  return `<h2>Restaurants & menus</h2><p>${esc(data.mealPolicy)}</p><label for="food-area">Area / day</label><select id="food-area"><option value="all" ${allFoods?'selected':''}>All areas · complete directory</option>${areas.map((a,i)=>`<option value="${i}" ${!allFoods&&state.foodArea===i?'selected':''}>${esc(a)}</option>`).join('')}</select>${!allFoods&&state.foodArea<5?`<div class="card"><small>Family food allowance · ${esc(data.days[state.foodArea].date)}</small><div class="value">$${data.days[state.foodArea].food}</div></div>`:''}<div class="filters"><label class="sr-only" for="food-search">Search restaurants or cuisine</label><input id="food-search" type="search" placeholder="Search restaurants or cuisine…" value="${esc(search)}"></div><div class="filters" aria-label="Restaurant filter">${['All','My picks','Saved','Verify'].map(f=>`<button data-food-filter="${f}" aria-pressed="${foodFilter===f}">${f}</button>`).join('')}</div><p class="note">Original “My picks” recommendations and “Verify branch” flags are preserved. Photographs have source links; a brand or venue photo does not confirm an exact branch. All prices are historical family estimates unless a card says single serving.</p><div id="food-results">${foodResults()}</div>`;
}

function foodResults(){
  const list=data.restaurants.filter(r=>(allFoods||(state.foodArea===2?(r.areaIndex===3||r.areaIndex===4&&/Fernbank/.test(r.name)):state.foodArea===4?(r.areaIndex===0||r.areaIndex===4&&/Airport/.test(r.name)):r.areaIndex===state.foodArea))&&(!search||(r.name+' '+r.description+' '+r.group+' '+r.area).toLowerCase().includes(search.toLowerCase()))&&(foodFilter==='All'||foodFilter==='My picks'&&r.flag==='R'||foodFilter==='Verify'&&r.flag==='U'||foodFilter==='Saved'&&state.picks.includes(r.id)));
  if(!list.length)return '<p class="empty">No matching entries in this area. Try All areas or another filter.</p>';
  const groups=[...new Set(list.map(r=>r.area+'|'+r.group))];
  return `<p class="result-count">${list.length} entries · ${data.restaurants.length} in the recovered master</p>${groups.map(g=>{const items=list.filter(r=>r.area+'|'+r.group===g);return `<h3 class="restaurant-group">${esc(allFoods?g.replace('|',' · '):items[0].group)}</h3><div class="cards">${items.map(restaurant).join('')}</div>`}).join('')}`;
}

function restaurant(r){
  const f=data.featured.find(f=>f.name===r.name),saved=state.picks.includes(r.id);
  const origin=f?.name==='The Varsity'?'World of Coca-Cola, Atlanta, GA':r.areaIndex===2?'Six Flags Over Georgia, Austell, GA':r.areaIndex===3?'Ponce City Market, Atlanta, GA':data.hotel.address;
  const destination=f?.address||r.name+' Atlanta GA';
  const convenience=f?.convenience||(/detour/i.test(r.description)?'Extra travel':r.areaIndex===0?'Downtown':r.areaIndex===1?'Atlantic Station area':r.areaIndex===2?'Six Flags / Austell':r.areaIndex===3?'Zoo / Ponce / BeltLine':r.areaIndex===4?'Fernbank / airport':'Branch-dependent');
  return `<article class="card photo-card restaurant" data-food-id="${esc(r.id)}">${photo(r.name)}<div class="card-body"><div class="row"><div><h3>${esc(r.name)}</h3><small>${esc(r.area)}</small></div><button class="pick-button" data-pick="${esc(r.id)}" aria-label="${saved?'Unsave':'Save'} ${esc(r.name)}" aria-pressed="${saved}">${saved?'★':'☆'}</button></div><div class="tags">${badge(r.group,'blue')}${r.flag==='R'?badge('My pick','green'):''}${r.flag==='U'?badge('Verify branch','orange'):''}${f?badge(f.note,'orange'):''}</div><p>${esc(f?.description||r.description)}</p>${f&&f.description!==r.description?`<p class="note">Directory description: ${esc(r.description)}</p>`:''}<div class="meta-grid"><div><small>${/single serving/i.test(r.description)?'Single-serving estimate':'Family estimate'}</small><strong class="estimate">$${esc(r.price)}</strong></div><div><small>Location context</small><strong>${esc(convenience)}</strong><small>Confirm exact branch</small></div></div><div class="links">${link(f?.menu||menu(r.name),'Menu & prices')}${link(route(origin,destination,f?.name==='Atlanta Breakfast Club'?'walking':'driving'),'Directions',true)}</div>${r.earlierVersions?.length?`<details class="archive"><summary>Earlier planning notes (${r.earlierVersions.length})</summary><div>${r.earlierVersions.map(v=>`<p><strong>$${esc(v.price)}</strong> · ${esc(v.description)}</p>`).join('')}<p class="note">Earlier descriptions and estimates retained for reference. The card above uses the final recovered master.</p></div></details>`:''}</div></article>`;
}

function transportView(){return `<h2>Transportation</h2>${data.transOptions.map(([name,amount,desc])=>`<button class="day-card" data-transport="${esc(name)}" aria-pressed="${state.transport===name}"><span><strong>${esc(name)}</strong><span class="muted">${esc(desc)}</span></span><strong>${money(amount)}</strong></button>`).join('')}<div class="card"><small>Selected scenario</small><div class="value">${money(calculate(data,state).transport)}</div></div><h3>Balanced daily transportation</h3>${data.transportDays.map(([day,amount,desc])=>`<div class="card"><div class="row"><h3>${esc(day)}</h3><strong>${money(amount)}</strong></div><p>${esc(desc)}</p></div>`).join('')}<div class="card"><h3>Other considerations</h3><p>${esc(data.transportNote)}</p><div class="links">${link('https://itsmarta.com/planatrip.aspx','MARTA trip planner')}${link(maps(data.hotel.address),'Hotel on Maps')}</div></div><p class="note">Alternative transport totals are preserved as scenarios. The detailed ledger remains the balanced plan; differences are shown separately without inventing payment statuses.</p>`}

function budgetView(){
  const c=calculate(data,state),pct=Math.max(0,Math.min(100,c.byStatus.Paid/Math.max(c.total,1)*100));
  return `<h2>Budget & payments</h2><p class="warning">Six Flags visit canceled. Its $118.89 allowance remains a possible sunk cost until payment/refund is confirmed. Record the actual amount as $0 only if unpaid or fully refunded. Existing saved payment records remain intact.</p><p>Transport allowances reflect the revised itinerary. Saved payment statuses and actual amounts stay unchanged.</p><div class="card"><small>Selected total cash budget</small><div class="value big-value" data-total>${money(c.total)}</div>${badge(state.transport+' scenario','blue')}<div class="metrics"><div><small>Recorded paid</small><div class="value green-text" data-paid>${money(c.byStatus.Paid)}</div></div><div><small>Not recorded as paid</small><div class="value" data-remaining>${money(c.notRecordedPaid)}</div></div><div><small>Payment unverified</small><div class="value" data-verify>${money(c.byStatus.Verify)}</div></div><div><small>Planned · balanced ledger</small><div class="value" data-to-pay>${money(c.byStatus['To pay'])}</div></div></div><div class="progress" role="progressbar" aria-label="Budget recorded paid" aria-valuenow="${pct.toFixed(1)}" aria-valuemin="0" aria-valuemax="100"><div style="width:${pct}%"></div></div><p class="note">${pct.toFixed(1)}% of the selected budget is recorded as paid.</p></div>
  <h3>Budget categories</h3><div class="card"><table class="table"><tbody><tr><td>Flights<br><small>33,984 redeemed miles</small></td><td>$0.00</td></tr>${c.categories.map(cat=>`<tr><td>${esc(cat.name==='Food'?'Food & drinks':cat.name)}<br><small>${cat.name==='Transportation'?'Selected scenario plus any actual changes':cat.name==='Hotel'?'23,096 miles + cash':cat.name==='Attractions'?'Four admission purchases':'Five daily allowances'}</small></td><td>${money(cat.total+(cat.name==='Transportation'?c.adjustment:0))}</td></tr>`).join('')}<tr><td>Optional evening additions</td><td>${money(c.optional)}</td></tr><tr><td>Contingency</td><td>${money(c.contingency)}</td></tr></tbody></table></div>
  <div class="card"><h3>Scenario & optional spending</h3><label for="budget-transport">Transportation scenario</label><select id="budget-transport">${data.transOptions.map(t=>`<option value="${esc(t[0])}" ${t[0]===state.transport?'selected':''}>${esc(t[0])}</option>`).join('')}</select><div class="check-row option"><label class="check-label"><input id="reserve" type="checkbox" ${state.reserve?'checked':''}><span>Include $200 contingency</span></label></div>${data.options.map(([name,amount],i)=>`<div class="check-row option"><label class="check-label"><input type="checkbox" data-extra="${i}" ${state.extras.includes(i)?'checked':''}><span>${esc(name)}</span></label><strong>${money(amount)}</strong></div>`).join('')}<p class="note">These are historical allowances. Optional-event transport, current admission and extra food may cost more.</p></div>
  <h3>Detailed payment ledger</h3>${c.categories.map(cat=>`<div class="card"><div class="row"><h3>${esc(cat.name==='Food'?'Food & drinks':cat.name)}</h3><strong>${money(cat.total)}</strong></div><div class="category-totals"><div><small>Paid</small><strong class="green-text">${money(cat.Paid)}</strong></div><div><small>Verify</small><strong>${money(cat.Verify)}</strong></div><div><small>To pay</small><strong>${money(cat['To pay'])}</strong></div></div>${c.rows.filter(r=>r.category===cat.name).map(r=>`<div class="ledger-row"><div class="row"><strong>${esc(r.name)}</strong><strong>${money(r.amount)}</strong></div>${r.amount!==r.planned?`<small>Original plan ${money(r.planned)} · actual recorded</small>`:''}<div class="status-buttons" aria-label="Payment status for ${esc(r.name)}">${['Paid','Verify','To pay'].map(s=>`<button data-expense="${r.id}" data-status="${s}" aria-pressed="${r.status===s}" aria-label="${esc(r.name)}: ${s}">${s}</button>`).join('')}</div><details class="actual-editor" data-editor="${r.id}" ${editors.has(r.id)?'open':''}><summary>Record actual amount</summary><label for="actual-${r.id}">Actual amount · leave blank to use ${money(r.planned)}</label><input id="actual-${r.id}" data-actual="${r.id}" inputmode="decimal" type="number" min="0" max="100000" step="0.01" placeholder="${r.planned.toFixed(2)}" value="${state.actuals[r.id]??''}"></details></div>`).join('')}</div>`).join('')}
  <div class="card"><h3>Miles reconciliation</h3><table class="table"><tbody><tr><td>Outbound flight</td><td>13,592</td></tr><tr><td>Return flight</td><td>20,392</td></tr><tr><td>Hotel</td><td>23,096</td></tr><tr><td><strong>Total redeemed miles</strong></td><td><strong>57,080</strong></td></tr></tbody></table></div><div class="card"><h3>Reconciliation & export</h3><p>Ledger paid + verify + to pay: <strong>${money(c.baseline)}</strong></p><p>Scenario difference: <strong>${money(c.adjustment)}</strong></p><p>Optional additions + reserve: <strong>${money(c.optional+c.contingency)}</strong></p><p>Selected cash budget: <strong>${money(c.total)}</strong></p><p class="note">Scenario differences, optional additions and contingency do not have individual payment statuses. “Not recorded as paid” includes these adjustments; it does not assert that unverified tickets are unpaid.</p><button class="primary" data-copy-report>Copy budget report</button></div>`;
}

function nightView(){return `<h2>Nightlife & holiday activities</h2><div class="cards">${data.nights.map((n,i)=>`<article class="card photo-card">${photo(nightPhotos[i])}<div class="card-body"><small>${esc(n[0])} · ${esc(n[2])}</small><h3>${esc(n[1])}</h3><div class="tags">${badge('Evening','blue')}${badge(n[0]==='Excluded'?'Excluded':n[0]==='Not scheduled'?'Not scheduled':i<5?'Weather-dependent / planned':'Optional',n[0]==='Excluded'||n[0]==='Not scheduled'?'':i<5?'green':'')}${i>=5?badge('Verify date / price','orange'):''}</div><div class="meta-grid"><div><small>Family cost</small><strong>${esc(n[3])}</strong></div><div><small>Convenience</small><strong>${esc(n[4])}</strong></div></div><div class="links">${link(n[6],'Venue / event information')}${link(route(data.hotel.address,n[5]),'Directions',true)}</div></div></article>`).join('')}</div><p class="warning">${esc(data.gardenNote)}</p>`}

function checklistView(){const completed=state.checks.length;return `<h2>Preparation checklist</h2><div class="card"><div class="row"><span>Completed</span><strong class="value">${completed} / ${data.todo.length}</strong></div><div class="progress" role="progressbar" aria-label="Checklist completed" aria-valuenow="${completed}" aria-valuemin="0" aria-valuemax="${data.todo.length}"><div style="width:${completed/data.todo.length*100}%"></div></div>${data.todo.map((text,i)=>`<div class="check-row"><label class="check-label"><input type="checkbox" data-check="${i}" ${state.checks.includes(i)?'checked':''}><span>${esc(text)}</span></label></div>`).join('')}</div><div class="card"><h3>Keep the plan with you</h3><p>Save offline on the phone you’ll take, then export progress as a separate backup. Maps, menus, current weather and ChatGPT questions need internet.</p><p>Budget changes and checklist progress are stored in this browser. They do not automatically sync to another device or this conversation.</p><div class="links"><button data-export>Export progress</button><button data-context>Copy trip update</button></div></div>`}

function toggleItem(list,value){const i=list.indexOf(value);if(i<0)list.push(value);else list.splice(i,1)}
function initEvents(){
  $('section').onchange=e=>showSection(+e.target.value);
  document.querySelectorAll('[data-section]').forEach(b=>b.onclick=()=>showSection(+b.dataset.section));
  $('more').onclick=()=>{$('section').scrollIntoView({behavior:'smooth'});$('section').focus()};
  $('content').addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.nav!==undefined)showSection(+b.dataset.nav);
    else if(b.dataset.dayOpen!==undefined){state.day=+b.dataset.dayOpen;showSection(1)}
    else if(b.dataset.day!==undefined){state.day=+b.dataset.day;persist();render()}
    else if(b.hasAttribute('data-day-prev')||b.hasAttribute('data-day-next')){state.day+=b.hasAttribute('data-day-prev')?-1:1;persist();render()}
    else if(b.hasAttribute('data-day-food')){state.foodArea=state.day;allFoods=false;search='';foodFilter='All';showSection(3)}
    else if(b.dataset.foodFilter){foodFilter=b.dataset.foodFilter;render()}
    else if(b.dataset.pick){toggleItem(state.picks,b.dataset.pick);persist();b.setAttribute('aria-pressed',state.picks.includes(b.dataset.pick));b.textContent=state.picks.includes(b.dataset.pick)?'★':'☆';b.setAttribute('aria-label',(state.picks.includes(b.dataset.pick)?'Unsave ':'Save ')+data.restaurants.find(r=>r.id===b.dataset.pick).name);if(foodFilter==='Saved')$('food-results').innerHTML=foodResults()}
    else if(b.dataset.transport){state.transport=b.dataset.transport;persist();render()}
    else if(b.dataset.expense!==undefined){state.statuses[+b.dataset.expense]=b.dataset.status;persist();render()}
    else if(b.hasAttribute('data-copy-report'))openContext();
    else if(b.hasAttribute('data-context'))openContext();
    else if(b.hasAttribute('data-export'))exportProgress();
  });
  $('content').addEventListener('input',e=>{if(e.target.id==='food-search'){search=e.target.value;$('food-results').innerHTML=foodResults()}});
  $('content').addEventListener('toggle',e=>{if(e.target.dataset.editor!==undefined){const id=+e.target.dataset.editor;if(e.target.open)editors.add(id);else editors.delete(id)}},true);
  $('content').addEventListener('change',e=>{
    const el=e.target;
    if(el.id==='food-area'){allFoods=el.value==='all';if(!allFoods)state.foodArea=+el.value;persist();render()}
    else if(el.id==='map-place'){activeMap=+el.value;$('map-container').innerHTML=mapPanel()}
    else if(el.id==='budget-transport'){state.transport=el.value;persist();render()}
    else if(el.id==='reserve'){state.reserve=el.checked;persist();render()}
    else if(el.dataset.extra!==undefined){toggleItem(state.extras,+el.dataset.extra);persist();render()}
    else if(el.dataset.check!==undefined){toggleItem(state.checks,+el.dataset.check);persist();render()}
    else if(el.dataset.actual!==undefined){const raw=el.value.trim(),value=raw===''?null:Number(raw);if(value!==null&&(!Number.isFinite(value)||value<0||value>100000)){say('Enter an amount from 0 to 100,000, or leave blank.');return;}state.actuals[+el.dataset.actual]=value===null?null:Math.round(value*100)/100;persist();render()}
  });
  $('context-open').onclick=openContext;
  $('context-close').onclick=()=>$('context-dialog').close();
  $('context-dialog').addEventListener('click',e=>{if(e.target===$('context-dialog'))$('context-dialog').close()});
  $('location').oninput=()=>{state.location=$('location').value;persist();$('context-text').value=report(data,state)};
  $('trip-notes').oninput=()=>{state.notes=$('trip-notes').value;persist();$('context-text').value=report(data,state)};
  $('copy-context').onclick=async()=>{const text=report(data,state);$('context-text').value=text;try{await navigator.clipboard.writeText(text);say('Trip update copied. Paste it in your Atlanta conversation.')}catch{$('context-text').focus();$('context-text').select();say('Select and copy the trip update below.')}};
  $('export').onclick=exportProgress;
  $('import').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>200000)throw Error('Progress file is too large.');const next=validateState(JSON.parse(await file.text()),data);state=next;persist();render();say('Progress imported successfully.')}catch(error){say('Import failed: '+error.message)}finally{e.target.value=''}};
  $('print').onclick=()=>window.print();
  $('offline').onclick=saveOffline;
  window.addEventListener('online',updateConnection);window.addEventListener('offline',updateConnection);
  window.addEventListener('hashchange',()=>{const match=location.hash.match(/^#section-([0-7])$/);if(match)showSection(+match[1])});
}

function openContext(){$('location').value=state.location;$('trip-notes').value=state.notes;$('context-text').value=report(data,state);$('context-dialog').showModal()}
function exportProgress(){const content=JSON.stringify(state,null,2);const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='atlanta-trip-progress-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);say('Progress backup downloaded.')}
function updateConnection(){$('connection').textContent=navigator.onLine?'Online · maps and links available':'Offline · saved plan available';}
async function registerOffline(){
  if(!('serviceWorker' in navigator)){say('Offline saving is unavailable in this browser.');return;}
  try{
    const wasControlled=!!navigator.serviceWorker.controller;
    let refreshing=false;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{if(wasControlled&&!refreshing){refreshing=true;location.reload();}});
    const registration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
    registration.update().catch(()=>{});
    serviceWorker=registration;
    await navigator.serviceWorker.ready;
    navigator.serviceWorker.addEventListener('message',e=>{const msg=e.data;
      if(msg?.type==='CACHE_STATUS'&&msg.complete)$('offline').textContent='Offline copy saved';
      if(msg?.type==='CACHE_PROGRESS')$('offline').textContent=`Saving ${msg.done}/${msg.total}`;
      if(msg?.type==='CACHE_COMPLETE'){offlineBusy=false;$('offline').disabled=false;$('offline').textContent=msg.failed.length?'Retry offline saving':'Offline copy saved';say(msg.failed.length?`${msg.failed.length} files could not be saved. Reconnect and retry.`:'Full plan and photos saved offline on this device.');}
    });
    registration.active?.postMessage({type:'CACHE_STATUS'});
  }catch{$('offline').textContent='Offline unavailable';say('Offline saving requires the hosted website in Safari or Chrome.');}
}
async function saveOffline(){
  if(offlineBusy)return;
  if(!serviceWorker?.active){say('Offline service is starting. Wait a moment and try again.');return;}
  if(!navigator.onLine){say('Connect to the internet before saving the full trip offline.');return;}
  offlineBusy=true;$('offline').disabled=true;$('offline').textContent='Saving trip…';
  try{if(navigator.storage?.persist)await navigator.storage.persist();serviceWorker.active.postMessage({type:'CACHE_ALL'});}catch{offlineBusy=false;$('offline').disabled=false;say('Offline saving could not start.');}
}
