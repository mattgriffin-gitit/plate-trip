const base='https://vzbphmytwmelhkzarint.supabase.co', pub='sb_publishable_ltEMQupbhgK3jadJiDl-Eg_5oZQ_61Y';
let session=JSON.parse(localStorage.getItem('pt-session')||'null'), shared=JSON.parse(localStorage.getItem('pt-shared')||'null'), queue=JSON.parse(localStorage.getItem('pt-queue')||'[]'), busy=false;
const status=t=>$('syncstatus').textContent=t;
let closing=false;
function offlineStatus(){status(session ? `Offline · ${queue.length} pending` : 'Local mode');}
window.addEventListener('offline',offlineStatus);
async function closeSharedTrip(){
 if(closing||busy||!shared||!navigator.onLine)return alert('Connect to the internet and wait for synchronization first.');
 if(!confirm('End this shared trip? Late offline sightings will still count toward this trip.'))return;
 closing=true; $('end').disabled=true;
 try{
   await sync();
   if(queue.length||!lastSyncOK)throw Error('Pending changes must sync first.');
   const id=state.active.id;
   await request('/rest/v1/rpc/plate_end_trip','POST',{p_trip:id});
   await sync();
   if(!lastSyncOK)throw Error('Trip may have closed; reconnect to verify.');
   $('history').click();
 }catch(e){alert(e.message)}finally{closing=false;$('end').disabled=false}
}
let lastSyncOK=false;
function persist(){localStorage.setItem('pt-shared',JSON.stringify(shared));localStorage.setItem('pt-queue',JSON.stringify(queue));}
async function request(path,method='GET',body,extra={}){let r=await fetch(base+path,{method,headers:{apikey:pub,Authorization:'Bearer '+(session?.access_token||pub),'Content-Type':'application/json',...extra},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw Error(await r.text());const text=await r.text();return text.trim()?JSON.parse(text):null}
async function refresh(){if(session && session.expires_at<Date.now()/1000+60){session=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:session.refresh_token});session.expires_at=Date.now()/1000+session.expires_in;localStorage.setItem('pt-session',JSON.stringify(session))}}
const rest=(p,m,b,h)=>request('/rest/v1/'+p,m,b,h);
function enqueue(op){queue.push(op);persist();sync()}
async function sync(){if(!session||busy)return;if(!navigator.onLine){offlineStatus();return}busy=true;lastSyncOK=false;status('Syncing…');try{await refresh();while(queue.length){let o=queue[0];if(o.kind==='add'){await rest('plate_sightings?on_conflict=trip_id,jurisdiction','POST',o.row,{Prefer:'resolution=ignore-duplicates,return=minimal'});await rest('plate_sightings?trip_id=eq.'+o.row.trip_id+'&jurisdiction=eq.'+encodeURIComponent(o.row.jurisdiction)+'&removed=eq.true','PATCH',{...o.row,removed:false},{Prefer:'return=minimal'});}else if(o.kind==='remove'){await rest('plate_sightings?trip_id=eq.'+o.id+'&jurisdiction=eq.'+encodeURIComponent(o.name)+'&updated_at=eq.'+encodeURIComponent(o.version),'PATCH',{removed:true,updated_at:new Date().toISOString()},{Prefer:'return=minimal'});}else if(o.kind==='name'){await rest('plate_trips?id=eq.'+o.id+'&ended_at=is.null','PATCH',{name:o.name},{Prefer:'return=minimal'});}queue.shift();persist()}
let trips=await rest('plate_trips?select=*&order=started_at.asc'), rows=await rest('plate_sightings?select=*&removed=eq.false');if(queue.length){status('Sync pending · '+queue.length);return}let convert=t=>({id:t.id,name:t.name,start:t.started_at,end:t.ended_at,seen:Object.fromEntries(rows.filter(r=>r.trip_id===t.id).map(r=>[r.jurisdiction,{location:r.location,date:r.spotted_at.slice(0,10),points:r.points,note:r.notes,version:r.updated_at}]))});let active=trips.find(t=>!t.ended_at);if(!active)throw Error('No active trip. Contact administrator.');shared={location:state.location,active:convert(active),history:trips.filter(t=>t.ended_at).map(convert)};state=shared;persist();render();lastSyncOK=true;status('Shared · synced');if(!$('past').hidden)$('history').click();}catch(e){status('Sync pending: '+e.message.slice(0,160))}finally{busy=false}}
$('signin').onclick=async()=>{try{session=await request('/auth/v1/token?grant_type=password','POST',{email:$('email').value.trim(),password:$('password').value});session.expires_at=Date.now()/1000+session.expires_in;localStorage.setItem('pt-session',JSON.stringify(session));$('password').value='';$('login').hidden=true;$('signout').hidden=false;await sync()}catch(e){status('Sign-in failed: '+e.message.slice(0,120))}};
$('signout').onclick=()=>{if(queue.length)return alert('Sync pending changes before signing out.');localStorage.removeItem('pt-session');localStorage.removeItem('pt-shared');location.reload()};
if(session){$('login').hidden=true;if(shared){state=shared;render()}sync()}else{$('signout').hidden=true}
window.addEventListener('online',sync);setInterval(sync,10000);
