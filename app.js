(()=>{
const SB='https://kmpmwsqljcnbuuttuide.supabase.co',KEY='sb_publishable_0-6LGSWXEdOckKggatevKg_nBrBsEs3',ADMIN='razinhowlader272@gmail.com';
window.orbitDB=window.supabase.createClient(SB,KEY,{auth:{storage:window.sessionStorage,persistSession:true,autoRefreshToken:true}});
const db=window.orbitDB,$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const S={rows:[],devs:[],cur:'',set:{auto_refresh_sec:60,offline_threshold_min:10,stop_radius_m:30,stop_min_duration_min:10,display_name:''},ctrl:{},zones:[],alerts:[],places:[],ign:[],maps:{},tab:'overview',user:null};
const TABS=[['overview','Overview'],['live','Live map'],['route','Route & playback'],['history','Location history'],['geofence','Geofences'],['visits','Visit analytics'],['reports','Reports'],['sync','Sync monitor'],['notify','Notifications'],['settings','Settings & profile']];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=t=>t?new Date(+t).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',hour12:false}):'–';
const day=t=>new Date(+t).toLocaleDateString('en-CA',{timeZone:'Asia/Dhaka'});
const ago=t=>{if(!t)return'–';let m=Math.round((Date.now()-t)/6e4);return m<1?'just now':m<60?m+' min ago':m<1440?Math.round(m/60)+' h ago':Math.round(m/1440)+' d ago'};
const gm=(a,b)=>`https://www.google.com/maps?q=${a},${b}`;
const num=(v,d=1)=>v==null||isNaN(v)?'–':(+v).toFixed(d);
const hv=(a,b)=>{const R=6371000,r=x=>x*Math.PI/180,dl=r(b.latitude-a.latitude),dn=r(b.longitude-a.longitude),x=Math.sin(dl/2)**2+Math.cos(r(a.latitude))*Math.cos(r(b.latitude))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(x))};
const toast=m=>{const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(()=>t.style.display='none',3000)};
const safe=(n,f)=>{try{const r=f();if(r&&r.catch)r.catch(e=>{console.error(n,e);toast(n+': '+e.message)})}catch(e){console.error(n,e);toast(n+': '+e.message)}};
const kpi=(l,v)=>`<div class="kpi"><small>${l}</small><b>${v}</b></div>`;
const rowsOf=id=>S.rows.filter(r=>r.device_id===id);
const asc=id=>rowsOf(id).slice().sort((a,b)=>a.recorded_at-b.recorded_at);
const cur=()=>S.devs.find(d=>d.device_id===S.cur);
const log=(a,r,d)=>db.from('visit_audit_logs').insert({admin_email:S.user,action_type:a,target_ref:r,details:d}).then(()=>{});
const dist=p=>p.reduce((s,x,i)=>i?s+hv(p[i-1],x):s,0)/1000;
function mk(id){if(S.maps[id])return S.maps[id];const m=L.map(id).setView([23.8,90.4],11);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(m);m.g=L.layerGroup().addTo(m);return S.maps[id]=m}

/* data */
async function loadAll(){
 let all=[];for(let i=0;i<5;i++){const{data,error}=await db.from('device_locations').select('*').order('recorded_at',{ascending:false}).range(i*1000,i*1000+999);if(error)throw error;all=all.concat(data);if(data.length<1000)break}
 S.rows=all;const m={};all.forEach(r=>{if(!m[r.device_id])m[r.device_id]=r});S.devs=Object.values(m);
 const[c,z,a,p,g]=await Promise.all([db.from('device_controls').select('*'),db.from('geofences').select('*'),db.from('geofence_alerts').select('*').order('created_at',{ascending:false}).limit(500),db.from('visit_places').select('*'),db.from('ignored_stops').select('*')]);
 S.ctrl={};(c.data||[]).forEach(x=>S.ctrl[x.device_id]=x);S.zones=z.data||[];S.alerts=a.data||[];S.places=p.data||[];S.ign=g.data||[];
 const sel=$('#dev');sel.innerHTML=S.devs.map(d=>`<option value="${esc(d.device_id)}">${esc(d.device_name||d.device_id)}</option>`).join('')||'<option value="">No devices</option>';
 if(!S.devs.find(d=>d.device_id===S.cur))S.cur=S.devs[0]?.device_id||'';sel.value=S.cur;
 const u=S.alerts.filter(x=>!x.is_read).length;$('#badge').textContent=u;$('#badge').hidden=!u;
}
async function loadSettings(){const{data}=await db.from('crm_settings').select('*').eq('admin_email',S.user).maybeSingle();if(data)Object.assign(S.set,data);
 $('#s1').value=S.set.auto_refresh_sec;$('#s2').value=S.set.offline_threshold_min;$('#s3').value=S.set.stop_radius_m;$('#s4').value=S.set.stop_min_duration_min;$('#dn').value=S.set.display_name||'';
 clearInterval(S.iv);S.iv=setInterval(()=>refresh(true),Math.max(10,S.set.auto_refresh_sec)*1000)}
async function refresh(quiet){try{await loadAll();renderTab();if(!quiet)toast('Synced')}catch(e){console.error(e);toast('Sync failed: '+e.message)}}

/* nav */
function switchTab(t){S.tab=t;TABS.forEach(([k])=>{$('#t-'+k).hidden=k!==t});$$('#side a').forEach(a=>a.classList.toggle('on',a.dataset.t===t));$('#side').classList.remove('open');renderTab();setTimeout(()=>Object.values(S.maps).forEach(m=>m.invalidateSize()),150)}
function renderTab(){const R={overview,live,route,history,geofence,visits,reports,sync,notify,settings:()=>{}};safe(S.tab,()=>R[S.tab]())}
window.switchTab=switchTab;

/* overview */
const online=d=>Date.now()-d.recorded_at<S.set.offline_threshold_min*6e4;
function overview(){const d=cur(),on=S.devs.filter(online).length;
 $('#kpis').innerHTML=kpi('Total devices',S.devs.length)+kpi('Online',on)+kpi('Offline',S.devs.length-on)+kpi('Speed',d?num(d.speed_kmh)+' km/h':'–')+kpi('Battery',d?(d.battery_percent??'–')+'%':'–')+kpi('Last update',d?ago(d.recorded_at):'–');
 const m=mk('m1');m.g.clearLayers();
 if(d){const pts=asc(d.device_id).filter(r=>r.recorded_at>Date.now()-6*36e5).map(r=>[r.latitude,r.longitude]);
  if(pts.length>1)L.polyline(pts,{color:'#22D3EE',weight:4}).addTo(m.g);
  L.marker([d.latitude,d.longitude],{icon:L.divIcon({className:'',html:'<div class="pulse"></div>',iconSize:[16,16],iconAnchor:[8,8]})}).addTo(m.g);if(!m.done){m.setView([d.latitude,d.longitude],15);m.done=1}
  $('#info').innerHTML=`<p><b>${esc(d.device_name||d.device_id)}</b><br><small>${esc(d.device_id)}</small></p><p>${num(d.latitude,5)}, ${num(d.longitude,5)} · ±${num(d.accuracy_meters,0)} m<br>${esc(d.movement_type||'–')} · ${esc(d.device_model||'')} · Android ${esc(d.android_version||'–')}<br>${esc(d.network_type||'')}</p><a target="_blank" rel="noopener" href="${gm(d.latitude,d.longitude)}">Open in Google Maps</a>`;
  const c=S.ctrl[d.device_id];$('#trk').checked=c?c.tracking_enabled!==false:true;$('#mode').value=c?.tracking_mode||'AUTO'}
 else $('#info').textContent='No device data yet.'}
async function setCtrl(extra){const d=cur();if(!d)return;const{error}=await db.from('device_controls').upsert({device_id:d.device_id,tracking_enabled:$('#trk').checked,tracking_mode:$('#mode').value,force_ping:false,updated_at:new Date().toISOString(),...extra});if(error)return toast(error.message);S.ctrl[d.device_id]={device_id:d.device_id,tracking_enabled:$('#trk').checked,tracking_mode:$('#mode').value};toast('Command sent');log('CONTROL',d.device_id,JSON.stringify(extra||{}))}
function goLive(id='m1'){const d=cur(),m=S.maps[id];if(d&&m)m.setView([d.latitude,d.longitude],16)}window.goLive=goLive;
function live(){const d=cur(),m=mk('m2');m.g.clearLayers();if(!d)return;L.marker([d.latitude,d.longitude],{icon:L.divIcon({className:'',html:'<div class="pulse"></div>',iconSize:[16,16],iconAnchor:[8,8]})}).addTo(m.g).bindPopup(esc(d.device_name||d.device_id));if(!m.done){m.setView([d.latitude,d.longitude],15);m.done=1}}

/* route */
const PB={i:0,t:null,pts:[]};
async function snap(p){try{const step=Math.ceil(p.length/80),s=p.filter((_,i)=>i%step===0);if(s.length<2)return null;const r=await fetch('https://router.project-osrm.org/route/v1/driving/'+s.map(x=>x.longitude+','+x.latitude).join(';')+'?overview=full&geometries=geojson');const j=await r.json();return j.routes?.[0]?.geometry.coordinates.map(c=>[c[1],c[0]])}catch{return null}}
async function route(){const d=cur(),m=mk('m3');m.g.clearLayers();stop();if(!d)return;
 const v=$('#rr').value;let a=asc(d.device_id),f,t=Infinity;
 if(v==='c'){f=$('#rf').value?new Date($('#rf').value).getTime():0;t=$('#rt').value?new Date($('#rt').value).getTime()+864e5:Infinity}else f=Date.now()-v*36e5;
 const p=a.filter(r=>r.recorded_at>=f&&r.recorded_at<=t);PB.pts=p;PB.i=0;$('#sl').max=Math.max(0,p.length-1);$('#sl').value=0;
 if(!p.length){$('#rs').innerHTML='<p>No GPS points in this range.</p>';$('#pi').textContent='';return}
 const raw=p.map(r=>[r.latitude,r.longitude]),sn=await snap(p),line=sn||raw;
 L.polyline(line,{color:'#04243a',weight:9,opacity:.9}).addTo(m.g);L.polyline(line,{color:'#22D3EE',weight:5}).addTo(m.g);
 const st=Math.ceil(p.length/12);p.forEach((r,i)=>{if(i&&i%st===0){const b=Math.atan2(r.longitude-p[i-1].longitude,r.latitude-p[i-1].latitude)*180/Math.PI;L.marker(raw[i],{icon:L.divIcon({className:'',html:`<div style="transform:rotate(${b-90}deg);color:#22D3EE;font-size:16px">➤</div>`,iconSize:[16,16],iconAnchor:[8,8]})}).addTo(m.g)}
  if(r.speed_kmh>180||r.accuracy_meters>100)L.circleMarker(raw[i],{radius:5,color:'#f59e0b'}).addTo(m.g).bindPopup('Outlier: '+num(r.speed_kmh,0)+' km/h, ±'+num(r.accuracy_meters,0)+' m')});
 L.circleMarker(raw[0],{radius:9,color:'#16a34a',fillOpacity:1}).addTo(m.g).bindTooltip('START',{permanent:true});L.circleMarker(raw[raw.length-1],{radius:9,color:'#dc2626',fillOpacity:1}).addTo(m.g).bindTooltip('END',{permanent:true});
 PB.puck=L.circleMarker(raw[0],{radius:7,color:'#fff',fillColor:'#22D3EE',fillOpacity:1}).addTo(m.g);m.fitBounds(L.latLngBounds(raw).pad(.1));
 let mv=0;for(let i=1;i<p.length;i++){const g=p[i].recorded_at-p[i-1].recorded_at;if(p[i].speed_kmh>1&&g<6e5)mv+=g}
 const sp=p.map(r=>r.speed_kmh||0);
 $('#rs').innerHTML=kpi('Distance',num(dist(p),2)+' km')+kpi('Avg speed',num(sp.reduce((x,y)=>x+y,0)/sp.length)+' km/h')+kpi('Max speed',num(Math.max(...sp))+' km/h')+kpi('Moving time',Math.round(mv/6e4)+' min')+kpi('GPS points',p.length)+kpi('First',fmt(p[0].recorded_at))+kpi('Last',fmt(p[p.length-1].recorded_at));show(0)}
function show(i){const r=PB.pts[i];if(!r)return;PB.i=i;$('#sl').value=i;PB.puck.setLatLng([r.latitude,r.longitude]);$('#pi').textContent=`${fmt(r.recorded_at)} · ${num(r.speed_kmh)} km/h · Point ${i+1} / ${PB.pts.length}`}
function stop(){clearInterval(PB.t);PB.t=null;$('#pp').textContent='Play'}
function play(){if(PB.t)return stop();if(PB.i>=PB.pts.length-1)PB.i=0;$('#pp').textContent='Pause';PB.t=setInterval(()=>{if(PB.i>=PB.pts.length-1)return stop();show(PB.i+1)},700/$('#sp').value)}

/* history */
let HP=1,HR=[];
function history(){const d=cur();if(!d){$('#ht').innerHTML='';return}
 const a=asc(d.device_id).map((r,i,x)=>{const f=[],p=x[i-1];if(p&&p.latitude===r.latitude&&p.longitude===r.longitude&&p.recorded_at===r.recorded_at)f.push('Duplicate');if(r.accuracy_meters>100)f.push('Low accuracy');if(p&&r.recorded_at-p.recorded_at>9e5)f.push('Sync gap');if(!(Math.abs(r.latitude)<=90&&Math.abs(r.longitude)<=180)||(!r.latitude&&!r.longitude))f.push('Invalid coords');return{...r,f}});
 const q=$('#hs').value.trim().toLowerCase(),pr=$('#hp').value,mt=$('#hm').value,now=new Date(),t0=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
 let r=a.filter(x=>(!mt||x.movement_type===mt)&&(!q||(x.device_name||'').toLowerCase().includes(q)||(x.latitude+', '+x.longitude).includes(q)));
 if(pr==='t')r=r.filter(x=>x.recorded_at>=t0);else if(pr==='y')r=r.filter(x=>x.recorded_at>=t0-864e5&&x.recorded_at<t0);else if(pr!=='0')r=r.filter(x=>x.recorded_at>Date.now()-pr*864e5);
 r.sort((x,y)=>$('#ho').value==='a'?x.recorded_at-y.recorded_at:y.recorded_at-x.recorded_at);HR=r;
 const mv=r.filter(x=>x.speed_kmh>1),c=t=>r.filter(x=>x.movement_type===t).length,ac=r.filter(x=>x.accuracy_meters!=null),bt=r.filter(x=>x.battery_percent!=null),sc=r.slice().sort((x,y)=>x.recorded_at-y.recorded_at);
 const fq=sc.length>1?Math.round((sc[sc.length-1].recorded_at-sc[0].recorded_at)/6e4/(sc.length-1)*10)/10+' min':'–';
 $('#hk').innerHTML=kpi('Records',r.length)+kpi('Distance',num(dist(sc),2)+' km')+kpi('Avg moving speed',num(mv.reduce((s,x)=>s+x.speed_kmh,0)/(mv.length||1))+' km/h')+kpi('Avg accuracy',num(ac.reduce((s,x)=>s+x.accuracy_meters,0)/(ac.length||1),0)+' m')+kpi('Walking',c('WALKING'))+kpi('In vehicle',c('IN_VEHICLE'))+kpi('Still',c('STILL'))+kpi('Max speed',num(Math.max(0,...r.map(x=>x.speed_kmh||0)))+' km/h')+kpi('Avg battery',num(bt.reduce((s,x)=>s+x.battery_percent,0)/(bt.length||1),0)+'%')+kpi('Interval',fq);
 const z=+$('#hz').value,pages=Math.max(1,Math.ceil(r.length/z));HP=Math.min(HP,pages);
 $('#ht').innerHTML='<tr><th>Time</th><th>Position</th><th>Speed</th><th>±m</th><th>Move</th><th>Bat</th><th>Flags</th></tr>'+r.slice((HP-1)*z,HP*z).map(x=>`<tr><td>${fmt(x.recorded_at)}</td><td><a target="_blank" rel="noopener" href="${gm(x.latitude,x.longitude)}">${num(x.latitude,5)}, ${num(x.longitude,5)}</a></td><td>${num(x.speed_kmh)}</td><td>${num(x.accuracy_meters,0)}</td><td>${esc(x.movement_type||'')}</td><td>${x.battery_percent??''}</td><td>${x.f.map(f=>`<span class="tag">${f}</span>`).join('')}</td></tr>`).join('');
 $('#hpg').textContent=`Page ${HP} / ${pages}`}
function csv(name,head,rows){const b=new Blob([[head,...rows].map(r=>r.map(c=>'"'+String(c??'').replace(/"/g,'""')+'"').join(',')).join('\n')],{type:'text/csv'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;a.click()}

/* geofence */
let GC=null,GK=null;
function setCenter(lat,lng){const m=S.maps.m4;GC=[lat,lng];$('#gl').value=lat.toFixed(6)+', '+lng.toFixed(6);GK&&m.removeLayer(GK);GK=L.circle(GC,{radius:+$('#gr').value,color:'#22D3EE'}).addTo(m)}
function geofence(){const m=mk('m4');if(!m.bound){m.on('click',e=>setCenter(e.latlng.lat,e.latlng.lng));m.bound=1}m.g.clearLayers();
 S.zones.filter(z=>z.device_id===S.cur).forEach(z=>L.circle([z.latitude,z.longitude],{radius:z.radius_meters,color:'#0891B2'}).addTo(m.g));
 $('#gz').innerHTML=S.zones.filter(z=>z.device_id===S.cur).map(z=>`<div class="row"><a href="#" data-z="${z.id}">${esc(z.name)} (${z.radius_meters} m)</a><button class="btn sm danger" data-dz="${z.id}">Delete</button></div>`).join('')||'<p>No zones for this device. Click the map to set a center.</p>'}
async function deleteGeofenceZone(id){if(!confirm('Delete this zone?'))return;const{error}=await db.from('geofences').delete().eq('id',id);if(error)return toast(error.message);log('DELETE_ZONE',id,'');await refresh(true)}window.deleteGeofenceZone=deleteGeofenceZone;
function zoneReport(id){const z=S.zones.find(x=>x.id==id);if(!z)return;const m=S.maps.m4;m.setView([z.latitude,z.longitude],15);
 const al=S.alerts.filter(a=>a.zone_name===z.name&&a.device_id===z.device_id).slice(0,15),ins=rowsOf(z.device_id).filter(r=>hv(r,z)<=z.radius_meters).slice(0,15);
 $('#ga').innerHTML=`<h3>${esc(z.name)} activity</h3>`+(al.map(a=>`<p>${a.event_type==='ENTERED'?'🟢':'🔴'} ${a.event_type} · ${fmt(new Date(a.created_at))}</p>`).join('')||'<p>No enter/exit alerts yet.</p>')+`<h3>Inside zone (${ins.length})</h3>`+ins.map(r=>`<p>${fmt(r.recorded_at)} · <a target="_blank" rel="noopener" href="${gm(r.latitude,r.longitude)}">map</a></p>`).join('')}

/* visits */
function findStops(rs,rad,min){const o=[];let i=0;while(i<rs.length){const a=rs[i];let j=i+1;while(j<rs.length&&hv(a,rs[j])<=rad)j++;const dur=(rs[j-1].recorded_at-a.recorded_at)/6e4;if(j-i>1&&dur>=min){const c=rs.slice(i,j);o.push({lat:c.reduce((s,x)=>s+x.latitude,0)/c.length,lng:c.reduce((s,x)=>s+x.longitude,0)/c.length,arr:a.recorded_at,dep:rs[j-1].recorded_at,dur});i=j}else i++}return o}
let VS=[];
function visits(){const d=cur();if(!d){$('#vc').innerHTML='';return}
 const ig=new Set(S.ign.filter(x=>x.device_id===d.device_id).map(x=>x.stop_signature));
 VS=findStops(asc(d.device_id),S.set.stop_radius_m,S.set.stop_min_duration_min).map(s=>({...s,sig:d.device_id+'|'+s.arr,key:s.lat.toFixed(4)+','+s.lng.toFixed(4)})).filter(s=>!ig.has(s.sig));
 const seen={};VS.forEach(s=>{s.rep=seen[s.key]?1:0;seen[s.key]=1;s.pl=S.places.find(p=>p.device_id===d.device_id&&p.place_key===s.key)});
 const tot=VS.reduce((a,s)=>a+s.dur,0),uq=Object.keys(seen).length;
 $('#vk').innerHTML=kpi('Total stops',VS.length)+kpi('Total stay',Math.floor(tot/60)+'h '+Math.round(tot%60)+'m')+kpi('Unique places',uq)+kpi('Repeat visits',VS.filter(s=>s.rep).length);
 const by={};VS.slice().reverse().forEach(s=>(by[day(s.arr)]=by[day(s.arr)]||[]).push(s));
 $('#vc').innerHTML=Object.entries(by).map(([k,v])=>`<h3>${k}</h3>`+v.map(s=>`<div class="visit"><b>${s.pl?.is_bookmarked?'★ ':''}${esc(s.pl?.custom_name||'Unnamed place')} <span class="tag">${s.rep?'Repeat':'First'}</span>${s.pl?`<span class="tag">${esc(s.pl.category||'Other')}</span>`:''}</b>
 <span>${fmt(s.arr)} → ${fmt(s.dep)} · ${Math.round(s.dur)} min</span><span>${esc(s.pl?.notes||'')}</span>
 <span><a target="_blank" rel="noopener" href="${gm(s.lat,s.lng)}">${num(s.lat,5)}, ${num(s.lng,5)}</a></span>
 <span class="tools"><button class="btn sm" data-ve="${s.sig}">Edit</button><button class="btn sm" data-vb="${s.sig}">Bookmark</button><button class="btn sm danger" data-vi="${s.sig}">Ignore</button></span></div>`).join('')).join('')||'<p>No stops found yet (needs a device to stay within '+S.set.stop_radius_m+' m for '+S.set.stop_min_duration_min+'+ min).</p>'}
async function savePlace(s,ch){const d=S.cur,p=s.pl||{},row={device_id:d,place_key:s.key,custom_name:p.custom_name||'',category:p.category||'Other',notes:p.notes||'',is_bookmarked:!!p.is_bookmarked,latitude:s.lat,longitude:s.lng,updated_at:new Date().toISOString(),...ch};
 const{error}=p.id?await db.from('visit_places').update(row).eq('id',p.id):await db.from('visit_places').insert(row);if(error)return toast(error.message);log('PLACE_UPDATE',s.key,'');await refresh(true)}

/* reports */
const CH={};
function chart(id,cfg){CH[id]&&CH[id].destroy();CH[id]=new Chart($('#'+id),cfg)}
async function reports(){const days=+$('#rd').value,f=Date.now()-days*864e5,rs=S.rows.filter(r=>r.recorded_at>=f&&(!S.cur||r.device_id===S.cur)),all=S.rows.filter(r=>r.recorded_at>=f);
 const al=S.alerts.filter(a=>new Date(a.created_at)>=f),on=S.devs.filter(online).length;
 $('#rk').innerHTML=kpi('Records',rs.length)+kpi('Distance',num(dist(rs.slice().sort((a,b)=>a.recorded_at-b.recorded_at)),1)+' km')+kpi('Geofence events',al.length)+kpi('Online devices',on+' / '+S.devs.length);
 const dd={};rs.forEach(r=>dd[day(r.recorded_at)]=(dd[day(r.recorded_at)]||0)+1);const ks=Object.keys(dd).sort();
 chart('c1',{type:'line',data:{labels:ks,datasets:[{label:'GPS records',data:ks.map(k=>dd[k]),borderColor:'#0891B2',backgroundColor:'#0891B233',fill:true,tension:.3}]}});
 const dv={};all.forEach(r=>dv[r.device_name||r.device_id]=(dv[r.device_name||r.device_id]||0)+1);
 chart('c2',{type:'bar',data:{labels:Object.keys(dv),datasets:[{label:'Records',data:Object.values(dv),backgroundColor:'#0891B2'}]}});
 chart('c3',{type:'doughnut',data:{labels:['Online','Offline'],datasets:[{data:[on,S.devs.length-on],backgroundColor:['#0891B2','#cbd5e1']}]}});
 const ad={};al.forEach(a=>{const k=day(new Date(a.created_at));ad[k]=ad[k]||{ENTERED:0,EXITED:0};ad[k][a.event_type]++});const ak=Object.keys(ad).sort();
 chart('c4',{type:'bar',data:{labels:ak,datasets:['ENTERED','EXITED'].map((t,i)=>({label:t,data:ak.map(k=>ad[k][t]),backgroundColor:i?'#94a3b8':'#0891B2'}))}});
 const{data}=await db.from('visit_audit_logs').select('*').order('created_at',{ascending:false}).limit(30);
 $('#au').innerHTML='<tr><th>Time</th><th>Admin</th><th>Action</th><th>Target</th></tr>'+(data||[]).map(a=>`<tr><td>${fmt(new Date(a.created_at))}</td><td>${esc(a.admin_email)}</td><td>${esc(a.action_type)}</td><td>${esc(a.target_ref)}</td></tr>`).join('')}

/* sync, notify */
function sync(){$('#st').innerHTML='<tr><th>Device</th><th>Status</th><th>Last sync</th><th>Records</th><th>Battery</th></tr>'+S.devs.map(d=>`<tr><td>${esc(d.device_name||d.device_id)}</td><td class="${online(d)?'on-dot':'off-dot'}">${online(d)?'● Online':'● Offline'}</td><td>${fmt(d.recorded_at)} (${ago(d.recorded_at)})</td><td>${rowsOf(d.device_id).length}</td><td>${d.battery_percent??'–'}%</td></tr>`).join('')}
function notify(){$('#nl').innerHTML=S.alerts.map(a=>`<div class="row" style="opacity:${a.is_read?.55:1}"><span>${a.event_type==='ENTERED'?'🟢':'🔴'} <b>${esc(a.zone_name)}</b> ${a.event_type} · ${fmt(new Date(a.created_at))} · <a target="_blank" rel="noopener" href="${gm(a.latitude,a.longitude)}">map</a></span><span>${a.is_read?'':`<button class="btn sm" data-ar="${a.id}">Mark read</button> `}<button class="btn sm danger" data-ad="${a.id}">Delete</button></span></div>`).join('')||'<p>No alerts yet.</p>'}

/* auth */
async function logoutAdmin(){await db.auth.signOut();location.reload()}window.logoutAdmin=logoutAdmin;
async function start(user){S.user=user.email;$('#login').hidden=true;$('#app').hidden=false;$('#who').textContent=user.email;
 $('#side').innerHTML=TABS.map(([k,l])=>`<a data-t="${k}">${l}</a>`).join('');
 try{await loadSettings();await loadAll()}catch(e){toast('Load failed: '+e.message)}switchTab('overview');
 const idle=()=>{clearTimeout(S.idle);S.idle=setTimeout(logoutAdmin,3e5)};['click','keydown','mousemove','touchstart'].forEach(e=>addEventListener(e,idle,{passive:true}));idle();
 setInterval(()=>$('#clock').textContent='Dhaka '+new Date().toLocaleTimeString('en-GB',{timeZone:'Asia/Dhaka',hour12:false}),1000)}

/* bindings */
document.addEventListener('DOMContentLoaded',async()=>{
 $('#lf').addEventListener('submit',async e=>{e.preventDefault();$('#lerr').textContent='';const{data,error}=await db.auth.signInWithPassword({email:$('#em').value.trim(),password:$('#pw').value});
  if(error)return $('#lerr').textContent=error.message;if(data.user.email!==ADMIN){await db.auth.signOut();return $('#lerr').textContent='This account is not authorized.'}start(data.user)});
 $('#side').addEventListener('click',e=>{const a=e.target.closest('a');a&&switchTab(a.dataset.t)});
 $('#burger').onclick=()=>$('#side').classList.toggle('open');$('#bell').onclick=()=>switchTab('notify');
 $('#dev').onchange=e=>{S.cur=e.target.value;Object.values(S.maps).forEach(m=>m.done=0);renderTab()};
 $('#refresh').onclick=()=>refresh();
 $('#q').addEventListener('keydown',e=>{if(e.key!=='Enter')return;const v=e.target.value.trim(),ll=v.match(/^(-?\d+(\.\d+)?)\s*,\s*(-?\d+(\.\d+)?)$/);
  if(ll){switchTab('live');S.maps.m2.setView([+ll[1],+ll[3]],16);L.marker([+ll[1],+ll[3]]).addTo(S.maps.m2.g)}else{const d=S.devs.find(d=>(d.device_name||'').toLowerCase().includes(v.toLowerCase())||d.device_id.toLowerCase()===v.toLowerCase());d?($('#dev').value=S.cur=d.device_id,renderTab()):toast('No match')}});
 $$('[data-live]').forEach(b=>b.onclick=()=>goLive(b.dataset.live));
 $('#fs').onclick=()=>{const m=$('#m2');m.classList.toggle('full');setTimeout(()=>S.maps.m2.invalidateSize(),100)};
 addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#m2').classList.contains('full'))$('#fs').click()});
 $('#trk').onchange=()=>setCtrl();$('#mode').onchange=()=>setCtrl();$('#ping').onclick=()=>setCtrl({force_ping:true});
 $('#del').onclick=async()=>{const d=cur();if(!d||!confirm('Delete '+(d.device_name||d.device_id)+' and all its location data? This cannot be undone.'))return;
  await db.from('device_locations').delete().eq('device_id',d.device_id);await db.from('device_controls').delete().eq('device_id',d.device_id);log('DELETE_DEVICE',d.device_id,'');await refresh(true)};
 $('#rr').onchange=()=>{const c=$('#rr').value==='c';$('#rf').hidden=$('#rt').hidden=!c;route()};$('#rf').onchange=$('#rt').onchange=route;
 $('#pp').onclick=play;$('#rp').onclick=()=>{stop();show(0);play()};$('#sl').oninput=e=>show(+e.target.value);$('#sp').onchange=()=>{if(PB.t){stop();play()}};
 ['#hs','#hp','#hm','#ho','#hz'].forEach(s=>$(s).addEventListener('input',()=>{HP=1;history()}));
 $('#hx').onclick=()=>{$('#hs').value='';$('#hp').value='0';$('#hm').value='';$('#ho').value='d';HP=1;history()};
 $('#hpv').onclick=()=>{HP=Math.max(1,HP-1);history()};$('#hnx').onclick=()=>{HP++;history()};
 $('#hc').onclick=()=>csv('location-history.csv',['time','device','lat','lng','speed_kmh','accuracy_m','movement','battery'],HR.map(r=>[new Date(r.recorded_at).toISOString(),r.device_name,r.latitude,r.longitude,r.speed_kmh,r.accuracy_meters,r.movement_type,r.battery_percent]));
 $('#gr').onchange=()=>GK&&GK.setRadius(+$('#gr').value);
 $('#gl').onchange=()=>{const m=$('#gl').value.match(/(-?\d+(\.\d+)?)\s*,\s*(-?\d+(\.\d+)?)/);if(m){setCenter(+m[1],+m[3]);S.maps.m4.setView(GC,15)}};
 $('#gb').onclick=async()=>{const q=$('#gs').value.trim();if(!q)return;try{const j=await (await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q='+encodeURIComponent(q))).json();j[0]?(setCenter(+j[0].lat,+j[0].lon),S.maps.m4.setView(GC,15)):toast('Place not found')}catch{toast('Search failed')}};
 $('#gsv').onclick=async()=>{if(!GC||!S.cur||!$('#gn').value.trim())return toast('Pick a spot, enter a name');const{error}=await db.from('geofences').insert({device_id:S.cur,name:$('#gn').value.trim(),latitude:GC[0],longitude:GC[1],radius_meters:+$('#gr').value,notify_enter:true,notify_exit:true});if(error)return toast(error.message);log('ADD_ZONE',$('#gn').value,'');$('#gn').value='';await refresh(true)};
 $('#gz').addEventListener('click',e=>{const a=e.target.closest('[data-z]'),b=e.target.closest('[data-dz]');if(a){e.preventDefault();zoneReport(a.dataset.z)}if(b)deleteGeofenceZone(b.dataset.dz)});
 $('#vc').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const sig=b.dataset.ve||b.dataset.vb||b.dataset.vi,s=VS.find(x=>x.sig===sig);if(!s)return;
  if(b.dataset.vi){await db.from('ignored_stops').insert({device_id:S.cur,stop_signature:sig});log('IGNORE_STOP',sig,'');return refresh(true)}
  if(b.dataset.vb)return savePlace(s,{is_bookmarked:!s.pl?.is_bookmarked});
  const n=prompt('Place name',s.pl?.custom_name||'');if(n===null)return;const c=prompt('Category: Home, Office, School, Hospital, Restaurant, Shopping, Other',s.pl?.category||'Other');const no=prompt('Notes',s.pl?.notes||'');savePlace(s,{custom_name:n,category:c||'Other',notes:no||''})});
 $('#vx').onclick=()=>csv('visits.csv',['arrival','departure','minutes','lat','lng','place'],VS.map(s=>[fmt(s.arr),fmt(s.dep),Math.round(s.dur),s.lat,s.lng,s.pl?.custom_name||'']));
 $('#rd').onchange=reports;$('#rx').onclick=()=>csv('report.csv',['day','records'],Object.entries(S.rows.filter(r=>r.recorded_at>Date.now()-$('#rd').value*864e5).reduce((o,r)=>(o[day(r.recorded_at)]=(o[day(r.recorded_at)]||0)+1,o),{})));
 $('#nl').addEventListener('click',async e=>{const r=e.target.closest('[data-ar]'),d=e.target.closest('[data-ad]');if(r)await db.from('geofence_alerts').update({is_read:true}).eq('id',r.dataset.ar);if(d)await db.from('geofence_alerts').delete().eq('id',d.dataset.ad);(r||d)&&refresh(true)});
 $('#mar').onclick=async()=>{await db.from('geofence_alerts').update({is_read:true}).eq('is_read',false);refresh(true)};
 $('#sf').addEventListener('submit',async e=>{e.preventDefault();const v={admin_email:S.user,auto_refresh_sec:+$('#s1').value,offline_threshold_min:+$('#s2').value,stop_radius_m:+$('#s3').value,stop_min_duration_min:+$('#s4').value,updated_at:new Date().toISOString()};const{error}=await db.from('crm_settings').upsert(v);if(error)return toast(error.message);Object.assign(S.set,v);loadSettings();toast('Settings saved')});
 $('#dnb').onclick=async()=>{const{error}=await db.from('crm_settings').upsert({admin_email:S.user,display_name:$('#dn').value,updated_at:new Date().toISOString()});toast(error?error.message:'Name updated')};
 $('#npb').onclick=async()=>{const{error}=await db.auth.updateUser({password:$('#np').value});toast(error?error.message:'Password changed');$('#np').value=''};
 $('#out').onclick=logoutAdmin;
 const{data}=await db.auth.getSession();if(data.session&&data.session.user.email===ADMIN)start(data.session.user)});
})();
