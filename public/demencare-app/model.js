/* Local fictional demo model. No external services or biometric processing. */
window.DemenCareModel = (function makeModel(){
 const uid=()=>Math.random().toString(36).slice(2,11)+Date.now().toString(36);
 const iso=(n=Date.now())=>new Date(n).toISOString();
 const formatters=new Map();
 const local=(n,tz)=>{if(!formatters.has(tz))formatters.set(tz,new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23",weekday:"short"}));const p=Object.fromEntries(formatters.get(tz).formatToParts(n).map(v=>[v.type,v.value]));return {date:p.year+"-"+p.month+"-"+p.day,time:p.hour+":"+p.minute,day:p.weekday}};
 const due=(r,n)=>{const l=local(n,r.timezone);return r.enabled&&r.time===l.time&&(r.repeat==="Every day"||r.repeat==="Once"&&r.date===l.date||r.repeat==="Weekdays"&&!["Sat","Sun"].includes(l.day)||r.repeat==="Weekends"&&["Sat","Sun"].includes(l.day)||r.repeat==="Selected days"&&r.days.includes(l.day))};
 function next(r,n=Date.now()){
   if(!r.enabled)return null;
   const offset={"Asia/Kuala_Lumpur":"+08:00","Asia/Singapore":"+08:00","UTC":"+00:00"}[r.timezone];if(!offset)return null;
   const start=Date.parse(local(n,r.timezone).date+"T12:00:00Z");
   for(let d=0;d<=7;d++){const day=new Date(start+d*86400000).toISOString().slice(0,10),candidate=Date.parse(day+"T"+r.time+":00"+offset);if(candidate>n&&due(r,candidate))return candidate}return null;
 }
 const approved=(s,id)=>s.contacts.find(c=>c.id===id&&c.authorised);
 function seed(n=Date.now()){
   const timezone="Asia/Kuala_Lumpur",today=local(n,timezone).date,now=iso(n);
   return {version:3,profile:{id:"demo-mary",name:"Mary",timezone,language:"en-MY",textSize:"Large",speech:false,speed:.85,volume:.8,promptMode:"Visual only",snooze:5,followup:false,followupMinutes:5,preferred:"sarah",faceEnabled:false},contacts:[{id:"sarah",name:"Sarah",relationship:"daughter",route:"Demo caregiver",authorised:true,intro:"Sarah is your daughter."},{id:"daniel",name:"Daniel",relationship:"son",route:"Demo caregiver",authorised:true,intro:"Daniel is your son."}],team:[{id:"owner",name:"Sarah",role:"Primary caregiver",allowed:true}],reminders:[["Morning medication","Medication","08:00"],["Breakfast","Meal","08:30"],["Lunch","Meal","12:30"],["Evening routine","Routine","20:00"]].map((a,i)=>({id:"r"+i,title:a[0],category:a[1],time:a[2],timezone,repeat:"Every day",days:[],date:today,mode:"Visual only",prompt:"",enabled:true,verified:a[1]==="Medication",createdBy:"Demo caregiver",updatedAt:now})),facts:[{id:"f1",topic:"daughter visit",value:"Sarah, your daughter, plans to visit at 6 PM today.",source:"Demo caregiver Sarah",approved:true,validUntil:new Date(today+"T23:59:59+08:00").toISOString(),updatedAt:now}],events:[],calls:[],faces:[],enrollments:[],device:{paired:false,online:false,lastSync:null,cacheUntil:null,cache:[],pair:null,pending:true}};
 }
 function validateReminder(r){
   if(!r.title.trim()||!["Medication","Meal","Routine","Appointment","Other"].includes(r.category)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time))throw Error("Enter a valid title, category and time.");
   try{local(Date.now(),r.timezone)}catch{throw Error("Select a valid time zone.")}
   if(!["Every day","Once","Weekdays","Weekends","Selected days"].includes(r.repeat))throw Error("Choose a recurrence.");
   if(r.repeat==="Once"&&(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||r.date<local(Date.now(),r.timezone).date))throw Error("Choose today or a future date.");
   if(r.repeat==="Selected days"&&!r.days.length)throw Error("Choose at least one day.");
   if(r.category==="Medication"&&!r.verified)throw Error("Confirm the existing care instructions before saving a medication reminder.");
   if(!["Visual only","Visual + spoken","Visual + sound","Spoken only"].includes(r.mode))throw Error("Choose a prompt style.");
   return r;
 }
 function lookup(s,topic,n=Date.now()){
   const matches=s.facts.filter(f=>f.approved&&f.topic.trim().toLowerCase()===String(topic).trim().toLowerCase());
   const current=matches.filter(f=>Date.parse(f.validUntil)>n);
   if(!matches.length)return {status:"Unavailable",answer:"I do not have confirmed information. You can ask someone you trust."};
   if(!current.length)return {status:"Stale",answer:"That information may be outdated. Please check with your caregiver."};
   if(new Set(current.map(f=>f.value)).size>1)return {status:"Conflicting",answer:"I have conflicting information. Please check with your caregiver."};
   return {status:"Confirmed",answer:current[0].value,source:current[0].source,updatedAt:current[0].updatedAt};
 }
 function issuePair(s,n=Date.now()){s.device.pair={code:String(100000+Math.floor(Math.random()*900000)),expires:n+300000};return s.device.pair}
 function pair(s,code,n=Date.now()){const p=s.device.pair;if(!p||n>=p.expires||code!==p.code)throw Error("Invalid or expired demo pairing code.");s.device.pair=null;s.device.paired=true;s.device.online=true;sync(s,n)}
 function sync(s,n=Date.now()){if(!s.device.paired||!s.device.online)throw Error("The simulated device is offline or not paired.");s.device.cache=JSON.parse(JSON.stringify(s.reminders));s.device.lastSync=iso(n);s.device.cacheUntil=iso(n+48*3600000);s.device.pending=false;for(const e of s.events){if(!e.syncedAt)e.syncedAt=iso(n)}}
 function changed(s,n=Date.now()){s.device.pending=true;if(s.device.paired&&s.device.online)sync(s,n)}
 function prompt(r){return r.category==="Medication"?"It is time for your scheduled medication reminder.":r.prompt||"It is time for "+r.title.toLowerCase()+"."}
 function addEvent(s,r,n=Date.now(),sample=false){const key=sample?"sample:"+uid():r.id+"@"+Math.floor(n/60000);if(s.events.some(e=>e.id===key))return false;s.events.unshift({id:key,reminderId:r.id,title:r.title,category:r.category,prompt:prompt(r),mode:r.mode,status:"Due",scheduledAt:iso(Math.floor(n/60000)*60000),triggeredAt:null,responseAt:null,snoozedUntil:null,syncedAt:null,sample,followup:false});return true}
 function tick(s,n=Date.now()){
   let dirty=false;
   if(s.device.paired&&Date.parse(s.device.cacheUntil)>n)for(const r of s.device.cache)if(due(r,n))dirty=addEvent(s,r,n)||dirty;
   for(const e of s.events){
     if(e.status==="Postponed"&&Date.parse(e.snoozedUntil)<=n){e.status="Due";e.triggeredAt=null;e.syncedAt=null;dirty=true}
     if(e.status==="Displayed"&&n-Date.parse(e.triggeredAt)>=s.profile.followupMinutes*60000){e.status="No response";e.responseAt=iso(n);e.syncedAt=null;e.followup=s.profile.followup;dirty=true}
   }
   if(dirty&&s.device.paired&&s.device.online)sync(s,n);return dirty;
 }
 function display(s,e,n=Date.now()){if(e.status!=="Due")return false;e.status="Displayed";e.triggeredAt=iso(n);e.syncedAt=null;if(s.device.paired&&s.device.online)sync(s,n);return true}
 function respond(s,id,status,n=Date.now()){const e=s.events.find(x=>x.id===id);if(!e||e.status!=="Displayed"||!["Acknowledged","Postponed","Help requested"].includes(status))throw Error("No active reminder.");e.status=status;e.responseAt=iso(n);e.snoozedUntil=status==="Postponed"?iso(n+s.profile.snooze*60000):null;e.syncedAt=null;if(s.device.paired&&s.device.online)sync(s,n);return e}
 function enroll(s,id,consent,n=Date.now()){if(!approved(s,id)||!consent)throw Error("An authorised contact and voluntary demo consent are required.");if(s.enrollments.some(e=>e.contactId===id&&!e.revokedAt))throw Error("Already enrolled.");s.enrollments.push({id:uid(),contactId:id,consent:"Demo consent recorded",enrolledAt:iso(n),revokedAt:null,templateRef:"synthetic-fixture-only"})}
 function revoke(s,id,n=Date.now()){for(const e of s.enrollments)if(e.contactId===id&&!e.revokedAt){e.revokedAt=iso(n);e.templateRef=null;e.consent="Withdrawn"}}
 function face(s,scenario,n=Date.now()){
   if(!s.profile.faceEnabled)throw Error("Familiar Face Assist is off.");
   const candidate=scenario.startsWith("match:")?scenario.slice(6):null,contact=candidate&&approved(s,candidate),active=contact&&s.enrollments.some(e=>e.contactId===candidate&&!e.revokedAt);
   const result=active?"Possible match":scenario==="poor"?"Poor quality":scenario==="ambiguous"?"Ambiguous":scenario==="multiple"?"Multiple faces":"Unknown";
   const event={id:uid(),requestedAt:iso(n),status:result,contactId:active?candidate:null,modelVersion:"Synthetic UI fixture",imageDeletedAt:null,rawImage:"No image captured"};
   s.faces.unshift(event);
   return {result,answer:active?"This may be "+contact.name+", your "+contact.relationship+". "+contact.intro:"I can’t identify this person. Please ask them to introduce themselves."};
 }
 return {uid,iso,local,due,next,seed,validateReminder,lookup,issuePair,pair,sync,changed,addEvent,tick,display,respond,approved,enroll,revoke,face};
})();
