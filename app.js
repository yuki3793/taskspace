// $ selects one element; $$ selects a collection. Use $$ for every .forEach binding.
const { one: $, all: $$ } = window.TaskspaceDOM;

let activeStorageScope=sessionStorage.getItem('ts_auth_scope')||'guest';
const scopedStorageKey=key=>'taskspace:'+activeStorageScope+':'+key;
const read = (key, fallback) => { try { const scoped=localStorage.getItem(scopedStorageKey(key));const legacy=activeStorageScope==='guest'?localStorage.getItem(key):null;return JSON.parse(scoped??legacy)??fallback; } catch { return fallback; } };
const write = (key, value) => localStorage.setItem(scopedStorageKey(key), JSON.stringify(value));
let authUser=null;
const {todayISO,dateISO,formatDate,parseDisplayDate,validClock,shiftDate}=window.TaskspaceDate;
const formatDateValue=value=>{
 const raw=String(value??'');
 const iso=raw.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
 if(iso)return formatDate(iso);
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'':String(date.getDate()).padStart(2,'0')+'/'+String(date.getMonth()+1).padStart(2,'0')+'/'+String(date.getFullYear()).slice(-2);
};

document.addEventListener('input',event=>{const input=event.target;if(input.matches('[data-date-entry]')){const d=input.value.replace(/\D/g,'').slice(0,6);input.value=d.length>4?d.slice(0,2)+'/'+d.slice(2,4)+'/'+d.slice(4):d.length>2?d.slice(0,2)+'/'+d.slice(2):d;if(input.closest('#taskForm'))updateTaskDateHint();}else if(input.matches('[data-clock-entry]')){const t=input.value.replace(/\D/g,'').slice(0,4);input.value=t.length>2?t.slice(0,2)+':'+t.slice(2):t;}});

// Add native browser date/time popups while keeping the displayed input format.
function attachNativePicker(input){
 if(input.closest('.picker-control'))return;
 const isDate=input.matches('[data-date-entry]');
 const isTime=input.matches('[data-clock-entry]');
 if(!isDate&&!isTime)return;

 const wrapper=document.createElement('div');
 wrapper.className='picker-control';
 input.parentNode.insertBefore(wrapper,input);
 wrapper.appendChild(input);

 const button=document.createElement('button');
 button.type='button';
 button.className='picker-trigger';
 button.setAttribute('aria-label',isDate?'เปิดปฏิทิน':'เปิดตัวเลือกเวลา');
 button.title=isDate?'เลือกวันที่':'เลือกเวลา';
 button.innerHTML=isDate
  ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>'
  : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

 if(isDate){
  const native=document.createElement('input');
  native.type='date';
  native.className='native-picker-input';
  native.tabIndex=-1;
  native.setAttribute('aria-hidden','true');
  native.setAttribute('aria-label','เลือกวันที่');
  button.addEventListener('click',()=>{
   native.value=parseDisplayDate(input.value)||'';
   try{
    if(typeof native.showPicker==='function')native.showPicker();
    else{native.focus();native.click();}
   }catch(error){native.focus();native.click();}
  });
  native.addEventListener('change',()=>{
   if(!native.value)return;
   input.value=formatDate(native.value);
   input.dispatchEvent(new Event('input',{bubbles:true}));
   input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  wrapper.append(native,button);
  return;
 }

 // Explicit 24-hour selectors avoid OS/browser locale switching to AM/PM.
 const panel=document.createElement('div');
 panel.className='time-picker-panel';
 panel.hidden=true;
 panel.setAttribute('role','group');
 panel.setAttribute('aria-label','เลือกเวลาแบบ 24 ชั่วโมง');

 const hourLabel=document.createElement('label');
 hourLabel.textContent='ชั่วโมง';
 const hourSelect=document.createElement('select');
 hourSelect.setAttribute('aria-label','ชั่วโมง');
 for(let hour=0;hour<24;hour++){
  const option=document.createElement('option');
  option.value=String(hour).padStart(2,'0');
  option.textContent=option.value;
  hourSelect.append(option);
 }
 hourLabel.append(hourSelect);

 const minuteLabel=document.createElement('label');
 minuteLabel.textContent='นาที';
 const minuteSelect=document.createElement('select');
 minuteSelect.setAttribute('aria-label','นาที');
 for(let minute=0;minute<60;minute++){
  const option=document.createElement('option');
  option.value=String(minute).padStart(2,'0');
  option.textContent=option.value;
  minuteSelect.append(option);
 }
 minuteLabel.append(minuteSelect);

 const applyButton=document.createElement('button');
 applyButton.type='button';
 applyButton.className='btn small primary';
 applyButton.textContent='ใช้เวลานี้';
 applyButton.addEventListener('click',()=>{
  input.value=hourSelect.value+':'+minuteSelect.value;
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
  panel.hidden=true;
 });
 panel.append(hourLabel,minuteLabel,applyButton);

 button.addEventListener('click',()=>{
  const current=validClock(input.value)?input.value:'09:00';
  const [hour,minute]=current.split(':');
  hourSelect.value=hour;
  minuteSelect.value=minute;
  panel.hidden=!panel.hidden;
 });
 document.addEventListener('click',event=>{
  if(!wrapper.contains(event.target))panel.hidden=true;
 });
 wrapper.append(button,panel);
}
function scanForPickerInputs(root=document){
 if(root.matches?.('[data-date-entry], [data-clock-entry]'))attachNativePicker(root);
 root.querySelectorAll?.('[data-date-entry], [data-clock-entry]').forEach(attachNativePicker);
}
const pickerObserver=new MutationObserver(records=>{
 for(const record of records){
  record.addedNodes.forEach(node=>{
   if(node.nodeType===1)scanForPickerInputs(node);
  });
 }
});
pickerObserver.observe(document.documentElement,{childList:true,subtree:true});
scanForPickerInputs();

const demoProjectDefinitions=[
 {name:'Website redesign',desc:'ออกแบบและพัฒนาเว็บไซต์จัดการงาน'},
 {name:'Database assignment',desc:'ออกแบบฐานข้อมูลและเขียน SQL'},
 {name:'Personal study',desc:'รวบรวมงานและหัวข้อที่ต้องทบทวน'}
];
let projects=read('ts_projects',[]);
const legacyDemoProjectIds=new Set(projects.filter(p=>p.localSeed===true||demoProjectDefinitions.some(seed=>p.name===seed.name&&p.desc===seed.desc)).map(p=>Number(p.id)));
if(legacyDemoProjectIds.size){
 projects=projects.filter(p=>!legacyDemoProjectIds.has(Number(p.id)));
 write('ts_projects',projects);
}
let profile=read('ts_profile',{name:'ผู้ใช้งาน',email:'hello@example.com',photo:''});
let projectMembers=read('ts_project_members',[]);
let tasks=read('ts_tasks',[]);
if(legacyDemoProjectIds.size){
 tasks=tasks.filter(task=>!legacyDemoProjectIds.has(Number(task.projectId)));
 write('ts_tasks',tasks);
}
let notifications=read('ts_notifications',[]);
let dismissedNotificationIds=read('ts_dismissed_notifications',[]);
let dismissedCalendarReminderIds=read('ts_dismissed_calendar_reminders',[]);
let calendarReminders=[];
let calendarViewDate=new Date();
let calendarViewMode='month';
let calendarSelectedDate=todayISO();
let pendingProjectInvites=[];
let notificationRegistration=null;
let testNotificationInterval=null;

let taskPreferences=read('ts_task_preferences',{});
let recentColors=read('ts_recent_colors_'+String(profile.email||'').toLowerCase(),[]);
let themePreference=(()=>{const value=localStorage.getItem('taskspace_theme_preference')||read('ts_theme','dark');return ['dark','light','system'].includes(value)?value:'dark';})();
let viewDate=new Date();
let currentTaskId=null,selectedDay=todayISO();
const palette=['#E53935','#D81B60','#8E24AA','#5E35B1','#3949AB','#1E88E5','#039BE5','#00ACC1','#00897B','#43A047','#7CB342','#C0CA33','#FDD835','#FB8C00','#F4511E','#6D4C41'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials=n=>(n||'U').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const currentEmail=()=>String(profile.email||'').toLowerCase();
function avatarMarkup(name,photo,className='avatar-image'){const safePhoto=String(photo||'').trim();return safePhoto?`<img class="${className}" src="${esc(safePhoto)}" alt="รูปโปรไฟล์ ${esc(name||'ผู้ใช้')}" loading="lazy">`:esc(initials(name));}
function urlBase64ToUint8Array(value){const padding='='.repeat((4-value.length%4)%4);const base64=(value+padding).replace(/-/g,'+').replace(/_/g,'/');const raw=atob(base64);return Uint8Array.from([...raw].map(char=>char.charCodeAt(0)));}
async function callTaskspaceNotifications(payload){const {data,error}=await taskspaceSupabase.functions.invoke('taskspace-notifications',{body:payload});if(error)throw error;if(data?.error)throw new Error(data.error);return data;}
async function enableBrowserNotifications(){
 if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window)){showNotice('เบราว์เซอร์นี้ยังไม่รองรับ Web Push กรุณาใช้ Chrome, Chromium หรือ Firefox รุ่นปัจจุบัน');return false;}
 if(!window.isSecureContext){showNotice('การแจ้งเตือนต้องเปิดผ่าน HTTPS');return false;}
 let permission=Notification.permission;if(permission==='default')permission=await Notification.requestPermission();
 if(permission!=='granted'){showNotice(permission==='denied'?'สิทธิ์แจ้งเตือนถูกปิดอยู่ กรุณาเปิดสิทธิ์ให้ Taskspace ในการตั้งค่าเว็บไซต์และระบบปฏิบัติการ':'ยังไม่ได้อนุญาตการแจ้งเตือน');return false;}
 try{
  await navigator.serviceWorker.register('/sw.js',{scope:'/'});
  notificationRegistration=await navigator.serviceWorker.ready;
  if(!notificationRegistration?.active)throw new Error('Service Worker ยังไม่พร้อม กรุณารีเฟรชหน้าแล้วลองอีกครั้ง');
  if(!notificationRegistration.pushManager)throw new Error('เบราว์เซอร์นี้ไม่มี PushManager ในโปรไฟล์ปัจจุบัน');
  const {publicKey}=await callTaskspaceNotifications({action:'public_key'});if(!publicKey)throw new Error('ไม่พบ VAPID Public Key');
  let subscription=await notificationRegistration.pushManager.getSubscription();
  if(!subscription)subscription=await notificationRegistration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(publicKey)});
  await callTaskspaceNotifications({action:'subscribe',subscription:subscription.toJSON()});
  const prompt=document.getElementById('enableNotificationsBtn');if(prompt)prompt.remove();
  const status=document.getElementById('pushDeviceStatus');if(status)status.textContent='อุปกรณ์นี้ลงทะเบียนรับ Push แล้ว';
  showNotice('เปิด Push Notification บนอุปกรณ์นี้แล้ว');return true;
 }catch(error){
  console.error('Taskspace Push registration failed:',error);
  const name=String(error?.name||'');
  const reason=name==='AbortError'?'Push Service ของเบราว์เซอร์เชื่อมต่อไม่ได้ อาจเกิดจากเครือข่าย VPN/ไฟร์วอลล์ หรือ Chromium build ที่ไม่มีบริการ Push กรุณาลอง Chrome/Firefox รุ่นทางการและเครือข่ายอื่น':name==='NotAllowedError'?'เบราว์เซอร์หรือระบบปฏิบัติการปฏิเสธการแจ้งเตือน กรุณาอนุญาต Taskspace ในการตั้งค่าเว็บไซต์และระบบ':name==='NotSupportedError'?'เบราว์เซอร์หรือโปรไฟล์นี้ไม่รองรับ Push Subscription':String(error?.message||'ไม่ทราบสาเหตุ');
  showNotice('เปิด Push ไม่สำเร็จ: '+reason);return false;
 }
}
async function restoreGrantedPushSubscription(){
 if(!authUser||!('Notification' in window)||Notification.permission!=='granted'||!('serviceWorker' in navigator)||!('PushManager' in window))return false;
 try{
  await navigator.serviceWorker.register('/sw.js',{scope:'/'});
  notificationRegistration=await navigator.serviceWorker.ready;
  const subscription=await notificationRegistration.pushManager.getSubscription();
  if(!subscription)return false;
  await callTaskspaceNotifications({action:'subscribe',subscription:subscription.toJSON()});
  return true;
 }catch(error){console.warn('Existing Push subscription could not be restored:',error);return false;}
}
async function sendPushTestNotification(){
 try{
  const registration=await navigator.serviceWorker?.getRegistration('/');
  const subscription=await registration?.pushManager?.getSubscription();

  if(!subscription){
   showNotice('อุปกรณ์นี้ยังไม่ได้ลงทะเบียน Push — กด “เปิดการแจ้งเตือนบนอุปกรณ์นี้” ก่อน แล้วจึงทดสอบอีกครั้ง');
   await refreshPushDeviceStatus();
   return;
  }

  // Sync this browser's endpoint before testing so another device on the
  // same account cannot make this browser appear registered.
  await callTaskspaceNotifications({
   action:'subscribe',
   subscription:subscription.toJSON()
  });

  const result=await callTaskspaceNotifications({action:'send_test'});
  const sent=Number(result.sent||0);

  if(sent<1){
   throw new Error('เซิร์ฟเวอร์ยังส่ง Push ไปไม่ถึงอุปกรณ์ใด ตรวจสอบสิทธิ์แจ้งเตือนของเบราว์เซอร์และระบบปฏิบัติการ');
  }

  showNotice('ส่ง Push ทดสอบแล้ว — ส่งสำเร็จ '+sent+' อุปกรณ์');
 }catch(error){
  showNotice('ทดสอบ Push ไม่สำเร็จ: '+error.message);
 }
}
async function refreshPushDeviceStatus(){const status=document.getElementById('pushDeviceStatus');if(!status)return;if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window)){status.textContent='เบราว์เซอร์นี้ไม่รองรับ Web Push';return;}if(Notification.permission!=='granted'){status.textContent='ยังไม่ได้อนุญาตการแจ้งเตือนบนอุปกรณ์นี้';return;}try{const registration=await navigator.serviceWorker.getRegistration('/');const subscription=await registration?.pushManager?.getSubscription();const linuxHint=/Linux/i.test(navigator.userAgent)?' · ตรวจสอบ Settings > Notifications ของ Linux ว่าอนุญาต Chrome และปิด Do Not Disturb แล้ว':'';status.textContent=(subscription?'อุปกรณ์นี้ลงทะเบียนรับ Push แล้ว':'อุปกรณ์นี้ยังไม่ได้ลงทะเบียน Push')+linuxHint;}catch(error){status.textContent='ตรวจสอบสถานะ Push ไม่สำเร็จ: '+String(error?.message||error);}}
function showBrowserNotification(title,body,tag='taskspace-'+title){if(!('Notification' in window)||Notification.permission!=='granted')return;const options={body,icon:'/favicon.svg',badge:'/favicon.svg',tag,renotify:false};const show=registration=>registration?.showNotification?registration.showNotification(title,options):new Notification(title,options);if(notificationRegistration){show(notificationRegistration);return;}if('serviceWorker' in navigator){navigator.serviceWorker.getRegistration('/').then(registration=>registration?show(registration):new Notification(title,options)).catch(()=>new Notification(title,options));return;}new Notification(title,options);}
async function refreshPendingProjectInvites(silent=false){
 try{const data=await callProjectInvitations({action:'my_invitations'});const previous=new Set(pendingProjectInvites.map(inv=>inv.id));pendingProjectInvites=data.invitations||[];const added=pendingProjectInvites.filter(inv=>!previous.has(inv.id));if(added.length)await syncAppNotifications();const unread=notifications.filter(n=>!n.read&&(!n.userEmail||n.userEmail===currentEmail())&&!String(n.eventKey||'').startsWith('project-invite:')).length;const count=unread+pendingProjectInvites.length;const link=document.querySelector('.nav-notifications');if(link){let badge=link.querySelector('.notification-count');if(count&&!badge){badge=document.createElement('span');badge.className='notification-count';link.appendChild(badge);}if(badge){badge.textContent=count>99?'99+':String(count);badge.hidden=!count;}}if(document.body.dataset.page==='notifications'&&added.length)renderNotifications();}catch(error){console.warn('Pending invitation refresh failed:',error);}
}
async function uploadProfileAvatar(file){if(!file)return;if(!/^image\/(jpeg|png|webp|gif)$/.test(file.type))throw new Error('รองรับไฟล์ JPG, PNG, WEBP หรือ GIF เท่านั้น');if(file.size>5*1024*1024)throw new Error('รูปโปรไฟล์ต้องมีขนาดไม่เกิน 5 MB');const ext=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'})[file.type];const path=`${authUser.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;const {error:uploadError}=await taskspaceSupabase.storage.from('avatars').upload(path,file,{contentType:file.type,upsert:false,cacheControl:'3600'});if(uploadError)throw uploadError;const {data}=taskspaceSupabase.storage.from('avatars').getPublicUrl(path);const {error:updateError}=await taskspaceSupabase.from('profiles').update({avatar_url:data.publicUrl}).eq('id',authUser.id);if(updateError){await taskspaceSupabase.storage.from('avatars').remove([path]);throw updateError;}profile.photo=data.publicUrl;save();}
const myTaskPrefs=t=>taskPreferences[currentEmail()]?.[t.id]||{};
const taskColor=t=>myTaskPrefs(t).color||t.color||'#2878e5';
function setMyTaskPref(taskId,key,value){taskPreferences[currentEmail()]??={};taskPreferences[currentEmail()][taskId]??={};taskPreferences[currentEmail()][taskId][key]=value;write('ts_task_preferences',taskPreferences);}
async function persistTaskNotificationPreference(task,preference=myTaskPrefs(task)){if(!authUser||!task?.supabaseId)return;const pref=preference||{};if(pref.days==null&&pref.time==null&&pref.muted==null)return;const rawDays=pref.days;const reminderDays=rawDays==null||rawDays==='inherit'?null:rawDays==='none'?-1:Number(rawDays);const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone||'Asia/Bangkok';const reminderTime=validClock(pref.time)?pref.time:'09:00';const {error}=await taskspaceSupabase.from('task_notification_preferences').upsert({user_id:authUser.id,task_id:task.supabaseId,reminder_days:reminderDays,reminder_time:reminderTime,timezone,muted:Boolean(pref.muted),updated_at:new Date().toISOString()},{onConflict:'user_id,task_id'});if(error)throw error;}
async function syncTaskNotificationPreferences({uploadLegacy=true}={}){if(!authUser)return;const active=tasks.filter(task=>task.supabaseId&&!task.deletedAt);if(!active.length)return;const ids=active.map(task=>task.supabaseId);const {data,error}=await taskspaceSupabase.from('task_notification_preferences').select('task_id,reminder_days,reminder_time,timezone,muted').eq('user_id',authUser.id).in('task_id',ids);if(error)throw error;const remoteByTask=new Map((data||[]).map(row=>[row.task_id,row]));for(const task of active){const remote=remoteByTask.get(task.supabaseId);taskPreferences[currentEmail()]??={};const local=taskPreferences[currentEmail()][task.id]||{};if(remote)taskPreferences[currentEmail()][task.id]={...local,days:remote.reminder_days==null?'inherit':Number(remote.reminder_days)===-1?'none':String(remote.reminder_days),time:String(remote.reminder_time||'09:00').slice(0,5),muted:Boolean(remote.muted)};else if(uploadLegacy&&(local.days!=null||local.time!=null||local.muted!=null))await persistTaskNotificationPreference(task);}write('ts_task_preferences',taskPreferences);}
const save=()=>{write('ts_projects',projects);write('ts_tasks',tasks);write('ts_profile',profile);write('ts_project_members',projectMembers);write('ts_notifications',notifications);write('ts_recent_colors_'+currentEmail(),recentColors);write('ts_task_preferences',taskPreferences);};
function applyTheme(){const systemDark=window.matchMedia?.('(prefers-color-scheme: dark)').matches??false;const activeTheme=themePreference==='system'?(systemDark?'dark':'light'):themePreference;document.documentElement.dataset.theme=activeTheme;document.documentElement.dataset.themePreference=themePreference;}
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{if(themePreference==='system')applyTheme();});

async function callProjectInvitations(payload){
 const {data,error}=await taskspaceSupabase.functions.invoke('project-invitations',{body:payload});
 if(error){
  let detail='';
  try{
   const response=error.context;
   if(response&&typeof response.clone==='function'){
    const body=await response.clone().json();
    detail=String(body?.error||'');
   }
  }catch{}
  const status=Number(error.context?.status)||0;
  throw new Error(detail||(status?('HTTP '+status+': '):'')+(error.message||'เรียกใช้ระบบคำเชิญไม่สำเร็จ'));
 }
 if(data?.error)throw new Error(data.error);
 return data||{};
}
async function syncProjectMembers(project,localProjectId){
 if(!project?.supabaseId){
  throw new Error('โปรเจกต์นี้ยังไม่ซิงก์กับเซิร์ฟเวอร์');
 }

 const result=await callProjectInvitations({
  action:'list',
  projectId:project.supabaseId
 });

 // Replace the cached member list for this project with the server response.
 projectMembers=projectMembers.filter(member=>{
  return Number(member.projectId)!==Number(localProjectId);
 });

 (result.members||[]).forEach(member=>{
  projectMembers.push({
   id:member.userId,
   supabaseUserId:member.userId,
   projectId:localProjectId,
   name:member.name||member.email,
   email:member.email,
   photo:member.avatarUrl||'',
   role:member.role,
   isPrimaryOwner:Boolean(member.isPrimaryOwner),
   status:'accepted'
  });
 });

 if(result.isOwner){
  ensureOwner(localProjectId);
 }else if(
  result.canManage&&
  !projectMembers.some(member=>
   Number(member.projectId)===Number(localProjectId)&&
   ['owner','admin'].includes(member.role)
  )
 ){
  // The Edge Function confirms this account can manage the project,
  // even if the member list response omitted its own role row.
  projectMembers.push({
   id:'project-admin-'+localProjectId,
   projectId:localProjectId,
   name:profile.name,
   email:currentEmail(),
   role:'admin',
   status:'accepted'
  });
 }

 save();
 return result;
}
function taskReminderDays(value){
 const days=Number(value);
 return [0,1,3,7].includes(days)?days:null;
}
async function getTaskIdentityMaps(projectIds){
 const emailToUser=new Map([[currentEmail(),authUser.id]]);
 const userToEmail=new Map([[authUser.id,currentEmail()]]);

 // Use UUIDs as the stable identity. Email is only a display/lookup alias.
 projectMembers.forEach(member=>{
  const email=String(member.email||'').trim().toLowerCase();
  const userId=member.supabaseUserId||
   (/^[0-9a-f-]{36}$/i.test(String(member.id))?String(member.id):'');

  if(!userId)return;

  const identity=email||('user:'+userId);
  emailToUser.set(identity,userId);

  if(email){
   emailToUser.set(email,userId);
  }

  userToEmail.set(userId,identity);
 });

 if(projectIds.length){
  const {data,error}=await taskspaceSupabase
   .from('project_members')
   .select('project_id,user_id,email')
   .in('project_id',projectIds);

  if(error)throw error;

  (data||[]).forEach(member=>{
   const email=String(member.email||'').trim().toLowerCase();
   const identity=email||('user:'+member.user_id);

   emailToUser.set(identity,member.user_id);

   if(email){
    emailToUser.set(email,member.user_id);
   }

   userToEmail.set(member.user_id,identity);
  });
 }

 projects.forEach(project=>{
  if(!project.supabaseId||!project.createdBy)return;

  const ownerEmail=projectMembersFor(project.id)
   .find(member=>member.role==='owner')?.email;

  if(!ownerEmail)return;

  emailToUser.set(ownerEmail.toLowerCase(),project.createdBy);
  userToEmail.set(project.createdBy,ownerEmail.toLowerCase());
 });

 return {emailToUser,userToEmail};
}
/**
 * Saves task details without allowing task editors to change the editor list.
 *
 * Owners and admins use one RPC so task fields and editor permissions commit
 * in the same transaction. A task editor can update task details only.
 * A member creating a task becomes its initial editor through the DB trigger.
 */
async function persistTaskToSupabase(task, project, identityMaps) {
  if (!authUser || !project?.supabaseId) {
    throw new Error('โปรเจกต์ยังไม่พร้อมซิงก์');
  }

  const canManageEditors = isProjectManager(project.id);
  const taskId = task.supabaseId || null;

  const taskFields = {
    project_id: project.supabaseId,
    title: task.title,
    description: task.desc || null,
    start_date: task.date || null,
    due_date: task.deadline || null,
    color: task.color || '#2878e5',
    reminder_days: taskReminderDays(task.reminder)
  };

  // Only project managers may change the editor access list.
  if (canManageEditors) {
    const maps = identityMaps ||
      await getTaskIdentityMaps([project.supabaseId]);

    // Deduplicate before resolving UUIDs. The form may expose the same
    // person through more than one legacy field.
    const selectedIdentities = [
      ...new Set([
        ...(task.assignees || []),
        ...(task.workers || [])
      ].map(identity => String(identity || '').trim().toLowerCase())
        .filter(Boolean))
    ];

    const editorIds = selectedIdentities
      .map(identity => maps.emailToUser.get(identity))
      .filter(Boolean);

    if (editorIds.length !== selectedIdentities.length) {
      throw new Error(
        'มีสมาชิกที่ไม่สามารถระบุบัญชีได้ กรุณาโหลดรายชื่อสมาชิกใหม่'
      );
    }

    // The RPC updates the task and its editor list atomically.
    const { data, error } = await taskspaceSupabase.rpc(
      'save_task_with_editors',
      {
        _task_id: taskId,
        _project_id: project.supabaseId,
        _title: task.title,
        _description: task.desc || null,
        _progress: taskId ? 0 : Math.max(
          0,
          Math.min(100, Number(task.progress) || 0)
        ),
        _start_date: task.date || null,
        _due_date: task.deadline || null,
        _color: task.color || '#2878e5',
        _reminder_days: taskReminderDays(task.reminder),
        _editor_ids: editorIds
      }
    );

    if (error) throw error;

    const savedId = typeof data === 'string' ? data : data?.id;
    if (!savedId) {
      throw new Error('เซิร์ฟเวอร์ไม่ได้ส่งรหัสงานกลับมา');
    }

    task.supabaseId = savedId;
    return savedId;
  }

  // Task editors must not overwrite progress or assignee permissions while
  // editing ordinary details. Progress has its own dedicated RPC.
  if (taskId) {
    const { data, error } = await taskspaceSupabase
      .from('tasks')
      .update(taskFields)
      .eq('id', taskId)
      .select('id')
      .maybeSingle();

    if (error) throw error;

    if (!data?.id) {
      throw new Error('ไม่มีสิทธิ์แก้ไขงานนี้ หรือไม่พบงานบนเซิร์ฟเวอร์');
    }

    return taskId;
  }

  // New non-manager tasks start at 0%. The database trigger grants the
  // creator edit access without allowing them to assign other editors.
  const { data, error } = await taskspaceSupabase
    .from('tasks')
    .insert({
      ...taskFields,
      status: 'todo',
      progress: 0,
      created_by: authUser.id
    })
    .select('id')
    .single();

  if (error) throw error;

  task.supabaseId = data.id;
  return data.id;
}
async function syncTasksWithSupabase({uploadLocal=true}={}){
 if(!authUser)return;
 const activeProjects=projects.filter(project=>!project.deletedAt&&project.supabaseId);
 const projectIds=activeProjects.map(project=>project.supabaseId);
 if(!projectIds.length)return;
 const maps=await getTaskIdentityMaps(projectIds);

 if(uploadLocal){
  const pending=tasks.filter(task=>!task.deletedAt&&!task.supabaseId&&activeProjects.some(project=>Number(project.id)===Number(task.projectId))&&canEditTask(task));
  for(const task of pending){
   const project=activeProjects.find(item=>Number(item.id)===Number(task.projectId));
   await persistTaskToSupabase(task,project,maps);
  }
 }

 const {data:remoteTasks,error:taskError}=await taskspaceSupabase.from('tasks')
  .select('id,project_id,title,description,status,progress,start_date,due_date,assignee_id,created_by,color,reminder_days,updated_at')
  .in('project_id',projectIds).is('deleted_at',null).order('created_at');
 if(taskError)throw taskError;

 const taskIds=(remoteTasks||[]).map(task=>task.id);
 let participantRows=[];
 if(taskIds.length){
  const {data,error}=await taskspaceSupabase.from('task_participants')
   .select('task_id,user_id,can_edit').in('task_id',taskIds);
  if(error)throw error;
  participantRows=data||[];
 }

 let progressRows=[];
 if(taskIds.length){
  const {data,error}=await taskspaceSupabase.from('task_member_progress')
   .select('task_id,user_id,progress,updated_at').in('task_id',taskIds);
  if(error)throw error;
  progressRows=data||[];
 }
 const progressByTask=new Map();
 progressRows.forEach(row=>{
  const identity=maps.userToEmail.get(row.user_id)||('user:'+row.user_id);
  if(!progressByTask.has(row.task_id))progressByTask.set(row.task_id,{});
  progressByTask.get(row.task_id)[identity]=Number(row.progress)||0;
 });

 const editorsByTask=new Map();
 participantRows.forEach(row=>{
  if(!row.can_edit)return;
  if(!editorsByTask.has(row.task_id))editorsByTask.set(row.task_id,[]);
  const identity=maps.userToEmail.get(row.user_id)||('user:'+row.user_id);
  editorsByTask.get(row.task_id).push(identity);
 });

 const activeRemoteIds=new Set(taskIds);
 for(const row of remoteTasks||[]){
  const project=activeProjects.find(item=>item.supabaseId===row.project_id);
  if(!project)continue;
  const editors=editorsByTask.get(row.id)||[];
  const creatorIdentity=maps.userToEmail.get(row.created_by)||'';
  const local=tasks.find(task=>task.supabaseId===row.id);

  const mapped={
   id:local?.id??(Date.now()+Math.floor(Math.random()*1000000)),
   supabaseId:row.id,createdBy:row.created_by,
   projectId:project.id,title:row.title,desc:row.description||'',
   date:row.start_date||row.due_date||todayISO(),
   deadline:row.due_date||row.start_date||todayISO(),
   taskManager:creatorIdentity,taskManagers:creatorIdentity?[creatorIdentity]:[],
   assignees:editors,workers:[],editors,
   reminder:row.reminder_days==null?'none':String(row.reminder_days),
   color:row.color||'#2878e5',status:row.status||'todo',
   progress:Math.max(0,Math.min(100,Number(row.progress)||0)),
   memberProgress:Object.fromEntries(
     editors.map(identity=>[
      identity,
      Number(progressByTask.get(row.id)?.[identity])||0
     ])
    )
  };
  if(local)Object.assign(local,mapped);
  else tasks.push(mapped);
 }

 // Keep unsynced local tasks; remove only server-linked tasks deleted remotely.
 tasks=tasks.filter(task=>{
  const project=activeProjects.find(item=>Number(item.id)===Number(task.projectId));
  return !project||!task.supabaseId||activeRemoteIds.has(task.supabaseId);
 });
 save();
}
/**
 * Updates the current editor's individual progress.
 *
 * The UI is updated optimistically, then reconciled with the server aggregate.
 * If another editor updates concurrently, the server aggregate wins.
 */
async function updateOwnTaskProgress(task, value) {
  if (!task || !canUpdateProgress(task)) throw new Error('คุณไม่มีสิทธิ์อัปเดตความคืบหน้างานนี้');
  const nextProgress=Number(value);
  if(!Number.isInteger(nextProgress)||nextProgress<0||nextProgress>100)throw new Error('ความคืบหน้าต้องเป็นจำนวนเต็มตั้งแต่ 0 ถึง 100');
  if(nextProgress===100&&String(task.date||'')>todayISO())throw new Error('ยังส่งงานไม่ได้ งานนี้เริ่มได้ตั้งแต่วันที่ '+formatDate(task.date));
  const identity=taskProgressPeople(task).find(identity => taskIdentityMatchesCurrentUser(task, identity))||currentEmail();
  const previousOwn=memberProgressOf(task,identity);
  const previousAggregate=Number(task.progress)||0;
  task.memberProgress||={};
  task.memberProgress[identity]=nextProgress;
  task.progress=overallProgress(task);
  task.status=statusFor(task);
  save();
  try{
   if(task.supabaseId){
    const {data,error}=await taskspaceSupabase.rpc('taskspace_set_my_task_progress',{_task_id:task.supabaseId,_progress:nextProgress});
    if(error)throw error;
    task.progress=Number(data??task.progress);
    task.status=statusFor(task);
   }
  }catch(error){
   task.memberProgress[identity]=previousOwn;
   task.progress=previousAggregate;
   task.status=statusFor(task);
   save();
   throw error;
  }
  save();
}
let taskRealtimeChannel=null,taskRealtimeTimer=null,taskRealtimeBusy=false,taskRealtimeQueued=false,taskSyncFallback=null;
function startTaskRealtime(){
 if(taskRealtimeChannel){taskspaceSupabase.removeChannel(taskRealtimeChannel);taskRealtimeChannel=null;}
 taskRealtimeChannel=taskspaceSupabase.channel('taskspace-shared-tasks-'+authUser.id)
  .on('postgres_changes',{event:'*',schema:'public',table:'tasks'},()=>refreshTasksFromRealtime())
  .on('postgres_changes',{event:'*',schema:'public',table:'task_participants'},()=>refreshTasksFromRealtime())
  .on('postgres_changes',{event:'*',schema:'public',table:'task_member_progress'},()=>refreshTasksFromRealtime())
  .on('postgres_changes',{event:'*',schema:'public',table:'projects'},()=>refreshTasksFromRealtime())
  .on('postgres_changes',{event:'*',schema:'public',table:'project_members'},()=>refreshTasksFromRealtime())
  .on('postgres_changes',{event:'*',schema:'public',table:'task_notification_preferences',filter:'user_id=eq.'+authUser.id},()=>syncTaskNotificationPreferences({uploadLegacy:false}).then(()=>{if(!document.querySelector('.modal-backdrop.open')){if(document.body.dataset.page==='project')renderProject();else if(document.body.dataset.page==='home')renderHome();}}).catch(error=>console.warn('Notification preference sync failed:',error)))
  .on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:'user_id=eq.'+authUser.id},payload=>handleRealtimeAppNotification(payload.new))
  .on('postgres_changes',{event:'*',schema:'public',table:'calendar_reminders'},()=>syncCalendarReminders().then(()=>{if(document.body.dataset.page==='notifications')renderNotifications();else if(document.body.dataset.page==='project')renderProject();}).catch(error=>console.warn('Calendar reminder sync failed:',error)))
  .on('postgres_changes',{event:'*',schema:'public',table:'calendar_reminder_recipients'},()=>syncCalendarReminders().then(()=>{if(document.body.dataset.page==='notifications')renderNotifications();else if(document.body.dataset.page==='project')renderProject();}).catch(error=>console.warn('Calendar reminder recipient sync failed:',error)))
  .subscribe(status=>{if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){console.warn('Taskspace Realtime status:',status);refreshTasksFromRealtime();}if(status==='SUBSCRIBED')console.info('Taskspace Realtime connected');});
 if(taskSyncFallback)clearInterval(taskSyncFallback);taskSyncFallback=setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine)refreshTasksFromRealtime();},60000);
}
function refreshTasksFromRealtime(){if(taskRealtimeTimer)clearTimeout(taskRealtimeTimer);taskRealtimeTimer=setTimeout(async()=>{if(taskRealtimeBusy){taskRealtimeQueued=true;return;}taskRealtimeBusy=true;try{await syncProjectsWithSupabase();await syncTasksWithSupabase({uploadLocal:false});await syncTaskNotificationPreferences({uploadLegacy:false});await syncCalendarReminders();if(!document.querySelector('.modal-backdrop.open')){if(document.body.dataset.page==='project')renderProject();else if(document.body.dataset.page==='home')renderHome();else if(document.body.dataset.page==='notifications')renderNotifications();}}catch(error){console.error('Taskspace realtime sync failed:',error);}finally{taskRealtimeBusy=false;if(taskRealtimeQueued){taskRealtimeQueued=false;refreshTasksFromRealtime();}}},250);}
window.addEventListener('focus',()=>{if(authUser)refreshTasksFromRealtime();});
document.addEventListener('visibilitychange',()=>{if(authUser&&document.visibilityState==='visible')refreshTasksFromRealtime();});

async function syncProjectFavorite(project){
 if(!authUser||!project.supabaseId)return;
 if(project.favorite){
  const {data,error:readError}=await taskspaceSupabase.from('project_favorites').select('project_id').eq('project_id',project.supabaseId).eq('user_id',authUser.id).maybeSingle();
  if(readError)throw readError;
  if(!data){const {error}=await taskspaceSupabase.from('project_favorites').insert({project_id:project.supabaseId,user_id:authUser.id});if(error)throw error;}
 }else{
  const {error}=await taskspaceSupabase.from('project_favorites').delete().eq('project_id',project.supabaseId).eq('user_id',authUser.id);
  if(error)throw error;
 }
}
async function persistProjectToSupabase(project,{syncFavorite=true}={}){
 if(!authUser){
  throw new Error('ยังไม่พบเซสชันผู้ใช้ กรุณาเข้าสู่ระบบใหม่');
 }

 if(project.supabaseId){
  if(project.deletedAt){
   const {error}=await taskspaceSupabase.rpc('taskspace_soft_delete_project',{
    _project_id:project.supabaseId,
    _deleted_at:project.deletedAt
   });

   if(error)throw error;
  }else{
   const {error}=await taskspaceSupabase
    .from('projects')
    .update({
     name:project.name,
     description:project.desc||null,
     due_date:project.deadline||null
    })
    .eq('id',project.supabaseId);

   if(error)throw error;
  }
 }else{
  // Project creation is scoped directly by project_members, not by a workspace.
  const {data,error}=await taskspaceSupabase.rpc('create_project',{
   _name:project.name,
   _description:project.desc||null,
   _due_date:project.deadline||null
  });

  if(error)throw error;

  const projectId=typeof data==='string'?data:data?.id;
  if(!projectId){
   throw new Error('สร้างโปรเจกต์ไม่สำเร็จ: เซิร์ฟเวอร์ไม่ได้ส่งรหัสโปรเจกต์กลับมา');
  }

  project.supabaseId=projectId;
  project.createdBy=authUser.id;

  if(project.deletedAt){
   const {error:deleteError}=await taskspaceSupabase.rpc('taskspace_soft_delete_project',{
    _project_id:projectId,
    _deleted_at:project.deletedAt
   });

   if(deleteError)throw deleteError;
  }
 }

 if(syncFavorite){
  await syncProjectFavorite(project);
 }

 save();
}
async function syncProjectsWithSupabase(){
 if(!authUser)return;

 // Project membership determines visibility. A favorite-read failure must not
 // prevent shared projects from loading.
 const {data:remoteRows,error:remoteError}=await taskspaceSupabase
  .from('projects')
  .select('id,name,description,due_date,created_by,deleted_at')
  .order('created_at');

 if(remoteError)throw remoteError;

 const {data:favoriteRows,error:favoriteError}=await taskspaceSupabase
  .from('project_favorites')
  .select('project_id')
  .eq('user_id',authUser.id);

 const favoriteSyncAvailable=!favoriteError;
 if(favoriteError){
  console.warn('Taskspace favorite sync failed; project loading will continue:',favoriteError);
 }

 const allRemoteById=new Map((remoteRows||[]).map(row=>[row.id,row]));
 const remoteById=new Map(
  (remoteRows||[])
   .filter(row=>!row.deleted_at)
   .map(row=>[row.id,row])
 );
 const favoriteIds=new Set((favoriteRows||[]).map(row=>row.project_id));

 // Server deletion wins over an older local cache. Active shared projects
 // must remain visible even if another device has stale local state.
 for(const project of projects){
  if(!project.supabaseId)continue;

  const remote=allRemoteById.get(project.supabaseId);

  if(remote?.deleted_at){
   project.deletedAt=remote.deleted_at;
  }else if(remote){
   delete project.deletedAt;
  }
 }

 // Upload only local projects that have never been synced.
 const pending=projects.filter(project=>
  !project.deletedAt&&
  !project.supabaseId&&
  !project.localSeed
 );

 if(pending.length){
  await Promise.all(pending.map(async project=>{
   const {data,error}=await taskspaceSupabase.rpc('create_project',{
    _name:project.name,
    _description:project.desc||null,
    _due_date:project.deadline||null
   });

   if(error)throw error;

   const projectId=typeof data==='string'?data:data?.id;
   if(!projectId){
    throw new Error('สร้างโปรเจกต์ไม่สำเร็จ: เซิร์ฟเวอร์ไม่ได้ส่งรหัสโปรเจกต์กลับมา');
   }

   project.supabaseId=projectId;
   project.createdBy=authUser.id;

   remoteById.set(projectId,{
    id:projectId,
    name:project.name,
    description:project.desc||null,
    due_date:project.deadline||null,
    created_by:authUser.id
   });
  }));
 }

 // Reconcile favorites only if the favorite query succeeded.
 if(favoriteSyncAvailable){
  const favoriteWrites=[];

  for(const project of projects){
   if(!project.supabaseId||!remoteById.has(project.supabaseId))continue;

   const isFavorite=favoriteIds.has(project.supabaseId);

   if(project.favorite&&!isFavorite){
    favoriteWrites.push(
     taskspaceSupabase
      .from('project_favorites')
      .insert({project_id:project.supabaseId,user_id:authUser.id})
      .then(({error})=>{
       if(error)throw error;
      })
    );

    favoriteIds.add(project.supabaseId);
   }else if(!project.favorite&&isFavorite){
    favoriteWrites.push(
     taskspaceSupabase
      .from('project_favorites')
      .delete()
      .eq('project_id',project.supabaseId)
      .eq('user_id',authUser.id)
      .then(({error})=>{
       if(error)throw error;
      })
    );

    favoriteIds.delete(project.supabaseId);
   }
  }

  await Promise.all(favoriteWrites);
 }

 // Merge every active project returned by RLS, including shared projects
 // that are not yet present in this browser's local cache.
 for(const row of remoteById.values()){
  let local=projects.find(project=>project.supabaseId===row.id);

  if(!local){
   local={
    id:Date.now()+Math.floor(Math.random()*100000),
    supabaseId:row.id,
    createdBy:row.created_by,
    name:row.name,
    desc:row.description||'',
    deadline:row.due_date||'',
    favorite:favoriteIds.has(row.id)
   };

   projects.push(local);
   continue;
  }

  local.createdBy=row.created_by;
  local.name=row.name;
  local.desc=row.description||'';
  local.deadline=row.due_date||'';

  delete local.deletedAt;

  if(favoriteSyncAvailable){
   local.favorite=favoriteIds.has(row.id);
  }
 }

 save();
}
const daysUntil=date=>Math.round((new Date(date+'T00:00:00')-new Date(todayISO()+'T00:00:00'))/86400000);
const projectMembersFor=id=>projectMembers.filter(m=>Number(m.projectId)===Number(id)&&m.status!=='removed');
function ensureOwner(id){
 if(!projectMembers.some(m=>Number(m.projectId)===Number(id)&&String(m.email||'').toLowerCase()===currentEmail())){
  projectMembers.push({id:`owner-${id}`,projectId:id,name:profile.name,email:currentEmail(),role:'owner',status:'accepted'});
  save();
 }
}
/**
 * Project owners and admins have project-wide management access.
 * Task editors do not gain project-wide privileges.
 */
function isProjectManager(projectId) {
  const project = projects.find(
    item => Number(item.id) === Number(projectId)
  );

  const isCreator = Boolean(
    project &&
    authUser?.id &&
    String(project.createdBy || '') === String(authUser.id)
  );

  if (isCreator) return true;

  return projectMembersFor(projectId).some(member => {
    const memberUserId = String(
      member.supabaseUserId ||
      (/^[0-9a-f-]{36}$/i.test(String(member.id)) ? member.id : '')
    );

    const isCurrentUser =
      memberUserId === String(authUser?.id || '') ||
      String(member.email || '').toLowerCase() === currentEmail();

    return isCurrentUser && ['owner', 'admin'].includes(member.role);
  });
}
// Editors may edit their assigned task; project owners/admins retain project-wide access.
/**
 * Match both email aliases and UUID fallback identities.
 * UUID is the stable identity; email is only a legacy display alias.
 */
function taskIdentityMatchesCurrentUser(task, identity) {
  if (!identity) return false;

  const normalizedIdentity = String(identity).toLowerCase();
  const currentUserId = String(authUser?.id || '');

  return (
    normalizedIdentity === currentEmail() ||
    normalizedIdentity === `user:${currentUserId}`
  );
}
function isTaskManager(t){
 return isProjectManager(t?.projectId);
}
/**
 * Every active project member can view every task in that project.
 * Supabase RLS enforces the same rule for remote records.
 */
function canSeeTask(task) {
  return Boolean(
    task &&
    projects.some(project =>
      Number(project.id) === Number(task.projectId) &&
      !project.deletedAt
    )
  );
}
/**
 * Project owners/admins can edit every task. Other members need an explicit
 * task-level editor entry returned by the database.
 */
function canEditTask(task) {
  if (!task) return false;
  if (isProjectManager(task.projectId)) return true;

  // The task creator is always an editor, including while older participant
  // rows are being reconciled from the database.
  if (String(task.createdBy || '') === String(authUser?.id || '')) {
    return true;
  }

  return (task.editors || task.assignees || [])
    .some(identity => taskIdentityMatchesCurrentUser(task, identity));
}

/**
 * Resolve email aliases and UUID identities to one stable member key.
 * This prevents the same person from appearing twice when identity mapping
 * is temporarily incomplete during synchronization.
 */
function taskProgressIdentityKey(task, identity) {
  const value = String(identity || '').trim().toLowerCase();
  if (!value) return '';

  const userId = value.startsWith('user:') ? value.slice(5) : value;
  const members = projectMembers.filter(member =>
    Number(member.projectId) === Number(task?.projectId)
  );
  const matchedMember = members.find(member => {
    const memberId = String(member.supabaseUserId || member.id || '').toLowerCase();
    const memberEmail = String(member.email || '').trim().toLowerCase();
    return memberId === userId || memberEmail === value;
  });

  if (matchedMember) {
    return String(matchedMember.supabaseUserId || matchedMember.id || '').toLowerCase();
  }

  if (value === currentEmail() && authUser?.id) {
    return String(authUser.id).toLowerCase();
  }

  return userId;
}
function taskProgressPeople(task) {
  const editors = [...(task?.editors || task?.assignees || [])];

  // The task creator is guaranteed to be an editor by the database rule.
  // Keep the creator available while participant data is synchronizing.
  if (task && String(task.createdBy || '') === String(authUser?.id || '')) {
    editors.push(`user:${authUser.id}`);
  }

  const uniqueEditors = [];
  const seen = new Set();

  editors.forEach(identity => {
    const key = taskProgressIdentityKey(task, identity);
    if (!key || seen.has(key)) return;
    seen.add(key);
    uniqueEditors.push(identity);
  });

  return uniqueEditors;
}
function memberProgressOf(task, identity) {
  const progress = task?.memberProgress || {};
  const directValue = progress[identity];

  if (directValue !== undefined) {
    return Math.max(0, Math.min(100, Number(directValue) || 0));
  }

  const targetKey = taskProgressIdentityKey(task, identity);
  const matchingEntry = Object.entries(progress).find(([key]) =>
    taskProgressIdentityKey(task, key) === targetKey
  );

  return Math.max(0, Math.min(100, Number(matchingEntry?.[1]) || 0));
}
function currentTaskProgress(task) {
  const identity = taskProgressPeople(task).find(identity => taskIdentityMatchesCurrentUser(task, identity));
  return memberProgressOf(task, identity || currentEmail());
}
// Only assigned editors update their own progress entry.
function canUpdateProgress(task) {
  return Boolean(task && taskProgressPeople(task).some(identity => taskIdentityMatchesCurrentUser(task, identity)));
}
function canSubmitTask(task) {
 return Boolean(task && canUpdateProgress(task) && String(task.date || '') <= todayISO() && currentTaskProgress(task) < 100);
}
function progressOf(task) {
  return Math.max(0, Math.min(100, Number(task?.progress) || 0));
}
function overallProgress(task) {
  const people = taskProgressPeople(task);
  if (!people.length) return 0;
  return Math.round(people.reduce((sum, identity) => sum + memberProgressOf(task, identity), 0) / people.length);
}
/**
 * Keeps the UI status derived from the single shared progress value.
 * The database stores the canonical status as todo/in_progress/done.
 */
function statusFor(task) {
  const progress = overallProgress(task);

  if (progress >= 100) return 'done';
  if (progress > 0) return 'doing';

  return 'todo';
}
function notify(title,body,taskId){notifications.unshift({id:Date.now()+Math.random(),title,body,taskId,userEmail:currentEmail(),createdAt:new Date().toISOString(),read:false});save();showBrowserNotification(title,body);}
function mapRemoteNotification(row){return {id:row.id,title:row.title,body:row.body,taskId:row.task_id,eventKey:row.event_key,userEmail:currentEmail(),createdAt:row.created_at,read:!!row.read_at,remote:true};}
function isNotificationDismissed(item){return dismissedNotificationIds.includes(String(item.id));}
function isCalendarReminderDismissed(item){if(!item||item.id==null||item.id==='')return false;return dismissedCalendarReminderIds.includes(String(item.id));}
function isReminderNotificationDismissed(item){const reminderId=calendarReminderIdFromEventKey(item?.eventKey);return !!reminderId&&isCalendarReminderDismissed({id:reminderId});}
async function setCalendarReminderDismissed(reminderId,dismissed){const key=String(reminderId);if(!key||!authUser)return false;try{const rpcName=dismissed?'dismiss_calendar_reminder_for_me':'undismiss_calendar_reminder_for_me';const {data,error}=await taskspaceSupabase.rpc(rpcName,{_reminder_id:key});if(error)throw error;if(!data)throw new Error('ไม่พบการแจ้งเตือนหรือคุณไม่มีสิทธิ์เปลี่ยนสถานะ');if(dismissed){if(!dismissedCalendarReminderIds.includes(key))dismissedCalendarReminderIds.push(key);}else{dismissedCalendarReminderIds=dismissedCalendarReminderIds.filter(id=>id!==key);}write('ts_dismissed_calendar_reminders',dismissedCalendarReminderIds);if(document.body.dataset.page==='project')renderProject();else if(document.body.dataset.page==='notifications')renderNotifications();showNotice(dismissed?'ซ่อนรายการนี้จากปฏิทินและปิดการแจ้งเตือนแล้ว':'ยกเลิกไม่สนใจแล้ว');return true;}catch(error){showNotice((dismissed?'ซ่อน':'ยกเลิกไม่สนใจ')+'การแจ้งเตือนไม่สำเร็จ: '+error.message);return false;}}
function unreadNotificationCount(){const pendingKeys=new Set(pendingProjectInvites.map(inv=>'project-invite:'+inv.id));const unreadInvites=pendingProjectInvites.filter(inv=>{const item=notifications.find(n=>n.eventKey==='project-invite:'+inv.id);return !item||!item.read;}).length;return notifications.filter(item=>!isNotificationDismissed(item)&&!isReminderNotificationDismissed(item)&&!item.read&&(!item.userEmail||item.userEmail===currentEmail())&&!pendingKeys.has(String(item.eventKey||''))).length+unreadInvites;}
async function syncAppNotifications(){if(!authUser)return;const {data,error}=await taskspaceSupabase.from('notifications').select('id,title,body,task_id,event_key,created_at,read_at').eq('user_id',authUser.id).order('created_at',{ascending:false}).limit(100);if(error)throw error;const localOnly=notifications.filter(item=>!item.remote&&(!item.userEmail||item.userEmail===currentEmail()));notifications=[...(data||[]).map(mapRemoteNotification),...localOnly];save();}
function handleRealtimeAppNotification(row){
 if(!row||row.user_id!==authUser?.id)return;
 const mapped=mapRemoteNotification(row);
 if(isReminderNotificationDismissed(mapped))return;
 const index=notifications.findIndex(item=>item.id===row.id);
 const isNew=index<0;
 if(isNew)notifications.unshift(mapped);else notifications[index]=mapped;
 save();
 if(isNew&&!mapped.read){showNotice(row.title+' — '+row.body);showBrowserNotification(row.title,row.body,'taskspace-push-'+row.id);}
 const link=document.querySelector('.nav-notifications');
 if(link){let badge=link.querySelector('.notification-count');const count=unreadNotificationCount();if(count&&!badge){badge=document.createElement('span');badge.className='notification-count';link.appendChild(badge);}if(badge){badge.textContent=count>99?'99+':String(count);badge.hidden=!count;}}
 if(document.body.dataset.page==='notifications')renderNotifications();
}
function bindBackdropDismiss(){
 if(document.documentElement.dataset.backdropDismissBound==='true')return;
 document.documentElement.dataset.backdropDismissBound='true';
 document.addEventListener('click',event=>{
  const backdrop=event.target.closest?.('.modal-backdrop.open');
  if(backdrop&&event.target===backdrop)closeModalStep(backdrop.id);
 });
}

function updateTaskDateHint(){
 const form=document.getElementById('taskForm');
 const hint=document.getElementById('taskStartDateHint');
 if(!form||!hint)return;
 const start=parseDisplayDate(form.elements.date?.value);
 const deadline=parseDisplayDate(form.elements.deadline?.value);
 if(!start){hint.textContent='';hint.hidden=true;return;}
 hint.dataset.invalid=String(Boolean(deadline&&deadline<start));
 hint.textContent=deadline&&deadline<start
  ?'วันที่ต้องส่งต้องไม่ก่อนวันที่เริ่ม'
  :start>todayISO()
   ?'งานนี้จะส่งได้ตั้งแต่วันที่ '+formatDate(start)
   :'เริ่มงานได้แล้ว';
 hint.hidden=false;
}
function showNotice(message){
 let host=document.getElementById('appNoticeHost');
 if(!host){host=document.createElement('div');host.id='appNoticeHost';host.className='app-notice-host';document.body.appendChild(host);}
 const item=document.createElement('div');item.className='app-notice';item.setAttribute('role','status');item.textContent=String(message);host.appendChild(item);
 setTimeout(()=>{item.classList.add('hide');setTimeout(()=>item.remove(),220);},3200);
}
function showModalStep(nextId,returnId){
 const next=document.getElementById(nextId);if(!next)return;
 const active=document.querySelector('.modal-backdrop.open:not(.app-confirm-layer)');
 const previous=returnId||(active&&active.id!==nextId?active.id:'');
 document.querySelectorAll('.modal-backdrop.open').forEach(layer=>{if(layer!==next)layer.classList.remove('open');});
 next.dataset.returnModal=previous;next.classList.add('open');
}
function closeModalStep(id,restore=true){
 const layer=document.getElementById(id);if(!layer)return;
 const previous=layer.dataset.returnModal;layer.dataset.returnModal='';layer.classList.remove('open');
 if(restore&&previous){const target=document.getElementById(previous);if(target)target.classList.add('open');}
}
function askConfirm(message,onYes){
 let layer=document.getElementById('appConfirmLayer');
 if(!layer){layer=document.createElement('div');layer.id='appConfirmLayer';layer.className='modal-backdrop app-confirm-layer';layer.innerHTML='<section class="modal app-confirm-modal" role="dialog" aria-modal="true"><h2>ยืนยันรายการ</h2><p id="appConfirmText"></p><div class="form-actions"><button type="button" class="btn" data-confirm-no>ยกเลิก</button><button type="button" class="btn primary" data-confirm-yes>ยืนยัน</button></div></section>';document.body.appendChild(layer);}
 layer.querySelector('#appConfirmText').textContent=message;showModalStep('appConfirmLayer');
 const finish=yes=>{closeModalStep('appConfirmLayer');if(yes&&onYes)onYes();};
 layer.querySelector('[data-confirm-no]').onclick=()=>finish(false);layer.querySelector('[data-confirm-yes]').onclick=()=>finish(true);
}
function askNumber(message,initial,onDone){
 let layer=document.getElementById('appPromptLayer');
 if(!layer){layer=document.createElement('div');layer.id='appPromptLayer';layer.className='modal-backdrop app-confirm-layer';layer.innerHTML='<form class="modal app-confirm-modal" id="appPromptForm" role="dialog" aria-modal="true"><h2>อัปเดตความคืบหน้า</h2><p id="appPromptText"></p><div class="field"><label for="appPromptValue">ความคืบหน้า (0–100%)</label><input id="appPromptValue" type="number" min="0" max="100" step="1" required></div><div class="form-actions"><button type="button" class="btn" data-prompt-no>ยกเลิก</button><button class="btn primary">บันทึก</button></div></form>';document.body.appendChild(layer);}
 const form=layer.querySelector('#appPromptForm');layer.querySelector('#appPromptText').textContent=message;form.elements.appPromptValue.value=initial;showModalStep('appPromptLayer');
 layer.querySelector('[data-prompt-no]').onclick=()=>closeModalStep('appPromptLayer');
 form.onsubmit=e=>{e.preventDefault();const n=Number(form.elements.appPromptValue.value);closeModalStep('appPromptLayer');onDone(String(n));};
}

function navbar(active){
 const fav=projects.filter(p=>p.favorite&&!p.deletedAt);
 const unreadCount=unreadNotificationCount();
 return `<nav class="navbar"><a class="brand" href="index.html">task<span>space</span></a><div class="navlinks"><a class="${active==='home'?'active':''}" href="index.html">หน้าหลัก</a>${fav.map(p=>`<a class="${active==='project'&&Number(new URLSearchParams(location.search).get('id'))===p.id?'active':''}" href="project.html?id=${p.id}">${esc(p.name)}</a>`).join('')}</div>${'Notification' in window&&Notification.permission!=='granted'?'<button type="button" class="nav-enable-notifications" id="enableNotificationsBtn">เปิดแจ้งเตือน</button>':''}<a class="nav-notifications ${active==='notifications'?'active':''}" href="notifications.html" aria-label="การแจ้งเตือน" title="การแจ้งเตือน"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>${unreadCount?`<span class="notification-count">${unreadCount>99?'99+':unreadCount}</span>`:''}</a><div class="nav-user"><button class="avatar" id="userMenuBtn" aria-label="เมนูผู้ใช้">${avatarMarkup(profile.name,profile.photo)}</button><div class="dropdown" id="userDropdown"><a href="user.html">โปรไฟล์</a><button id="logoutBtn">ล็อกเอาต์</button></div></div></nav>`;
}
function bindNav(){
 $('#enableNotificationsBtn')?.addEventListener('click',enableBrowserNotifications);
 $('#userMenuBtn')?.addEventListener('click',()=>$('#userDropdown').classList.toggle('open'));
 $('#logoutBtn')?.addEventListener('click',async()=>{const {error}=await taskspaceSupabase.auth.signOut();if(error){showNotice(error.message);return;}sessionStorage.setItem('ts_auth_scope','guest');location.href='login.html';});
}
function taskCard(t,showProject=false){
 const p=projects.find(x=>Number(x.id)===Number(t.projectId));
 return `<div class="todo-item task-side-item"><div class="todo-title-row"><span class="task-color" style="background:${esc(taskColor(t))}"></span><strong>${esc(t.title)}</strong>${isProjectManager(t.projectId)?'<button type="button" class="mini-icon task-row-remove" data-delete-task="'+t.id+'" title="ลบรายการ" aria-label="ลบรายการ">×</button>':''}</div>${showProject&&p?'<small>'+esc(p.name)+'</small>':''}<small>กำหนดส่ง ${esc(formatDate(t.deadline)||'ไม่ระบุ')}</small><div class="side-task-actions"><button class="text-button" data-open-task="${t.id}">เปิดงาน</button></div></div>`;
}
function bindSideActions(){
 $$('[data-delete-task]').forEach(button=>{
  button.onclick=()=>{
   const task=tasks.find(item=>String(item.id)===button.dataset.deleteTask);

   if(!task||!isProjectManager(task.projectId)){
    showNotice('เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้นที่ลบงานได้');
    return;
   }

   askConfirm('ต้องการลบงานนี้ใช่ไหม?',async()=>{
    try{
     if(task.supabaseId){
      const {error}=await taskspaceSupabase
       .from('tasks')
       .update({deleted_at:new Date().toISOString()})
       .eq('id',task.supabaseId);

      if(error)throw error;
     }

     tasks=tasks.filter(item=>item.id!==task.id);
     save();
     location.reload();
    }catch(error){
     showNotice('ลบงานไม่สำเร็จ: '+error.message);
    }
   });
  };
 });
 
 $$('[data-open-task]').forEach(button=>{
  button.onclick=()=>{
   const task=tasks.find(item=>String(item.id)===button.dataset.openTask);
   if(task){
    location.href='project.html?id='+task.projectId+'&task='+task.id;
   }
  };
 });
}
function homeSidePanel(){
 const groups=projects.filter(p=>!p.deletedAt).map(p=>({project:p,items:tasks.filter(t=>Number(t.projectId)===Number(p.id)&&canSeeTask(t)&&statusFor(t)!=='done')})).filter(g=>g.items.length);
 return `<aside class="side home-side"><section class="side-section"><div class="side-title">รายการที่ต้องทำ</div><p class="side-sub">รายการงานแยกตามโฟลเดอร์โปรเจกต์</p>${groups.length?groups.map(g=>`<details class="project-folder" open><summary><span class="folder-icon">▰</span>${esc(g.project.name)}<span class="folder-count">${g.items.length}</span></summary><div class="folder-tasks">${g.items.map(t=>taskCard(t)).join('')}</div></details>`).join(''):'<div class="empty">ไม่มี To-do ในทุกโปรเจกต์</div>'}</section></aside>`;
}
function projectSidePanel(id,projectTasks){
 const items=projectTasks.filter(t=>canSeeTask(t)&&statusFor(t)!=='done');
 return `<aside class="side project-side"><section class="side-section"><div class="side-title">รายการที่ต้องทำ</div><p class="side-sub">เฉพาะงานในโปรเจกต์นี้</p><div class="todo-list">${items.length?items.map(t=>taskCard(t)).join(''):'<div class="empty">โปรเจกต์นี้ไม่มี To-do</div>'}</div></section><section class="side-section"><div class="side-title">ใกล้ถึงกำหนดส่ง</div>${items.filter(t=>daysUntil(t.deadline)<=7).slice(0,5).map(t=>`<div class="todo-item"><strong>${esc(t.title)}</strong><small>${daysUntil(t.deadline)<0?'เลยกำหนดแล้ว':daysUntil(t.deadline)===0?'ครบกำหนดวันนี้':`อีก ${daysUntil(t.deadline)} วัน`}</small></div>`).join('')||'<div class="empty">ไม่มี deadline ใกล้ถึง</div>'}</section></aside>`;
}
function renderHome(){
 $('#app').innerHTML=navbar('home')+`<div class="layout"><main class="main"><div class="page-head"><div><div class="eyebrow">ภาพรวมงาน</div><h1 class="page-title">โปรเจกต์</h1><p class="sub">รวมโปรเจกต์และงานที่กำลังดำเนินการ</p></div><button class="btn primary" id="addProject">＋ สร้างโปรเจกต์</button></div><div class="project-grid">${projects.filter(p=>!p.deletedAt).map(p=>{const list=tasks.filter(t=>Number(t.projectId)===Number(p.id));const done=list.filter(t=>statusFor(t)==='done').length;const pct=list.length?Math.round(list.reduce((s,t)=>s+overallProgress(t),0)/list.length):0;return `<article class="project-card"><div class="card-top"><span class="eyebrow">PROJECT</span><button class="star ${p.favorite?'on':''}" data-fav="${p.id}">${p.favorite?'★':'☆'}</button></div><a href="project.html?id=${p.id}"><h3>${esc(p.name)}</h3><p>${esc(p.desc)}</p></a><div class="project-mini-progress"><div><span>ความคืบหน้า</span><b>${pct}%</b></div><div class="progress-track"><i style="width:${pct}%"></i></div><small>${done}/${list.length} งานเสร็จ</small></div><div class="card-foot"><span><span class="dot ${daysUntil(p.deadline)<=3?'danger':'blue'}"></span>${daysUntil(p.deadline)<0?'เลยกำหนดส่ง':daysUntil(p.deadline)<=3?'ใกล้ กำหนดส่ง':'กำหนดส่ง'} · ${formatDate(p.deadline)}</span><a href="project.html?id=${p.id}">เปิด →</a></div></article>`;}).join('')}</div></main>${homeSidePanel()}</div><div class="modal-backdrop" id="projectModal"><form class="modal" id="projectForm"><h2>สร้างโปรเจกต์</h2><p>เพิ่มพื้นที่สำหรับจัดการงานของคุณ</p><div class="field"><label>ชื่อโปรเจกต์</label><input name="name" required maxlength="60"></div><div class="field"><label>คำอธิบาย</label><textarea name="desc"></textarea></div><div class="field"><label>กำหนดส่ง</label><input name="deadline" type="text" inputmode="numeric" maxlength="8" data-date-entry placeholder="วว/ดด/ปป" required value="${formatDate(shiftDate(7))}"></div><div class="form-actions"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn primary">สร้างโปรเจกต์</button></div></form></div><div class="modal-backdrop" id="submitModal"><section class="modal celebration-modal"><div class="celebration-mark">✓</div><h2>ยินดีด้วย!</h2><p id="submitMessage">ส่งงานเรียบร้อยแล้ว</p><div class="form-actions"><button class="btn primary" id="closeSubmit">ตกลง</button></div></section></div>`;
 
 bindBackdropDismiss(); bindNav();bindSideActions();
 $$('[data-fav]').forEach(b=>b.onclick=async e=>{e.preventDefault();const p=projects.find(x=>x.id===Number(b.dataset.fav));if(!p)return;p.favorite=!p.favorite;save();renderHome();try{await persistProjectToSupabase(p);}catch(error){showNotice('บันทึก Favorite ไป Supabase ไม่สำเร็จ: '+error.message);}});

 $('#addProject').onclick=()=>showModalStep('projectModal');
 $('[data-close]').onclick=()=>closeModalStep('projectModal');
 $('#projectForm').onsubmit=async e=>{
   e.preventDefault();
   const form=e.currentTarget,submitButton=form.querySelector('button[type="submit"],button:not([type])');
   if(form.dataset.submitting==='true')return;
   const values=new FormData(form),name=String(values.get('name')||'').trim(),desc=String(values.get('desc')||'').trim(),deadline=parseDisplayDate(values.get('deadline'));
   if(!name){form.elements.name.focus();return showNotice('กรุณากรอกชื่อโปรเจกต์');}
   if(!deadline){form.elements.deadline.focus();return showNotice('กรุณากรอกกำหนดส่งเป็น วว/ดด/ปป เช่น 03/01/27');}
   form.dataset.submitting='true';if(submitButton){submitButton.disabled=true;submitButton.textContent='กำลังสร้าง...';}
   const newProject={id:Date.now(),name,desc,deadline,favorite:false,createdBy:authUser.id};
   projects.push(newProject);
   projectMembers.push({id:'owner-'+newProject.id,projectId:newProject.id,name:profile.name,email:currentEmail(),role:'owner',status:'accepted'});
   save();
   try{
    await persistProjectToSupabase(newProject,{syncFavorite:false});
    closeModalStep('projectModal',false);renderHome();
    showNotice('สร้างโปรเจกต์สำเร็จ');
   }catch(error){
    console.error('Taskspace project creation failed:',error);
    closeModalStep('projectModal',false);renderHome();
    showNotice('บันทึกโปรเจกต์ไว้ในเครื่องแล้ว แต่ซิงก์เซิร์ฟเวอร์ไม่สำเร็จ: '+(error?.message||'ไม่ทราบสาเหตุ'));
   }finally{form.dataset.submitting='false';}
  };
 $('#closeSubmit').onclick=()=>closeModalStep('submitModal',false);
}
function progressBar(p){return `<div class="progress-track"><i style="width:${Math.max(0,Math.min(100,p))}%"></i></div>`;}
function projectDashboard(projectTasks){
 const visible=projectTasks.filter(canSeeTask);
 const done=visible.filter(task=>statusFor(task)==='done').length;
 const percent=visible.length?Math.round(visible.reduce((sum,task)=>sum+overallProgress(task),0)/visible.length):0;

 return `
  <section class="dashboard-panel">
   <div class="dashboard-heading">
    <div><div class="eyebrow">ภาพรวมโปรเจกต์</div><h2>ภาพรวมความคืบหน้า</h2></div>
    <div class="dashboard-total"><strong>${percent}%</strong><small>ความคืบหน้าเฉลี่ย</small></div>
   </div>
   ${progressBar(percent)}
   <div class="dashboard-stats">
    <div><b>${visible.length}</b><small>งานทั้งหมด</small></div>
    <div><b>${done}</b><small>เสร็จแล้ว</small></div>
    <div><b>${visible.length-done}</b><small>กำลังทำ/รอทำ</small></div>
   </div>
  </section>
 `;
}
function renderProject(){
 const routeParams=new URLSearchParams(location.search);
 const id=Number(routeParams.get('id'))||projects[0]?.id;
 const requestedReminderId=routeParams.get('reminder');
 const requestedReminder=requestedReminderId?calendarReminders.find(item=>item.id===requestedReminderId):null;
 const project=projects.find(p=>p.id===id&&!p.deletedAt);
 if(!project){location.href='index.html';return;}
 if(requestedReminder&&requestedReminder.project_id===project.supabaseId){const reminderDate=new Date(requestedReminder.remind_at);if(!Number.isNaN(reminderDate.getTime())){viewDate=new Date(reminderDate.getFullYear(),reminderDate.getMonth(),1);calendarSelectedDate=localCalendarDateKey(reminderDate);}}
 if(project.createdBy===authUser?.id)ensureOwner(id);
 const projectTasks=tasks.filter(t=>Number(t.projectId)===Number(id));
 const visibleTasks=projectTasks.filter(canSeeTask);
 const month=viewDate.getMonth(),year=viewDate.getFullYear(),first=new Date(year,month,1),start=(first.getDay()+6)%7,days=new Date(year,month+1,0).getDate(),prevDays=new Date(year,month,0).getDate();
 const yearMonthStats=Array.from({length:12},(_,m)=>{const from=dateISO(new Date(year,m,1)),to=dateISO(new Date(year,m+1,0));const count=visibleTasks.filter(task=>task.date<=to&&task.deadline>=from).length;return {month:m,count};});const maxMonthTasks=Math.max(1,...yearMonthStats.map(item=>item.count));
 const yearOverview='<section class="calendar-year-overview"><div class="calendar-year-summary"><strong>'+year+'</strong><span>ภาพรวมจำนวนงานที่อยู่ในแต่ละเดือน</span></div><div class="calendar-year-grid">'+yearMonthStats.map(item=>'<button type="button" class="calendar-year-month '+(item.month===month?'active':'')+'" data-open-year-month="'+item.month+'"><span>'+new Intl.DateTimeFormat('th-TH',{month:'short'}).format(new Date(year,item.month,1))+'</span><strong>'+item.count+'</strong><small>งาน</small><i style="--month-load:'+Math.max(5,Math.round(item.count/maxMonthTasks*100))+'%"></i></button>').join('')+'</div><p class="calendar-year-note">นับงานที่มีช่วงวันที่เริ่ม–กำหนดส่งทับซ้อนกับเดือนนั้น งานเดียวอาจถูกนับในหลายเดือน</p></section>';
 const dateAt=i=>{let n,d;if(i<start){n=prevDays-start+i+1;d=new Date(year,month-1,n);}else if(i>=start+days){n=i-start-days+1;d=new Date(year,month+1,n);}else{n=i-start+1;d=new Date(year,month,n);}return {n,iso:dateISO(d),other:i<start||i>=start+days};};
 const projectReminders=calendarReminders.filter(item=>item.project_id===project.supabaseId&&!isCalendarReminderDismissed(item));const cells=Array.from({length:42},(_,i)=>{const {n,iso,other}=dateAt(i);const events=visibleTasks.filter(t=>t.date<=iso&&t.deadline>=iso);const reminders=projectReminders.filter(item=>localCalendarDateKey(item.remind_at)===iso).sort((a,b)=>new Date(a.remind_at)-new Date(b.remind_at));const bars=events.map(t=>{const a=iso===t.date,b=iso===t.deadline,label=a||(i%7===0&&t.date<iso);return `<button class="event-segment ${a?'start':''} ${b?'end':''}" data-calendar-task="${t.id}" style="--event-color:${esc(taskColor(t))}">${label?esc(t.title):'&nbsp;'}</button>`;}).join('');const reminderBars=reminders.map(item=>`<button type="button" class="project-reminder-event" data-calendar-reminder-chip="${esc(item.id)}" style="--reminder-color:${esc(item.color||"#2878e5")}">${new Date(item.remind_at).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit',hour12:false})} ${esc(item.title)}</button>`).join('');return `<div class="day ${other?'other':''} ${iso===todayISO()?'today':''}" data-date="${iso}"><div class="day-head"><span class="day-num">${n}</span>${events.length?'<span class="day-count">'+events.length+' งาน</span>':''}${reminders.length?'<span class="day-reminder-count">'+reminders.length+' เตือน</span>':''}</div><div class="day-events">${bars}${reminderBars}</div></div>`;}).join('');
 $('#app').innerHTML=navbar('project')+`<div class="layout"><main class="main"><div class="page-head project-page-head"><div class="project-heading"><a class="btn back-home" href="index.html" aria-label="กลับหน้าหลัก">← หน้าหลัก</a><div class="project-title-block"><h1 class="page-title project-title-edit" id="projectTitleEdit" role="button" tabindex="0" aria-label="แก้ไขชื่อโปรเจกต์">${esc(project.name)} <button type="button" class="project-title-pencil" id="renameProjectPencil" aria-label="แก้ไขชื่อโปรเจกต์">✎</button></h1></div></div><div class="project-actions"><button class="btn" id="manageMembers">สมาชิก</button><button type="button" class="btn" id="addProjectReminder">＋ เพิ่มแจ้งเตือน</button><button class="btn primary" id="newTask">＋ เพิ่ม To-do</button></div></div>${projectDashboard(projectTasks)}<div class="page-head"><div class="calendar-toolbar"><button class="btn" id="prevMonth">‹</button><div class="month-label">${calendarViewMode==='year'?'ภาพรวมปี '+year:new Intl.DateTimeFormat('th-TH',{month:'long',year:'numeric'}).format(viewDate)}</div><button class="btn" id="nextMonth">›</button><button class="btn small" id="todayBtn">วันนี้</button><button class="btn small ${calendarViewMode==='month'?'primary':''}" id="monthViewBtn">เดือน</button><button class="btn small ${calendarViewMode==='year'?'primary':''}" id="yearViewBtn">ปี</button></div></div>${calendarViewMode==='year'?yearOverview:'<div class="calendar"><div class="weekdays">'+['จันทร์','อังคาร','พุธ','พฤหัส','ศุกร์','เสาร์','อาทิตย์'].map(x=>'<div>'+x+'</div>').join('')+'</div><div class="calendar-grid">'+cells+'</div></div>'}<p class="sub calendar-hint">${calendarViewMode==='year'?'เลือกเดือนเพื่อเปิดปฏิทินและดูรายการงาน':'คลิกส่วนใดก็ได้ของวัน รวมถึงงานและการแจ้งเตือน เพื่อดูรายการทั้งหมดของวันนั้น'}</p>${isProjectManager(id)?'<div class="project-bottom-actions"><button class="btn delete-action" id="deleteProject">ลบโปรเจกต์</button></div>':''}</main>${projectSidePanel(id,projectTasks)}</div>
 <div class="modal-backdrop" id="membersModal"><section class="modal members-modal"><div class="modal-heading-row"><div><h2>สมาชิกโปรเจกต์</h2><p>เจ้าของโปรเจกต์สามารถเพิ่มสมาชิกและแต่งตั้งเจ้าของร่วม</p></div><button class="icon-close" id="closeMembers">×</button></div><p class="sub">ส่งคำเชิญไปยังอีเมล หรือสร้างลิงก์ให้เพื่อนเข้าร่วมโปรเจกต์</p><form id="inviteMemberForm"><div class="field"><label>อีเมลผู้รับคำเชิญ</label><input type="email" name="email" autocomplete="email" required></div><button class="btn primary" id="inviteMemberSubmit">ส่งคำเชิญ</button></form><div id="pendingInvitations"></div><div class="members-divider"></div><section class="invite-link-section"><h3>เชิญด้วยลิงก์</h3><p class="sub">ลิงก์ให้สิทธิ์สมาชิกทั่วไป ใช้ได้ตามจำนวนครั้งและวันหมดอายุที่กำหนด</p><div class="form-grid"><div class="field"><label>หมดอายุภายใน</label><select id="inviteLinkExpiry"><option value="1">1 วัน</option><option value="7" selected>7 วัน</option><option value="30">30 วัน</option></select></div><div class="field"><label>จำนวนครั้งที่ใช้ได้</label><select id="inviteLinkUses"><option value="1" selected>1 ครั้ง</option><option value="5">5 ครั้ง</option><option value="10">10 ครั้ง</option><option value="25">25 ครั้ง</option></select></div></div><button class="btn" type="button" id="createInviteLink">สร้างลิงก์เชิญ</button><div id="inviteLinkResult"></div><div id="inviteLinksList"></div></section><div class="members-divider"></div><div id="membersList"></div></section></div>
 <div class="modal-backdrop" id="renameProjectModal"><form class="modal" id="renameProjectForm"><h2>แก้ไขชื่อโปรเจกต์</h2><p>เปลี่ยนชื่อที่แสดงให้สมาชิกทุกคนในโปรเจกต์</p><div class="field"><label for="renameProjectName">ชื่อโปรเจกต์</label><input id="renameProjectName" name="name" maxlength="60" required></div><div class="form-actions"><button type="button" class="btn" id="cancelRenameProject">ยกเลิก</button><button class="btn primary" id="saveProjectName">บันทึกชื่อ</button></div></form></div>
 <div class="modal-backdrop" id="taskModal"><form class="modal task-modal" id="taskForm"><h2 id="taskModalTitle">สร้างงาน</h2><p id="taskModalSubtitle">กำหนดรายละเอียดและผู้รับผิดชอบ</p><div class="field"><label>ชื่องาน</label><input name="title" required maxlength="100"></div><div class="field"><label>คำอธิบาย</label><textarea name="desc"></textarea></div><div class="form-grid"><div class="field"><label>วันที่เริ่ม</label><input name="date" type="text" inputmode="numeric" maxlength="8" data-date-entry placeholder="วว/ดด/ปป" required><small id="taskStartDateHint" class="theme-help" role="status" hidden></small></div><div class="field"><label>วันที่ต้องส่ง</label><input name="deadline" type="text" inputmode="numeric" maxlength="8" data-date-entry placeholder="วว/ดด/ปป" required></div></div><div class="field"><label>ลูกทีมสำหรับงานนี้ (เลือกได้หลายคน)</label><div id="assigneeChoices" class="choice-list"></div></div><div class="field"><label>แจ้งเตือนเริ่มต้น (ตั้งโดยผู้เพิ่มงาน)</label><select name="reminder"><option value="none">ไม่แจ้งเตือน</option><option value="0">วันครบกำหนด</option><option value="1">ก่อนกำหนด 1 วัน</option><option value="3">ก่อนกำหนด 3 วัน</option><option value="7">ก่อนกำหนด 7 วัน</option></select></div><div class="field" id="reminderTimeField"><label for="reminderTime">เวลาแจ้งเตือน</label><input id="reminderTime" name="reminderTime" type="text" inputmode="numeric" maxlength="5" data-clock-entry placeholder="HH:MM" pattern="(?:[01]\\d|2[0-3]):[0-5]\\d" value="09:00" required></div><div class="field" id="taskCreateMuteField"><label class="inline-check"><input type="checkbox" id="taskCreateMuteNotifications"> ไม่สนใจการแจ้งเตือนจากงานนี้</label></div><div class="field" id="personalReminderSettings"><label>การแจ้งเตือนส่วนตัว</label><select id="taskPersonalReminderDays"><option value="inherit">ใช้ค่าเริ่มต้นของงาน</option><option value="none">ไม่แจ้งเตือน</option><option value="0">วันครบกำหนด</option><option value="1">ก่อน 1 วัน</option><option value="3">ก่อน 3 วัน</option><option value="7">ก่อน 7 วัน</option></select><label for="taskPersonalReminderTime">เวลาแจ้งเตือนส่วนตัว</label><input id="taskPersonalReminderTime" type="text" inputmode="numeric" maxlength="5" data-clock-entry placeholder="HH:MM" value="09:00"></div><div class="field"><label>สีเริ่มต้นของงาน</label><div id="colorPicker"></div><input type="hidden" name="color" value="#2878e5"></div><div class="form-actions task-form-actions"><button type="button" class="btn" data-close-task>กลับ</button><button class="btn primary" id="saveTaskBtn">สร้างงาน</button></div><div class="task-danger-zone"><button type="button" class="task-delete-link delete-action" id="deleteTask">ลบ To-do</button></div></form></div>
 <div class="modal-backdrop" id="submitModal"><section class="modal celebration-modal"><div class="celebration-mark">✓</div><h2>ยินดีด้วย!</h2><p id="submitMessage">ส่งงานเรียบร้อยแล้ว</p><div class="form-actions"><button class="btn primary" id="closeSubmit">ตกลง</button></div></section></div>
 <div class="modal-backdrop" id="dayModal"><section class="modal"><h2 id="dayTitle">งานในวันนี้</h2><div id="dayTasks"></div><div class="form-actions"><button class="btn" id="closeDay">ปิด</button><button type="button" class="btn" id="addDayReminder">＋ เพิ่มแจ้งเตือน</button><button class="btn primary" id="addDayTask">＋ เพิ่มงานวันนี้</button></div></section></div><div class="modal-backdrop" id="reminderModal"><section class="modal"><h2 id="reminderTitle">ตั้งเวลาแจ้งเตือน</h2><p>ตั้งค่าเฉพาะบัญชีของคุณ</p><div class="field"><label>แจ้งเตือน</label><select id="reminderDays"><option value="none">ไม่แจ้งเตือน</option><option value="inherit">ใช้ค่าเริ่มต้นจากหัวหน้างาน</option><option value="0">วันครบกำหนด</option><option value="1">ก่อน 1 วัน</option><option value="3">ก่อน 3 วัน</option><option value="7">ก่อน 7 วัน</option></select></div><div class="field"><label>เวลาแจ้งเตือน</label><input type="text" id="reminderClock" inputmode="text" maxlength="5" data-clock-entry placeholder="HH:MM" pattern="(?:[01]\\d|2[0-3]):[0-5]\\d" value="09:00"></div><label class="inline-check"><input type="checkbox" id="muteTaskNotifications"> ไม่สนใจการแจ้งเตือนจากงานนี้</label><div class="form-actions"><button type="button" class="btn" id="closeReminder">กลับ</button><button type="button" class="btn primary" id="saveReminder">บันทึก</button></div></section></div>`;
 // Project reminder controls must be bound after renderProject writes its HTML.
 // Keep the handler on #app so both the header and day-modal buttons use one path.
 $('#app').addEventListener('click',event=>{
  const button=event.target.closest?.('#addProjectReminder, #addDayReminder');
  if(!button)return;
  event.preventDefault();
  event.stopPropagation();
  try{
   if(!project.supabaseId){showNotice('โปรเจกต์นี้ยังไม่พร้อมสร้างการแจ้งเตือน');return;}
   calendarSelectedDate=button.id==='addDayReminder'?selectedDay:todayISO();
   openCalendarReminderEditor(null,id);
  }catch(error){
   console.error('Open calendar reminder editor failed:',error);
   showNotice('เปิดหน้าสร้างการแจ้งเตือนไม่สำเร็จ: '+(error?.message||String(error)));
  }
 },true);
 bindBackdropDismiss(); bindNav();bindSideActions();
 let pendingInvitations=[];
 let inviteLinks=[];
 let createdInviteUrl='';
 const canAssignCoOwner=String(project.createdBy||'')===String(authUser?.id);
 const renderMembers=()=>{
  const list=projectMembersFor(id);
  $('#membersList').innerHTML='<div class="members-list-head"><strong>สมาชิกที่เข้าร่วมแล้ว</strong><span>'+list.length+' คน</span></div>'+list.map(m=>`<div class="member-row"><div class="member-avatar">${avatarMarkup(m.name,m.photo,'member-avatar-image')}</div><div class="member-info"><strong>${esc(m.name)}</strong><small>${esc(m.email)}</small></div>${(m.isPrimaryOwner||String(m.supabaseUserId||'')===String(project.createdBy||''))?'<span class="member-role owner">เจ้าของหลัก</span>':m.role==='owner'?(canAssignCoOwner?'<select class="member-role-select" aria-label="เปลี่ยนบทบาทสมาชิก" data-member-role="'+esc(m.supabaseUserId||'')+'" data-current-role="owner" '+(!m.supabaseUserId?'disabled':'')+'><option value="owner" selected>เจ้าของร่วม</option><option value="member">สมาชิก</option></select>':'<span class="member-role owner">เจ้าของร่วม</span>'):isProjectManager(id)?'<select class="member-role-select" aria-label="เปลี่ยนบทบาทสมาชิก" data-member-role="'+esc(m.supabaseUserId||'')+'" data-current-role="'+(m.role==='admin'?'member':esc(m.role))+'" '+(!m.supabaseUserId?'disabled':'')+'><option value="member" '+(m.role==='member'?'selected':'')+'>สมาชิก</option>'+(canAssignCoOwner?'<option value="owner">เจ้าของร่วม</option>':'')+'</select>':'<span class="member-role '+(m.role==='admin'?'member':m.role)+'">สมาชิก</span>'}${m.role!=='owner'&&m.supabaseUserId?'<button class="member-remove" data-remove-member="'+esc(m.supabaseUserId)+'">นำออก</button>':''}</div>`).join('')||'<div class="empty">ยังไม่มีสมาชิกอื่น</div>';
  $('#pendingInvitations').innerHTML=pendingInvitations.length?'<div class="members-list-head"><strong>รอการตอบรับ</strong><span>'+pendingInvitations.length+' รายการ</span></div>'+pendingInvitations.map(inv=>`<div class="member-row"><div class="member-avatar">✉</div><div class="member-info"><strong>${esc(inv.email)}</strong><small>หมดอายุ ${formatDateValue(inv.expires_at)}</small></div><span class="member-status pending">รอตอบรับ</span><button class="member-remove" data-revoke-invitation="${esc(inv.id)}">ยกเลิก</button></div>`).join(''):'';
  $('#inviteLinkResult').innerHTML=createdInviteUrl?`<div class="field invite-link-result"><label>ลิงก์เชิญ (คัดลอกแล้วส่งให้เพื่อนได้)</label><input id="inviteLinkUrl" type="url" readonly value="${esc(createdInviteUrl)}"><button class="btn" type="button" id="copyInviteLink">คัดลอกลิงก์</button></div>`:'';
  $('#inviteLinksList').innerHTML=inviteLinks.length?'<div class="members-list-head"><strong>ลิงก์ที่ยังใช้งานได้</strong><span>'+inviteLinks.length+' รายการ</span></div>'+inviteLinks.map(link=>`<div class="member-row"><div class="member-avatar">↗</div><div class="member-info"><strong>ใช้แล้ว ${link.uses_count}/${link.max_uses} ครั้ง</strong><small>หมดอายุ ${formatDateValue(link.expires_at)}</small></div><span class="member-status pending">ใช้งานได้</span><button class="member-remove" data-revoke-link="${esc(link.id)}">ยกเลิก</button></div>`).join(''):'';
  $('#copyInviteLink')?.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(createdInviteUrl);showNotice('คัดลอกลิงก์แล้ว');}catch(_){const input=$('#inviteLinkUrl');input?.select();showNotice('คัดลอกอัตโนมัติไม่ได้ กรุณาคัดลอกลิงก์จากช่องนี้');}});
  $('#createInviteLink')?.addEventListener('click',async()=>{const button=$('#createInviteLink');if(!isProjectManager(id))return showNotice('เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้น');button.disabled=true;button.textContent='กำลังสร้างลิงก์...';try{const result=await callProjectInvitations({action:'create_link',projectId:project.supabaseId,maxUses:Number($('#inviteLinkUses').value),expiresInDays:Number($('#inviteLinkExpiry').value)});createdInviteUrl=result.inviteUrl;const data=await syncProjectMembers(project,id);pendingInvitations=data.invitations||[];inviteLinks=data.inviteLinks||[];renderMembers();showNotice('สร้างลิงก์เชิญแล้ว');}catch(error){showNotice('สร้างลิงก์เชิญไม่สำเร็จ: '+error.message);}finally{const current=$('#createInviteLink');if(current){current.disabled=false;current.textContent='สร้างลิงก์เชิญ';}}});
  $$('[data-revoke-link]').forEach(button=>button.onclick=async()=>{try{await callProjectInvitations({action:'revoke_link',projectId:project.supabaseId,linkId:button.dataset.revokeLink});const data=await syncProjectMembers(project,id);pendingInvitations=data.invitations||[];inviteLinks=data.inviteLinks||[];renderMembers();showNotice('ยกเลิกลิงก์เชิญแล้ว');}catch(error){showNotice('ยกเลิกลิงก์ไม่สำเร็จ: '+error.message);}});
  $$('[data-member-role]').forEach(select=>select.onchange=async()=>{
   const previous=select.dataset.currentRole||select.value;
   try{
    select.disabled=true;
    await callProjectInvitations({action:'update_role',projectId:project.supabaseId,userId:select.dataset.memberRole,role:select.value});
    const data=await syncProjectMembers(project,id);
    pendingInvitations=data.invitations||[];inviteLinks=data.inviteLinks||[];renderMembers();
    showNotice('เปลี่ยนบทบาทสมาชิกแล้ว');
   }catch(error){
    select.value=previous;
    showNotice('เปลี่ยนบทบาทไม่สำเร็จ: '+error.message);
   }finally{select.disabled=false;}
  });
  $$('[data-remove-member]').forEach(button=>button.onclick=async()=>{
   if(!isProjectManager(id))return showNotice('เฉพาะผู้ดูแลโปรเจกต์เท่านั้น');
   try{await callProjectInvitations({action:'remove',projectId:project.supabaseId,userId:button.dataset.removeMember});const data=await syncProjectMembers(project,id);pendingInvitations=data.invitations||[];inviteLinks=data.inviteLinks||[];renderMembers();showNotice('นำสมาชิกออกแล้ว');}
   catch(error){showNotice('นำสมาชิกออกไม่สำเร็จ: '+error.message);}
  });
  $$('[data-revoke-invitation]').forEach(button=>button.onclick=async()=>{
   try{await callProjectInvitations({action:'revoke',projectId:project.supabaseId,invitationId:button.dataset.revokeInvitation});const data=await syncProjectMembers(project,id);pendingInvitations=data.invitations||[];inviteLinks=data.inviteLinks||[];renderMembers();showNotice('ยกเลิกคำเชิญแล้ว');}
   catch(error){showNotice('ยกเลิกคำเชิญไม่สำเร็จ: '+error.message);}
  });
 };
 const openRenameProject=()=>{if(!isProjectManager(id))return showNotice('เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้น');$('#renameProjectName').value=project.name||'';showModalStep('renameProjectModal');};
 $('#projectTitleEdit')?.addEventListener('click',openRenameProject);
 $('#projectTitleEdit')?.addEventListener('keydown',event=>{if(event.target.closest('button'))return;if(event.key==='Enter'||event.key===' '){event.preventDefault();openRenameProject();}});
 $('#renameProjectPencil')?.addEventListener('click',event=>{event.stopPropagation();openRenameProject();});
 $('#cancelRenameProject')?.addEventListener('click',()=>closeModalStep('renameProjectModal'));
 $('#renameProjectForm')?.addEventListener('submit',async event=>{event.preventDefault();if(!isProjectManager(id))return showNotice('เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้น');const name=$('#renameProjectName').value.trim();if(!name||name.length>60)return showNotice('ชื่อโปรเจกต์ต้องมีความยาว 1–60 ตัวอักษร');const button=$('#saveProjectName');button.disabled=true;try{await callProjectInvitations({action:'rename_project',projectId:project.supabaseId,name});project.name=name;save();closeModalStep('renameProjectModal');renderProject();showNotice('เปลี่ยนชื่อโปรเจกต์แล้ว');}catch(error){showNotice('เปลี่ยนชื่อโปรเจกต์ไม่สำเร็จ: '+error.message);}finally{button.disabled=false;}});
 $('#deleteProject')?.addEventListener('click',()=>{if(!isProjectManager(id))return showNotice('เฉพาะเจ้าของโปรเจกต์เท่านั้นที่ลบได้');askConfirm('ต้องการลบโปรเจกต์ "'+project.name+'" ใช่ไหม? ข้อมูลจะถูกซ่อนและยังเก็บไว้',async()=>{project.deletedAt=new Date().toISOString();save();try{await persistProjectToSupabase(project);}catch(error){showNotice('ซ่อนโปรเจกต์ในเครื่องแล้ว แต่ซิงก์ไป Supabase ไม่สำเร็จ: '+error.message);}location.href='index.html';});});
 $('#manageMembers').onclick=async()=>{showModalStep('membersModal');try{const data=await syncProjectMembers(project,id);pendingInvitations=data.invitations||[];inviteLinks=data.inviteLinks||[];createdInviteUrl='';renderMembers();}catch(error){showNotice('โหลดสมาชิกไม่สำเร็จ: '+error.message);}};
 $('#closeMembers').onclick=()=>closeModalStep('membersModal');
 $('#inviteMemberForm').onsubmit=async e=>{
  e.preventDefault();
  if(!isProjectManager(id)){showNotice('เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้น');return;}
  const form=e.currentTarget,values=new FormData(form),email=String(values.get('email')||'').trim().toLowerCase(),button=$('#inviteMemberSubmit');
  if(!email)return;
  button.disabled=true;button.textContent='กำลังส่งคำเชิญ...';
  try{
   const inviteResult=await callProjectInvitations({action:'invite',projectId:project.supabaseId,email,role:'member'});
   form.reset();
   const data=await syncProjectMembers(project,id);pendingInvitations=data.invitations||[];inviteLinks=data.inviteLinks||[];renderMembers();
   showNotice(inviteResult.delivery==='in_app'?'บันทึกคำเชิญแล้ว แต่ส่งอีเมลไม่สำเร็จ ผู้รับจะเห็นคำเชิญใน Taskspace เมื่อเข้าสู่ระบบด้วยอีเมลนี้':'ส่งคำเชิญไปยัง '+email+' แล้ว');
  }catch(error){showNotice('ส่งคำเชิญไม่สำเร็จ: '+error.message);}
  finally{button.disabled=false;button.textContent='ส่งคำเชิญ';}
 };
 bindCalendarReminderActions(id);
 
  $('#prevMonth').onclick=()=>{viewDate=new Date(year,month-(calendarViewMode==='year'?12:1),1);renderProject();};$('#nextMonth').onclick=()=>{viewDate=new Date(year,month+(calendarViewMode==='year'?12:1),1);renderProject();};$('#todayBtn').onclick=()=>{viewDate=new Date();calendarViewMode='month';renderProject();};$('#monthViewBtn').onclick=()=>{calendarViewMode='month';renderProject();};$('#yearViewBtn').onclick=()=>{calendarViewMode='year';renderProject();};$$('[data-open-year-month]').forEach(button=>button.onclick=()=>{viewDate=new Date(year,Number(button.dataset.openYearMonth),1);calendarViewMode='month';renderProject();});
 let memberOptions=[],choiceMarkupVersion=0,renderedChoiceVersion=-1;
 function refreshProjectActionContext(){memberOptions=projectMembersFor(id).filter(member=>{const userId=member.supabaseUserId||(/^[0-9a-f-]{36}$/i.test(String(member.id))?String(member.id):'');return Boolean(userId&&!member.isPrimaryOwner&&userId!==String(project.createdBy||''));});choiceMarkupVersion++;}
 refreshProjectActionContext();
 function renderChoices(container,name,selected=[]){
  const host=$(container),selectedSet=new Set(selected.map(x=>String(x).toLowerCase()));
  if(host.dataset.choiceVersion!==String(choiceMarkupVersion)){
   const makeOptions=field=>{const unique=new Map();memberOptions.forEach(member=>{const userId=member.supabaseUserId||(/^[0-9a-f-]{36}$/i.test(String(member.id))?String(member.id):'');const email=String(member.email||'').trim().toLowerCase();const identity=email||('user:'+userId);if(userId&&!unique.has(identity))unique.set(identity,{...member,identity,email});});return [...unique.values()].map(m=>`<label class="choice-item"><input type="checkbox" name="${field}" value="${esc(m.identity)}"><span>${esc(m.name||m.email||'สมาชิก')} <small>${esc(m.email||'สมาชิกโปรเจกต์')}</small></span></label>`).join('')||'<small>ยังไม่มีลูกทีมในโปรเจกต์นี้ที่เลือกได้</small>';};
   host.innerHTML=makeOptions(name);host.dataset.choiceVersion=String(choiceMarkupVersion);
  }
  $$('input[name="'+name+'"]',host).forEach(input=>{input.checked=selectedSet.has(input.value.toLowerCase());});
 }

 function normalizeTaskColor(value){
  const color=String(value||'').trim();
  return /^#[0-9a-f]{6}$/i.test(color)?color.toLowerCase():'';
 }
 function setColor(value){
  const color=normalizeTaskColor(value);
  if(!color)return;
  const form=$('#taskForm');
  const colorField=form?.elements?.namedItem('color');
  if(colorField)colorField.value=color;
  const host=$('#colorPicker');
  if(!host)return;
  $$('[data-pick-color]',host).forEach(button=>button.classList.toggle('selected',button.dataset.pickColor.toLowerCase()===color));
  const picker=host.querySelector('#customColor');
  if(picker&&picker.value!==color)picker.value=color;
 }
 function renderColorPicker(selected='#2878e5'){
  const host=$('#colorPicker');
  if(!host)return;
  const color=normalizeTaskColor(selected)||'#2878e5';
  const recent=recentColors.slice(0,4),signature=recent.join('|')+'::'+palette.join('|');
  if(host.dataset.signature!==signature||!host.querySelector('#customColor')){
   host.innerHTML=`<div class="recent-color-row"><b>ใช้ล่าสุด</b>${recent.map(c=>`<button type="button" class="color-swatch" data-pick-color="${c}" style="--swatch:${c}" title="${c}"></button>`).join('')||'<small>ยังไม่มี</small>'}</div><div class="standard-color-grid">${palette.map(c=>`<button type="button" class="color-swatch" data-pick-color="${c}" style="--swatch:${c}" title="${c}"></button>`).join('')}</div><div class="field color-wheel-field"><label>วงล้อสี / สีที่กำหนดเอง</label><input type="color" id="customColor"></div>`;
   host.dataset.signature=signature;
  }
  if(host.dataset.eventsBound!=='true'){
   host.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-pick-color]');
    if(button&&host.contains(button))setColor(button.dataset.pickColor);
   });
   host.addEventListener('input',event=>{
    if(event.target.matches?.('#customColor'))setColor(event.target.value);
   });
   host.dataset.eventsBound='true';
  }
  $$('[data-pick-color]',host).forEach(button=>button.classList.toggle('selected',button.dataset.pickColor.toLowerCase()===color));
  const picker=host.querySelector('#customColor');
  if(picker)picker.value=color;
 }
 let editingTask=null,taskFormSaving=false,initialTaskReminderSettings=null;
 function readTaskReminderSettings(isManager){
  return {
   days:$('#taskPersonalReminderDays')?.value||'inherit',
   time:(isManager?$('#reminderTime'):$('#taskPersonalReminderTime'))?.value||'09:00',
   muted:Boolean($('#taskCreateMuteNotifications')?.checked)
  };
 }
 function sameTaskReminderSettings(left,right){
  return Boolean(left&&right&&left.days===right.days&&left.time===right.time&&left.muted===right.muted);
 }
 function commitTaskPreferences(taskId,preferences){
  taskPreferences[currentEmail()]??={};
  taskPreferences[currentEmail()][taskId]={...preferences};
  write('ts_task_preferences',taskPreferences);
 }
 async function refreshTaskAssigneeOptions(){
 if(project.supabaseId){
  try{
   const result=await syncProjectMembers(project,id);
   const members=Array.isArray(result.members)?result.members:[];

   if(members.length){
    projectMembers=projectMembers.filter(member=>{
     return Number(member.projectId)!==Number(id);
    });

    members.forEach(member=>{
     const userId=member.userId||member.id;

     projectMembers.push({
      id:userId,
      supabaseUserId:userId,
      projectId:id,
      name:member.name||member.email||'สมาชิก',
      email:String(member.email||'').trim().toLowerCase(),
      photo:member.avatarUrl||'',
      role:member.role||'member',
      isPrimaryOwner:Boolean(member.isPrimaryOwner)||
       String(userId||'')===String(project.createdBy||''),
      status:'accepted'
     });
    });
   }
  }catch(error){
   console.warn('Task assignee member refresh failed:',error);
   showNotice('โหลดรายชื่อลูกทีมไม่สำเร็จ: '+error.message);
  }
 }

 refreshProjectActionContext();
}

function refreshTaskAssigneeChoices(){
 refreshTaskAssigneeOptions().then(()=>{
  const modal=document.getElementById('taskModal');
  if(!modal?.classList.contains('open'))return;

  const selected=$$('input[name="assignees"]',$('#assigneeChoices'))
   .filter(input=>input.checked)
   .map(input=>input.value);

  renderChoices('#assigneeChoices','assignees',selected);
 });
}

async function openCreate(date=todayISO()){
 editingTask=null;
 initialTaskReminderSettings=null;

 const form=$('#taskForm');
 form.reset();

 document.querySelectorAll('#taskForm .field').forEach(field=>{
  field.style.display='';
 });

 $('#taskForm .form-grid').style.display='';

 if($('#personalEditTimeField')){
  $('#personalEditTimeField').style.display='none';
 }

 const fields=form.elements;
 fields.date.value=formatDate(date);
 fields.deadline.value=formatDate(date);
 updateTaskDateHint();
 fields.reminder.value='1';
 fields.reminderTime.value='09:00';
 fields.color.value='#2878e5';

 $('#taskModalTitle').textContent='สร้างงาน';
 $('#taskModalSubtitle').textContent=isProjectManager(id)
  ?'กำหนดรายละเอียดและเลือกผู้มีสิทธิ์แก้ไขงาน'
  :'กำหนดรายละเอียดงาน';
 $('#saveTaskBtn').textContent='สร้างงาน';
 $('#deleteTask').style.display='none';
 $('#personalReminderSettings').style.display='none';
 $('#taskCreateMuteField').style.display='';
 $('#taskCreateMuteNotifications').checked=false;

 const assigneeField=$('#assigneeChoices')?.closest('.field');
 if(assigneeField){
  assigneeField.style.display=isProjectManager(id)?'':'none';
 }

 renderChoices('#assigneeChoices','assignees',[currentEmail()]);
 renderColorPicker();

 if(document.getElementById('dayModal')?.classList.contains('open')){
  showModalStep('taskModal','dayModal');
 }else{
  showModalStep('taskModal');
 }

 refreshTaskAssigneeChoices();
}


async function openEdit(task){
 if(!canSeeTask(task)){
  showNotice('คุณไม่มีสิทธิ์ดูงานนี้');
  return;
 }

 const isManager=isTaskManager(task);
 const canEditDetails=canEditTask(task);
 editingTask=task;

 const form=$('#taskForm');
 const fields=form.elements;
 const taskPreferences=myTaskPrefs(task);
 const projectSettings=projects.find(item=>Number(item.id)===Number(task.projectId));

 // Populate the form once; visibility below controls which parts this user may edit.
 fields.title.value=task.title;
 fields.desc.value=task.desc||'';
 fields.date.value=formatDate(task.date||todayISO());
 fields.deadline.value=formatDate(task.deadline||task.date||todayISO());
 updateTaskDateHint();
 fields.reminder.value=task.reminder||'none';
 fields.reminderTime.value=taskPreferences.time||projectSettings?.reminderTime||'09:00';
 fields.color.value=task.color||'#2878e5';

 $('#taskPersonalReminderDays').value=taskPreferences.days??'inherit';
 $('#taskPersonalReminderTime').value=taskPreferences.time||'09:00';
 $('#taskCreateMuteNotifications').checked=Boolean(taskPreferences.muted);

 $('#taskModalTitle').textContent='แก้ไขงาน';
 $('#taskModalSubtitle').textContent=isManager
  ?'แก้ไขรายละเอียดและกำหนดผู้มีสิทธิ์แก้ไขงานได้'
  :canEditDetails
   ?'แก้ไขรายละเอียดงานนี้ได้ แต่เปลี่ยนผู้มีสิทธิ์แก้ไขไม่ได้'
   :'แก้ไขได้เฉพาะสีและการแจ้งเตือนส่วนตัว';

 $('#saveTaskBtn').textContent='บันทึก';
 $('#deleteTask').style.display=isManager?'inline-block':'none';

 renderChoices('#assigneeChoices','assignees',task.assignees||[]);
 renderColorPicker(fields.color.value);

 // Keep the optional personal-time control available for older layouts.
 let personalTime=$('#personalEditTime');
 if(!personalTime){
  const field=document.createElement('div');
  field.className='field';
  field.id='personalEditTimeField';
  field.innerHTML='<label for="personalEditTime">เวลาแจ้งเตือน</label><input type="text" id="personalEditTime" inputmode="numeric" maxlength="5" data-clock-entry placeholder="HH:MM" pattern="(?:[01]\\d|2[0-3]):[0-5]\\d" value="09:00">';
  $('#colorPicker').closest('.field').after(field);
  personalTime=$('#personalEditTime');
 }

 personalTime.value=taskPreferences.time||projectSettings?.reminderTime||'09:00';
 initialTaskReminderSettings=readTaskReminderSettings(isManager);

 // Project managers can edit every field and manage the editor list.
 // Task editors can edit task details, but cannot change the editor list.
 // Other project members can still customize their personal color/reminders.
 document.querySelectorAll('#taskForm .field').forEach(field=>{
  field.style.display=canEditDetails?'':'none';
 });

 $('#colorPicker').closest('.field').style.display='';
 $('#personalEditTimeField').style.display='none';
 $('#taskForm .form-grid').style.display=canEditDetails?'':'none';
 $('#reminderTimeField').style.display=isManager?'':'none';
 $('#personalReminderSettings').style.display=isManager?'none':'';

 const assigneeField=$('#assigneeChoices')?.closest('.field');
 if(assigneeField){
  assigneeField.style.display=isManager?'':'none';
 }

 $('#taskCreateMuteField').style.display='';
 $('#deleteTask').style.display=isManager?'inline-block':'none';

 if(document.getElementById('dayModal')?.classList.contains('open')){
  showModalStep('taskModal','dayModal');
 }else{
  showModalStep('taskModal');
 }

 refreshTaskAssigneeChoices();
}

function bindDayTaskActions(){
 $$('[data-progress-task]').forEach(button=>{
  button.onclick=()=>{
   const task=tasks.find(item=>String(item.id)===button.dataset.progressTask);

   if(!task||!canUpdateProgress(task)){
    showNotice('คุณไม่มีสิทธิ์อัปเดตความคืบหน้างานนี้');
    return;
   }

   askNumber(
    'ใส่เปอร์เซ็นต์ความคืบหน้าของงาน',
    String(progressOf(task)),
    async value=>{
     const progress=Number(value);

     if(!Number.isInteger(progress)||progress<0||progress>100){
      showNotice('กรุณาใส่ตัวเลขตั้งแต่ 0 ถึง 100');
      return;
     }

     try{
      await updateOwnTaskProgress(task,progress);
      showDayTasks(selectedDay);
     }catch(error){
      showNotice('บันทึกความคืบหน้าไม่สำเร็จ: '+error.message);
     }
    }
   );
  };
 });

 $$('[data-open-edit]').forEach(button=>{
  button.onclick=()=>{
   const task=tasks.find(item=>String(item.id)===button.dataset.openEdit);
   if(task)openEdit(task);
  };
 });

 $$('[data-submit-task]').forEach(button=>{
  button.onclick=()=>{
   const task=tasks.find(item=>String(item.id)===button.dataset.submitTask);
   submitTask(task);
  };
 });

 $$('[data-personal-color]').forEach(input=>{
  input.onchange=()=>{
   setMyTaskPref(Number(input.dataset.personalColor),'color',input.value);
   showDayTasks(selectedDay);
  };
 });

 $$('[data-personal-reminder]').forEach(input=>{
  input.onchange=()=>{
   const taskId=Number(input.dataset.personalReminder);
   const task=tasks.find(item=>Number(item.id)===taskId);

   setMyTaskPref(taskId,'days',input.value);

   persistTaskNotificationPreference(task)
    .catch(error=>{
     showNotice('ซิงก์การตั้งค่าแจ้งเตือนไม่สำเร็จ: '+error.message);
    });
  };
 });

 $$('[data-personal-time]').forEach(input=>{
  input.onchange=()=>{
   const taskId=Number(input.dataset.personalTime);
   const task=tasks.find(item=>Number(item.id)===taskId);

   setMyTaskPref(taskId,'time',input.value);

   persistTaskNotificationPreference(task)
    .catch(error=>{
     showNotice('ซิงก์เวลาแจ้งเตือนไม่สำเร็จ: '+error.message);
    });
  };
 });

 $$('[data-reset-personal-time]').forEach(button=>{
  button.onclick=()=>{
   const preferences=taskPreferences[currentEmail()]?.[button.dataset.resetPersonalTime];

   if(preferences){
    delete preferences.time;
   }

   save();
   showDayTasks(selectedDay);
  };
 });
}
function showDayTasks(date){
 selectedDay=date;
 const list=visibleTasks.filter(t=>t.date<=selectedDay&&t.deadline>=selectedDay);
 const reminders=calendarReminders.filter(item=>item.project_id===project.supabaseId&&localCalendarDateKey(item.remind_at)===selectedDay).sort((a,b)=>Number(isCalendarReminderDismissed(a))-Number(isCalendarReminderDismissed(b))||new Date(a.remind_at)-new Date(b.remind_at));
 const activeReminders=reminders.filter(item=>!isCalendarReminderDismissed(item)).length;
 const taskSection='<section class="day-agenda-section"><h3>งาน <span>'+list.length+'</span></h3>'+(list.map(t=>taskDetailCard(t)).join('')||'<div class="empty">ไม่มีงานในวันนี้</div>')+'</section>';
 const reminderSection='<section class="day-agenda-section day-reminder-agenda"><h3>การแจ้งเตือน <span>'+reminders.length+'</span></h3>'+(reminders.map((item,index)=>{const owner=item.created_by===authUser?.id,dismissed=isCalendarReminderDismissed(item);return (dismissed&&index===activeReminders?'<p class="day-reminder-dismissed-label">รายการที่ไม่สนใจ</p>':'')+'<article class="day-reminder-card '+(dismissed?'is-dismissed':'')+'"><div class="day-reminder-time">'+new Date(item.remind_at).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit',hour12:false})+'</div><div class="day-reminder-content"><b>'+esc(item.title)+'</b>'+(item.details?'<p>'+esc(item.details)+'</p>':'')+'<small>'+(dismissed?'ไม่สนใจแล้ว · ':'')+(owner?'สร้างโดยคุณ':'สร้างโดยสมาชิก')+'</small></div>'+'<div class="day-reminder-actions"><button type="button" class="btn small" data-view-day-reminder="'+esc(item.id)+'">'+(owner?'ดู / แก้ไข':'ดู')+'</button></div>'+'</article>';}).join('')||'<div class="empty">ไม่มีการแจ้งเตือนในวันนี้</div>')+'</section>';
 $('#dayTitle').textContent='รายการวันที่ '+formatDate(selectedDay);
 $('#dayTasks').innerHTML='<div class="day-agenda">'+taskSection+reminderSection+'</div>';
 showModalStep('dayModal');bindDayTaskActions();
 $$('[data-view-day-reminder]').forEach(button=>button.onclick=()=>{
  const item=calendarReminders.find(reminder=>reminder.id===button.dataset.viewDayReminder);
  if(!item)return;
  if(item.created_by===authUser?.id){openCalendarReminderEditor(item,id);return;}
  let viewer=document.getElementById('calendarReminderViewModal');
  if(!viewer){viewer=document.createElement('div');viewer.id='calendarReminderViewModal';viewer.className='modal-backdrop';document.body.appendChild(viewer);}
  viewer.innerHTML='<section class="modal calendar-reminder-modal"><h2>'+esc(item.title)+'</h2><p>'+esc(item.details||'ไม่มีคำอธิบาย')+'</p><p><b>วันที่:</b> '+formatDate(localCalendarDateKey(item.remind_at))+'</p><p><b>เวลา:</b> '+new Date(item.remind_at).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit',hour12:false})+'</p><p class="theme-help">คุณเป็นผู้รับแจ้งเตือน จึงดูรายละเอียดได้ แต่แก้ไขรายการนี้ไม่ได้</p><div class="form-actions"><button type="button" class="btn" data-close-reminder-view>ปิด</button></div></section>';
  viewer.classList.add('open');
  viewer.querySelector('[data-close-reminder-view]').onclick=()=>viewer.classList.remove('open');
  viewer.onclick=event=>{if(event.target===viewer)viewer.classList.remove('open');};
 });
}
  $('#closeDay').onclick=()=>closeModalStep('dayModal',false);
 // Delegate calendar and create-task clicks from the stable app root.
 $('#app').onclick=event=>{
  const createButton=event.target.closest?.('#newTask');
  if(createButton){
   event.preventDefault();
   refreshProjectActionContext();
   openCreate();
   return;
  }

  const addDayButton=event.target.closest?.('#addDayTask');
  if(addDayButton){
   event.preventDefault();
   refreshProjectActionContext();
   openCreate(selectedDay);
   return;
  }
 };
 const calendarGrid=$('#app').querySelector('.calendar-grid');
 calendarGrid?.addEventListener('click',event=>{
  const day=event.target.closest?.('.day[data-date]');
  if(!day)return;
  event.preventDefault();
  event.stopPropagation();
  showDayTasks(day.dataset.date);
 },true);
 $$('[data-close-task]').forEach(b=>b.onclick=()=>closeModalStep('taskModal'));
 $('#taskForm').elements.date.addEventListener('change',updateTaskDateHint);
 $('#taskForm').elements.deadline.addEventListener('change',updateTaskDateHint);
 $('#taskForm').onsubmit=async event=>{
 event.preventDefault();

 // Prevent duplicate submissions while the database request is in flight.
 if(taskFormSaving)return;

 const form=event.currentTarget;
 const formData=new FormData(form);
 const formElements=form.elements;
 const isEditing=Boolean(editingTask);
 const isManager=isEditing
  ?isTaskManager(editingTask)
  :isProjectManager(id);
 const color=normalizeTaskColor(formElements.namedItem('color')?.value);

 if(!color){
  showNotice('กรุณาเลือกสีงานที่ถูกต้อง');
  return;
 }

 if(isEditing&&!canSeeTask(editingTask)){
  showNotice('คุณไม่มีสิทธิ์แก้ไขงานนี้');
  return;
 }

 const reminderSettings=readTaskReminderSettings(!isEditing||isManager);
 if(!validClock(reminderSettings.time)){
  showNotice('กรุณากรอกเวลาให้ถูกต้อง เช่น 09:30 หรือ 18:45');
  return;
 }

 const setSaving=isSaving=>{
  taskFormSaving=isSaving;

  const button=$('#saveTaskBtn');
  if(button){
   button.disabled=isSaving;
  }

  form.setAttribute('aria-busy',String(isSaving));
 };

 // Members who cannot edit this task may still change personal preferences.
 if(isEditing&&!canEditTask(editingTask)){
  const reminderChanged=!sameTaskReminderSettings(
   initialTaskReminderSettings,
   reminderSettings
  );
  const nextPreferences={
   ...myTaskPrefs(editingTask),
   color
  };

  if(reminderChanged){
   Object.assign(nextPreferences,reminderSettings);
  }

  setSaving(true);

  try{
   // A color-only change should not depend on the notification API.
   if(reminderChanged){
    await persistTaskNotificationPreference(editingTask,nextPreferences);
   }

   commitTaskPreferences(editingTask.id,nextPreferences);
   save();

   const returnToDay=$('#taskModal').dataset.returnModal==='dayModal';
   closeModalStep('taskModal',false);
   renderProject();

   if(returnToDay){
    document.querySelector('.day[data-date="'+selectedDay+'"]')?.click();
   }

   showNotice('บันทึกสีและเวลาแจ้งเตือนส่วนตัวแล้ว');
  }catch(error){
   showNotice('บันทึกการตั้งค่าส่วนตัวไม่สำเร็จ: '+error.message);
  }finally{
   setSaving(false);
  }

  return;
 }

 const taskDate=parseDisplayDate(formData.get('date'));
 const taskDeadline=parseDisplayDate(formData.get('deadline'));

 if(!taskDate||!taskDeadline){
  showNotice('กรุณากรอกวันที่เป็น วว/ดด/ปป เช่น 27/12/26');
  return;
 }

 if(taskDeadline<taskDate){
  showNotice('วันที่ต้องส่งไม่ควรก่อนวันที่เริ่ม');
  return;
 }

 // Only project managers can grant or revoke task-edit access.
 const canManageEditors=isProjectManager(id);
 const assignees=canManageEditors
  ?$$('input[name="assignees"]:checked',form).map(input=>input.value)
  :isEditing
   ?[...(editingTask.editors||editingTask.assignees||[])]
   :[currentEmail()];

 const data={
  title:String(formData.get('title')||'').trim(),
  desc:String(formData.get('desc')||''),
  date:taskDate,
  deadline:taskDeadline,
  taskManager:'',
  taskManagers:[],
  assignees,
  workers:assignees.slice(),
  reminder:String(formData.get('reminder')||'none'),
  color,
  projectId:id
 };

 if(!data.title){
  showNotice('กรุณากรอกชื่องาน');
  return;
 }

 const previousTask=isEditing
  ?JSON.parse(JSON.stringify(editingTask))
  :null;
 const previousPreferences=isEditing
  ?{...myTaskPrefs(editingTask)}
  :{};

 if(isEditing){
  Object.assign(editingTask,data);
 }else{
  tasks.push({
   id:Date.now(),
   ...data,
   status:'todo',
   progress:0
  });
 }

 const savedTask=editingTask||tasks[tasks.length-1];
 const nextPreferences={
  ...previousPreferences,
  time:reminderSettings.time,
  ...(isEditing
   ?{
     days:reminderSettings.days,
     muted:reminderSettings.muted
    }
   :{
     muted:Boolean($('#taskCreateMuteNotifications')?.checked)
    })
 };
 const reminderChanged=!isEditing||
  !sameTaskReminderSettings(initialTaskReminderSettings,reminderSettings);

 setSaving(true);

 try{
  await persistTaskToSupabase(savedTask,project);
 }catch(error){
  // Restore the previous local task if the core task write fails.
  if(previousTask){
   Object.assign(editingTask,previousTask);
  }else{
   tasks=tasks.filter(task=>task!==savedTask);
  }

  save();
  showNotice('บันทึกงานไม่สำเร็จ: '+error.message);
  setSaving(false);
  return;
 }

 // Notification preferences are isolated from the task write.
 commitTaskPreferences(savedTask.id,nextPreferences);

 if(reminderChanged){
  try{
   await persistTaskNotificationPreference(savedTask,nextPreferences);
  }catch(error){
   showNotice('บันทึกงานแล้ว แต่ซิงก์การตั้งค่าแจ้งเตือนไม่สำเร็จ: '+error.message);
  }
 }

 recentColors=[
  color,
  ...recentColors.filter(item=>item!==color)
 ].slice(0,4);

 save();

 const returnToDay=$('#taskModal').dataset.returnModal==='dayModal';
 closeModalStep('taskModal',false);
 renderProject();

 if(returnToDay){
  document.querySelector('.day[data-date="'+selectedDay+'"]')?.click();
 }

 setSaving(false);
};
$('#deleteTask').onclick=()=>{
 if(!editingTask||!isProjectManager(editingTask.projectId)){
  showNotice('คุณไม่มีสิทธิ์ลบงานนี้');
  return;
 }

 askConfirm('ต้องการลบงานนี้ใช่ไหม?',async()=>{
  try{
   if(editingTask.supabaseId){
    const {error}=await taskspaceSupabase
     .from('tasks')
     .update({deleted_at:new Date().toISOString()})
     .eq('id',editingTask.supabaseId);

    if(error)throw error;
   }

   tasks=tasks.filter(task=>task.id!==editingTask.id);
   save();
   renderProject();
  }catch(error){
   showNotice('ลบงานไม่สำเร็จ: '+error.message);
  }
 });
};

$$('[data-submit-task]').forEach(b=>b.onclick=()=>submitTask(tasks.find(t=>String(t.id)===b.dataset.submitTask)));
 $$('[data-open-edit]').forEach(b=>b.onclick=()=>{const t=tasks.find(t=>String(t.id)===b.dataset.openEdit);if(t)openEdit(t);});
 $$('[data-progress-task]').forEach(b=>b.onclick=()=>{const t=tasks.find(t=>String(t.id)===b.dataset.progressTask);if(!t||!canUpdateProgress(t))return showNotice('คุณไม่มีสิทธิ์อัปเดตความคืบหน้างานนี้');askNumber('ใส่เปอร์เซ็นต์ความคืบหน้าของคุณ',String(currentTaskProgress(t)),async value=>{const n=Number(value);if(!Number.isInteger(n)||n<0||n>100)return showNotice('กรุณาใส่ตัวเลขตั้งแต่ 0 ถึง 100');try{await updateOwnTaskProgress(t,n);renderProject();}catch(error){showNotice('บันทึกความคืบหน้าไม่สำเร็จ: '+error.message);}});});
 $$('[data-personal-color]').forEach(el=>el.onchange=()=>{setMyTaskPref(Number(el.dataset.personalColor),'color',el.value);renderProject();});
 $$('[data-personal-reminder]').forEach(el=>el.onchange=()=>{setMyTaskPref(Number(el.dataset.personalReminder),'days',el.value);renderProject();});
 $$('[data-personal-time]').forEach(el=>el.onchange=()=>{setMyTaskPref(Number(el.dataset.personalTime),'time',el.value);save();});
 $$('[data-reset-personal-time]').forEach(el=>el.onclick=()=>{const prefs=taskPreferences[currentEmail()]?.[el.dataset.resetPersonalTime];if(prefs)delete prefs.time;save();renderProject();});
 $('#closeSubmit').onclick=()=>closeModalStep('submitModal');
 const taskParams=new URLSearchParams(location.search),urlTask=taskParams.get('task');if(urlTask){taskParams.delete('task');const cleanQuery=taskParams.toString();history.replaceState({},'',location.pathname+(cleanQuery?'?'+cleanQuery:'')+location.hash);const t=projectTasks.find(x=>String(x.id)===urlTask);if(t)openEdit(t);}
 if(requestedReminder&&requestedReminder.project_id===project.supabaseId){const cleanUrl=new URL(location.href);cleanUrl.searchParams.delete('reminder');history.replaceState({},'',cleanUrl.pathname+cleanUrl.search+cleanUrl.hash);const reminderDateKey=localCalendarDateKey(requestedReminder.remind_at);const parts=reminderDateKey.split('-').map(Number);viewDate=new Date(parts[0],parts[1]-1,1);selectedDay=reminderDateKey;calendarSelectedDate=reminderDateKey;showDayTasks(reminderDateKey);}
}
function taskDetailCard(task){
 const percent=overallProgress(task);
 const editors=taskProgressPeople(task);

 return `
  <article class="task-detail-card">
   <div class="task-detail-top">
    <span class="task-color" style="background:${esc(taskColor(task))}"></span>
    <div class="task-detail-title">
     <b>${esc(task.title)}</b>
     <small>${esc(formatDate(task.date))} – ${esc(formatDate(task.deadline))} · ${editors.length} ผู้รับผิดชอบ</small>
    </div>
    <span class="task-percent">${percent}%</span>
   </div>
   <div class="task-progress-row">
    ${progressBar(percent)}
    ${canSubmitTask(task)?'<button class="btn small primary" data-submit-task="'+task.id+'">ส่งงาน</button>':''}
   </div>
   <div class="task-member-progress-list">
    ${editors.map(identity=>{
     const member=projectMembers.find(item=>String(item.email||'').toLowerCase()===String(identity).toLowerCase()||String(item.supabaseUserId||item.id||'')===String(identity).replace(/^user:/,''));
     const memberName=member?.name||identity;
     const memberPercent=memberProgressOf(task,identity);
     const isMe=taskIdentityMatchesCurrentUser(task,identity);
     return '<div class="task-member-progress"><div class="task-member-progress-heading"><span>'+esc(memberName)+(isMe?' (คุณ)':'')+'</span><strong>'+memberPercent+'%</strong></div>'+progressBar(memberPercent)+'</div>';
    }).join('')}
   </div>
   <div class="task-detail-actions">
    ${canUpdateProgress(task)?'<button class="text-button" data-progress-task="'+task.id+'">อัปเดตความคืบหน้าของฉัน</button>':''}
    ${canEditTask(task)?'<button class="text-button" data-open-edit="'+task.id+'">แก้ไข</button>':''}
   </div>
  </article>
 `;
}
async function submitTask(task){
 if(!task)return;
 if(String(task.date||'')>todayISO()){
  showNotice('ยังส่งงานไม่ได้ งานนี้เริ่มได้ตั้งแต่วันที่ '+formatDate(task.date));
  return;
 }
 if(!canSubmitTask(task)){
  showNotice(statusFor(task)==='done'?'งานนี้ถูกส่งเรียบร้อยแล้ว':'คุณไม่มีสิทธิ์ส่งงานนี้');
  return;
 }
 try{
  await updateOwnTaskProgress(task,100);
 }catch(error){
  showNotice('ส่งงานไม่สำเร็จ: '+error.message);
  return;
 }
 notify('ส่งงานแล้ว',`ส่งงาน "${task.title}" เรียบร้อย`,task.id);
 if(document.body.dataset.page==='project')renderProject();
 else renderHome();
 $('#submitMessage').textContent='ส่งงาน "'+task.title+'" เรียบร้อยแล้ว';
 showModalStep('submitModal');
}
function localCalendarDateKey(value){
 const date=value instanceof Date?value:new Date(value);
 if(Number.isNaN(date.getTime()))return '';
 return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
}
async function syncCalendarReminders(){
 if(!authUser)return;
 const {data,error}=await taskspaceSupabase.from('calendar_reminders')
  .select('id,created_by,project_id,visibility,title,details,color,remind_at,created_at,calendar_reminder_recipients(user_id,dismissed_at,removed_at)')
  .is('deleted_at',null).order('remind_at',{ascending:true}).limit(300);
 if(error)throw error;
 const rows=data||[];
 calendarReminders=rows.map(row=>({...row,recipients:(row.calendar_reminder_recipients||[]).filter(item=>!item.removed_at).map(item=>item.user_id)}));
 dismissedCalendarReminderIds=[...new Set(rows.filter(row=>(row.calendar_reminder_recipients||[]).some(item=>item.user_id===authUser.id&&!item.removed_at&&item.dismissed_at)).map(row=>String(row.id)))];
 write('ts_dismissed_calendar_reminders',dismissedCalendarReminderIds);
}
function calendarReminderDays(){
 const year=calendarViewDate.getFullYear(),month=calendarViewDate.getMonth();
 const first=new Date(year,month,1),offset=(first.getDay()+6)%7,total=new Date(year,month+1,0).getDate();
 const cells=[];
 for(let i=0;i<offset;i++)cells.push({date:new Date(year,month,1-offset+i),other:true});
 for(let day=1;day<=total;day++)cells.push({date:new Date(year,month,day),other:false});
 while(cells.length%7)cells.push({date:new Date(year,month+1,cells.length-offset-total+1),other:true});
 return cells;
}
function calendarReminderPanel(projectLocalId=null){
 const scopedProject=projectLocalId?projects.find(p=>Number(p.id)===Number(projectLocalId)):null;
 const scopedReminders=(projectLocalId?calendarReminders.filter(item=>item.project_id===scopedProject?.supabaseId):calendarReminders.filter(item=>!item.project_id)).filter(item=>!isCalendarReminderDismissed(item));
 const days=calendarReminderDays();
 const labels=['จ.','อ.','พ.','พฤ.','ศ.','ส.','อา.'];
 const cells=days.map(({date,other})=>{
  const key=localCalendarDateKey(date),count=scopedReminders.filter(item=>localCalendarDateKey(item.remind_at)===key).length;
  return '<button type="button" class="calendar-reminder-day '+(other?'other ':'')+(key===calendarSelectedDate?'selected ':'')+(key===todayISO()?'today':'')+'" data-reminder-day="'+key+'"><span>'+date.getDate()+'</span>'+(count?'<small>'+count+' รายการ</small>':'')+'</button>';
 }).join('');
 const selected=scopedReminders.filter(item=>localCalendarDateKey(item.remind_at)===calendarSelectedDate)
  .sort((a,b)=>new Date(a.remind_at)-new Date(b.remind_at));
 const rows=selected.map(item=>{
  const owner=item.created_by===authUser.id;
  const project=projects.find(p=>p.supabaseId===item.project_id);
  const names=(item.recipients||[]).map(id=>projectMembers.find(m=>(m.supabaseUserId||m.id)===id)?.name).filter(Boolean);
  return '<article class="calendar-reminder-row"><div class="calendar-reminder-time">'+new Date(item.remind_at).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit',hour12:false})+'</div><div class="calendar-reminder-copy"><b>'+esc(item.title)+'</b>'+(item.details?'<p>'+esc(item.details)+'</p>':'')+'<small>'+(project?'โปรเจกต์: '+esc(project.name):'ส่วนตัว')+' · '+(owner?'สร้างโดยคุณ':'ผู้สร้าง: '+esc(projectMembers.find(m=>(m.supabaseUserId||m.id)===item.created_by)?.name||'สมาชิก'))+(names.length?' · ผู้รับ: '+esc(names.join(', ')):'')+'</small></div>'+'<div class="calendar-reminder-actions">'+(owner?'<button type="button" class="text-button" data-edit-calendar-reminder="'+item.id+'">แก้ไข</button><button type="button" class="text-button delete-action" data-delete-calendar-reminder="'+item.id+'">ลบ</button>':'')+'</div></article>';
 }).join('');
 return '<section class="calendar-reminders-panel"><div class="calendar-reminders-heading"><div><div class="eyebrow">ปฏิทินแจ้งเตือน</div><h2>กำหนดการแจ้งเตือน'+(scopedProject?' · '+esc(scopedProject.name):'ส่วนตัว')+'</h2><p class="sub">แจ้งเตือนแยกจาก To-do และเลือกสมาชิกที่ต้องการให้เห็นได้</p></div><button type="button" class="btn primary" id="addCalendarReminder">＋ เพิ่มการแจ้งเตือน</button></div><div class="calendar-reminder-toolbar"><button type="button" class="btn" id="calendarReminderPrev">‹</button><strong>'+calendarViewDate.toLocaleDateString('th-TH',{month:'long',year:'numeric'})+'</strong><button type="button" class="btn" id="calendarReminderNext">›</button><button type="button" class="text-button" id="calendarReminderToday">วันนี้</button></div><div class="calendar-reminder-calendar"><div class="calendar-reminder-weekdays">'+labels.map(label=>'<span>'+label+'</span>').join('')+'</div><div class="calendar-reminder-days">'+cells+'</div></div><div class="calendar-reminder-day-heading"><h3>'+formatDate(calendarSelectedDate)+'</h3><span>'+selected.length+' รายการ</span></div><div class="calendar-reminder-list">'+(rows||'<div class="empty">วันนี้ยังไม่มีการแจ้งเตือน</div>')+'</div></section>';
}
function calendarRecipientMarkup(projectId,selectedIds=[]){
 if(!projectId)return '<p class="theme-help">การแจ้งเตือนส่วนตัวจะแสดงให้คุณเห็นเท่านั้น</p>';
 const project=projects.find(item=>item.supabaseId===projectId);
 if(!project)return '<p class="theme-help">ไม่พบโปรเจกต์ที่เลือก</p>';
 const members=projectMembersFor(project.id).filter(member=>{
  const id=member.supabaseUserId||member.id;
  return /^[0-9a-f-]{36}$/i.test(String(id))&&id!==authUser.id&&member.status!=='removed';
 });
 if(!members.length)return '<p class="theme-help">ไม่มีสมาชิกอื่นให้เลือก ผู้สร้างจะเห็นการแจ้งเตือนนี้</p>';
 return '<div class="calendar-recipient-list">'+members.map(member=>{
  const id=member.supabaseUserId||member.id;
  return '<label class="calendar-recipient-option"><input type="checkbox" name="calendarRecipients" value="'+esc(id)+'" '+(selectedIds.includes(id)?'checked':'')+'><span>'+esc(member.name||member.email||'สมาชิก')+'</span></label>';
 }).join('')+'</div><p class="theme-help">เฉพาะผู้สร้างและสมาชิกที่เลือกเท่านั้นที่จะเห็นและได้รับแจ้งเตือน</p>';
}
function openCalendarReminderEditor(reminder=null,forcedProjectId=null,task=null){
 const projectOptions='<option value="">ส่วนตัว</option>'+projects.filter(p=>!p.deletedAt&&p.supabaseId).map(p=>'<option value="'+esc(p.supabaseId)+'">'+esc(p.name)+'</option>').join('');
 const date=reminder?localCalendarDateKey(reminder.remind_at):(task?.deadline||calendarSelectedDate);
 const time=reminder?new Date(reminder.remind_at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false}):'09:00';
 const selectedProject=forcedProjectId?(projects.find(p=>Number(p.id)===Number(forcedProjectId))?.supabaseId||''):(reminder?.project_id||'');
 const selectedIds=(reminder?.recipients||[]).filter(id=>id!==authUser?.id);
 let modal=document.getElementById('calendarReminderModal');
 if(!modal){modal=document.createElement('div');modal.id='calendarReminderModal';modal.className='modal-backdrop';document.body.appendChild(modal);}
 modal.innerHTML='<form class="modal calendar-reminder-modal" id="calendarReminderForm"><h2>'+(reminder?'แก้ไขการแจ้งเตือน':'สร้างการแจ้งเตือน')+'</h2><p>รายการนี้ไม่ใช่ To-do และไม่มีสถานะความคืบหน้า</p><input type="hidden" name="id" value="'+esc(reminder?.id||'')+'"><div class="field"><label>ชื่อ</label><input name="title" maxlength="160" required value="'+esc(reminder?.title||task?.title||'')+'"></div><div class="field"><label>คำอธิบาย</label><textarea name="details" rows="3">'+esc(reminder?.details||task?.desc||'')+'</textarea></div><div class="field calendar-reminder-color-field"><label>สีการแจ้งเตือน</label><div id="calendarReminderColorPicker"></div><input type="hidden" name="color" value="'+esc(reminder?.color||'#2878e5')+'"></div><div class="calendar-reminder-recipient-field"><label>สมาชิกที่ได้รับแจ้งเตือน</label><div id="calendarReminderRecipients">'+calendarRecipientMarkup(selectedProject,selectedIds)+'</div>'+'<label class="inline-check reminder-dismiss-check"><input type="checkbox" data-dismiss-current-calendar-reminder '+(isCalendarReminderDismissed(reminder)?'checked':'')+'> ไม่สนใจการแจ้งเตือนนี้</label>'+'</div><div class="calendar-reminder-datetime"><div class="field"><label>วันที่</label><input type="text" name="date" inputmode="numeric" maxlength="8" data-date-entry placeholder="วว/ดด/ปป" required value="'+formatDate(date)+'"></div><div class="field"><label>เวลา</label><input type="text" name="time" required inputmode="numeric" maxlength="5" data-clock-entry placeholder="HH:MM" pattern="(?:[01]\\d|2[0-3]):[0-5]\\d" value="'+time+'"></div></div><div class="form-actions"><button type="button" class="btn" data-calendar-reminder-close>ยกเลิก</button><button class="btn primary" type="submit">'+(reminder?'บันทึก':'สร้างการแจ้งเตือน')+'</button></div>'+(reminder?'<div class="task-danger-zone reminder-edit-actions"><button type="button" class="btn danger-outline delete-action" data-delete-current-calendar-reminder>ลบการแจ้งเตือน</button></div>':'')+'</form>';
 const reminderColor=reminder?.color||'#2878e5';
  const picker=modal.querySelector('#calendarReminderColorPicker');
  const recent=recentColors.slice(0,4);
  picker.innerHTML='<div class="recent-color-row"><b>ใช้ล่าสุด</b>'+recent.map(c=>'<button type="button" class="color-swatch" data-reminder-color="'+c+'" style="--swatch:'+c+'" title="'+c+'"></button>').join('')+(recent.length?'':'<small>ยังไม่มี</small>')+'</div><div class="standard-color-grid">'+palette.map(c=>'<button type="button" class="color-swatch" data-reminder-color="'+c+'" style="--swatch:'+c+'" title="'+c+'"></button>').join('')+'</div><div class="field color-wheel-field"><label>วงล้อสี / สีที่กำหนดเอง</label><input type="color" id="calendarReminderCustomColor"></div>';
  const colorInput=modal.querySelector('input[name="color"]'),customColor=modal.querySelector('#calendarReminderCustomColor');
  const setReminderColor=color=>{colorInput.value=color;customColor.value=color;picker.querySelectorAll('[data-reminder-color]').forEach(b=>b.classList.toggle('selected',b.dataset.reminderColor.toLowerCase()===color.toLowerCase()));};
  picker.querySelectorAll('[data-reminder-color]').forEach(b=>b.onclick=()=>setReminderColor(b.dataset.reminderColor));
  customColor.oninput=()=>setReminderColor(customColor.value);
  setReminderColor(reminderColor);
  modal.classList.add('open');
 modal.querySelector('[data-calendar-reminder-close]').onclick=()=>modal.classList.remove('open');
 modal.querySelector('[data-dismiss-current-calendar-reminder]')?.addEventListener('change',async event=>{if(!reminder)return;const checkbox=event.currentTarget;checkbox.disabled=true;const ok=await setCalendarReminderDismissed(reminder.id,checkbox.checked);if(!ok)checkbox.checked=!checkbox.checked;checkbox.disabled=false;});
 modal.querySelector('[data-delete-current-calendar-reminder]')?.addEventListener('click',()=>askConfirm('ต้องการลบการแจ้งเตือนนี้ใช่ไหม?',async()=>{try{const {data,error}=await taskspaceSupabase.rpc('delete_calendar_reminder',{_reminder_id:reminder.id});if(error)throw error;if(!data)throw new Error('ไม่พบรายการหรือคุณไม่มีสิทธิ์ลบ');modal.classList.remove('open');calendarReminders=calendarReminders.filter(item=>item.id!==reminder.id);renderProject();try{await syncCalendarReminders();renderProject();document.querySelector('.day[data-date="'+selectedDay+'"]')?.click();showNotice('ลบการแจ้งเตือนแล้ว');}catch(syncError){console.error('Reminder deleted but refresh failed:',syncError);showNotice('ลบแล้ว แต่โหลดปฏิทินล่าสุดไม่สำเร็จ: '+syncError.message);}}catch(error){showNotice('ลบการแจ้งเตือนไม่สำเร็จ: '+error.message);}}));
 modal.onclick=event=>{if(event.target===modal)modal.classList.remove('open');};
 modal.querySelector('form').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget,fd=new FormData(form),projectId=projects.find(p=>Number(p.id)===Number(forcedProjectId))?.supabaseId||null;
  const localDate=parseDisplayDate(fd.get('date')),localTime=String(fd.get('time')||'');
  if(!projectId)return showNotice('ไม่พบโปรเจกต์หรือโปรเจกต์ยังไม่พร้อมบันทึก');
  if(!fd.get('title')||!localDate||!validClock(localTime))return showNotice('กรุณากรอกชื่อ วันที่ และเวลาให้ถูกต้อง');
  const recipientIds=projectId?[...form.querySelectorAll('input[name="calendarRecipients"]:checked')].map(input=>input.value):[];
  const dismissAfterSave=!reminder&&!!form.querySelector('[data-dismiss-current-calendar-reminder]')?.checked;const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent='กำลังบันทึก...';
  try{
   const remindAt=new Date(localDate+'T'+localTime+':00').toISOString();
   const {data,error}=await taskspaceSupabase.rpc('save_calendar_reminder_with_color',{
    _reminder_id:String(fd.get('id')||'')||null,_project_id:projectId,_title:String(fd.get('title')).trim(),
    _details:String(fd.get('details')||'').trim(),_remind_at:remindAt,_recipient_ids:recipientIds,_color:String(fd.get('color')||'#2878e5')
   });
   if(error)throw error;
   const savedId=String(data||fd.get('id')||'');if(dismissAfterSave){const dismissed=await setCalendarReminderDismissed(savedId,true);if(!dismissed)showNotice('สร้างการแจ้งเตือนแล้ว แต่บันทึกสถานะไม่สนใจไม่สำเร็จ');}
   const savedColor=String(fd.get('color')||'#2878e5');recentColors=[savedColor,...recentColors.filter(c=>c!==savedColor)].slice(0,4);save();
   const optimisticReminder={...(reminder||{}),id:savedId,created_by:authUser.id,project_id:projectId,visibility:'selected',title:String(fd.get('title')).trim(),details:String(fd.get('details')||'').trim(),color:String(fd.get('color')||'#2878e5'),remind_at:remindAt,recipients:[...new Set([authUser.id,...recipientIds])]};
   calendarReminders=[...calendarReminders.filter(item=>item.id!==savedId),optimisticReminder].sort((a,b)=>new Date(a.remind_at)-new Date(b.remind_at));
   modal.classList.remove('open');
   renderProject();
   try{await syncCalendarReminders();renderProject();document.querySelector('.day[data-date="'+selectedDay+'"]')?.click();showNotice(reminder?'แก้ไขการแจ้งเตือนแล้ว':'สร้างการแจ้งเตือนแล้ว');}
   catch(syncError){console.error('Reminder saved but refresh failed:',syncError);showNotice('บันทึกแล้ว แต่โหลดปฏิทินล่าสุดไม่สำเร็จ: '+syncError.message);}
  }catch(error){showNotice('บันทึกการแจ้งเตือนไม่สำเร็จ: '+error.message);button.disabled=false;button.textContent=reminder?'บันทึก':'สร้างการแจ้งเตือน';}
 };
}
function bindCalendarReminderActions(projectLocalId=null){
 const rerender=()=>renderProject();
 
 $$('[data-edit-calendar-reminder]').forEach(button=>button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const reminder=calendarReminders.find(item=>item.id===button.dataset.editCalendarReminder);if(!reminder)return;if(reminder.created_by!==authUser?.id){showDayTasks(localCalendarDateKey(reminder.remind_at));return;}const projectId=projectLocalId||projects.find(item=>item.supabaseId===reminder.project_id)?.id;if(projectId)openCalendarReminderEditor(reminder,projectId);else showNotice('ไม่พบโปรเจกต์ของการแจ้งเตือนนี้');}));
 $$('[data-delete-calendar-reminder]').forEach(button=>button.addEventListener('click',()=>{const id=button.dataset.deleteCalendarReminder;askConfirm('ต้องการลบการแจ้งเตือนนี้ใช่ไหม?',async()=>{try{const {data,error}=await taskspaceSupabase.rpc('delete_calendar_reminder',{_reminder_id:id});if(error)throw error;if(!data)throw new Error('ไม่พบรายการหรือคุณไม่มีสิทธิ์ลบ');calendarReminders=calendarReminders.filter(item=>item.id!==id);rerender();try{await syncCalendarReminders();rerender();showNotice('ลบการแจ้งเตือนแล้ว');}catch(syncError){console.error('Reminder deleted but refresh failed:',syncError);showNotice('ลบแล้ว แต่โหลดปฏิทินล่าสุดไม่สำเร็จ: '+syncError.message);}}catch(error){showNotice('ลบการแจ้งเตือนไม่สำเร็จ: '+error.message);}});}));
}
function calendarReminderIdFromEventKey(value){const match=String(value||'').match(/^calendar-reminder:([0-9a-f-]{36}):/i);return match?.[1]||'';}
function renderNotifications(){
 const inviteCards=pendingProjectInvites.map(inv=>`<article class="notification-item project-invite-notification"><span class="notification-dot"></span><div><b>เชิญเข้าร่วม ${esc(inv.projectName||'โปรเจกต์')}</b><p>จาก ${esc(inv.inviterName||'สมาชิก')}</p></div><button class="btn primary" data-accept-invite="${esc(inv.id)}">เข้าร่วม</button></article>`).join('');
 const pendingInviteKeys=new Set(pendingProjectInvites.map(inv=>'project-invite:'+inv.id));const ownNotifications=notifications.filter(n=>!isNotificationDismissed(n)&&!isReminderNotificationDismissed(n)&&(!n.userEmail||n.userEmail===currentEmail())&&(!String(n.eventKey||'').startsWith('project-invite:')||!pendingInviteKeys.has(n.eventKey))).map(n=>`<article class="notification-item ${n.read?'read':''}"><span class="notification-dot"></span><div class="notification-copy"><b>${esc(n.title)}</b><p>${esc(n.body)}</p><small>${formatDateValue(n.createdAt)+' '+new Date(n.createdAt).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false})}</small></div><div class="notification-item-actions">${!n.read?'<button type="button" class="icon-action notification-read-action" data-mark-notification-read="'+esc(n.id)+'" aria-label="อ่านแล้ว" title="อ่านแล้ว"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg></button>':''}${n.taskId?'<button type="button" class="icon-action" data-go-task="'+n.taskId+'" aria-label="เปิดงาน" title="เปิดงาน"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7m0-7L10 14M19 13v7H4V5h7"/></svg></button>':''}${calendarReminderIdFromEventKey(n.eventKey)?'<button type="button" class="icon-action" data-go-calendar-reminder="'+calendarReminderIdFromEventKey(n.eventKey)+'" aria-label="เปิดวันในปฏิทิน" title="เปิดวันในปฏิทิน"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg></button>':''}${calendarReminderIdFromEventKey(n.eventKey)?'':'<button type="button" class="icon-action notification-dismiss" data-ignore-notification="'+esc(n.id)+'" aria-label="ซ่อน" title="ซ่อน"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v5m4-5v5"/></svg></button>'}</div></article>`).join('');
 $('#app').innerHTML=navbar('notifications')+'<main class="notifications-page"><div class="page-head"><h1 class="page-title">การแจ้งเตือน</h1><div class="notification-actions"><button type="button" class="btn" id="enableBrowserNotifications">เปิดการแจ้งเตือนบนอุปกรณ์นี้</button><button type="button" class="btn" id="testPushNotification">ทดสอบการแจ้งเตือน</button><button class="btn icon-action" id="readAll" aria-label="อ่านทั้งหมด" title="อ่านทั้งหมด"><svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg></button></div></div><div class="notification-list">'+inviteCards+ (ownNotifications||(!inviteCards?'<div class="empty">ยังไม่มีการแจ้งเตือน</div>':''))+'</div></main>';
 bindNav();$('#enableBrowserNotifications').onclick=enableBrowserNotifications;$('#testPushNotification').onclick=sendPushTestNotification;
 $('#readAll').onclick=async()=>{const button=$('#readAll');button.disabled=true;try{const {error}=await taskspaceSupabase.from('notifications').update({read_at:new Date().toISOString()}).eq('user_id',authUser.id).is('read_at',null);if(error)throw error;notifications=notifications.map(item=>({...item,read:true}));save();renderNotifications();showNotice('ทำเครื่องหมายว่าอ่านทั้งหมดแล้ว');}catch(error){showNotice('อัปเดตสถานะอ่านไม่สำเร็จ: '+error.message);if(document.getElementById('readAll'))document.getElementById('readAll').disabled=false;}};
 $$('[data-mark-notification-read]').forEach(button=>button.onclick=async()=>{const id=String(button.dataset.markNotificationRead);const item=notifications.find(entry=>String(entry.id)===id);if(!item||item.read)return;button.disabled=true;try{if(item.remote){const {data,error}=await taskspaceSupabase.from('notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('user_id',authUser.id).select('id').maybeSingle();if(error)throw error;if(!data)throw new Error('ไม่พบรายการหรือไม่มีสิทธิ์แก้ไข');}item.read=true;save();renderNotifications();showNotice('ทำเครื่องหมายว่าอ่านแล้ว');}catch(error){showNotice('อัปเดตสถานะอ่านไม่สำเร็จ: '+error.message);button.disabled=false;}});
 $$('[data-ignore-notification]').forEach(button=>button.onclick=()=>{const notificationId=String(button.dataset.ignoreNotification);if(!dismissedNotificationIds.includes(notificationId)){dismissedNotificationIds.push(notificationId);write('ts_dismissed_notifications',dismissedNotificationIds);}notifications=notifications.filter(item=>!isNotificationDismissed(item));save();renderNotifications();});
  $$('[data-accept-invite]').forEach(button=>button.onclick=async()=>{button.disabled=true;button.textContent='กำลังเข้าร่วม...';try{await callProjectInvitations({action:'accept_pending',invitationId:button.dataset.acceptInvite});await taskspaceSupabase.from('notifications').update({read_at:new Date().toISOString()}).eq('user_id',authUser.id).eq('event_key','project-invite:'+button.dataset.acceptInvite);pendingProjectInvites=pendingProjectInvites.filter(inv=>inv.id!==button.dataset.acceptInvite);await syncProjectsWithSupabase();for(const project of projects.filter(item=>!item.deletedAt&&item.supabaseId)){try{await syncProjectMembers(project,project.id);}catch(_){}}await syncTasksWithSupabase();startTaskRealtime();save();renderNotifications();showNotice('เข้าร่วมโปรเจกต์แล้ว');}catch(error){showNotice('เข้าร่วมไม่สำเร็จ: '+error.message);button.disabled=false;button.textContent='เข้าร่วม';}});
 $$('[data-go-task]').forEach(b=>b.onclick=()=>{const t=tasks.find(x=>String(x.id)===b.dataset.goTask||String(x.supabaseId)===b.dataset.goTask);if(t)location.href='project.html?id='+t.projectId+'&task='+t.id;});
 $$('[data-go-calendar-reminder]').forEach(b=>b.onclick=()=>{const reminder=calendarReminders.find(item=>item.id===b.dataset.goCalendarReminder);const project=projects.find(item=>item.supabaseId===reminder?.project_id&&!item.deletedAt);if(!reminder||!project){showNotice('ไม่พบรายการแจ้งเตือนหรือโปรเจกต์นี้อาจถูกลบแล้ว');return;}location.href='project.html?id='+project.id+'&reminder='+encodeURIComponent(reminder.id);});
}
function checkReminders(){ /* Reminder delivery is server-scheduled; clients receive Realtime and Web Push. */ }
function renderUser(){
 $('#app').innerHTML=navbar('user')+'<div class="layout profile-layout"><main class="main profile-main"><div class="page-head"><div><div class="eyebrow">บัญชีผู้ใช้</div><h1 class="page-title">โปรไฟล์</h1></div></div><form class="profile-card" id="profileForm"><div class="profile-top"><button type="button" class="big-avatar avatar-upload-trigger" id="profileAvatarButton" aria-label="เปลี่ยนรูปโปรไฟล์">'+avatarMarkup(profile.name,profile.photo,'profile-avatar-image')+'</button><div><h2>'+esc(profile.name)+'</h2><p class="sub">'+esc(profile.email)+'</p><p class="theme-help">กดที่รูปเพื่อเปลี่ยนรูปโปรไฟล์ (สูงสุด 5 MB)</p></div><input type="file" id="profileAvatarInput" accept="image/png,image/jpeg,image/webp,image/gif" hidden></div><div class="field"><label>ชื่อ</label><input name="name" required maxlength="80" value="'+esc(profile.name)+'"></div><div class="field"><label>อีเมล (แก้ไขผ่านระบบยืนยันอีเมล)</label><input type="email" value="'+esc(profile.email)+'" disabled></div><button class="btn primary">บันทึกการเปลี่ยนแปลง</button></form><section class="profile-card theme-card" id="settings"><div class="theme-card-heading"><div><div class="eyebrow">การแสดงผล</div><h2>ธีมของ Taskspace</h2><p class="sub">เลือกโทนสีที่ใช้กับทุกหน้า</p></div><span class="theme-preview" aria-hidden="true"></span></div><div class="field"><label for="themeSelect">ธีม</label><select id="themeSelect"><option value="dark" '+(themePreference==='dark'?'selected':'')+'>Dark — มืด</option><option value="light" '+(themePreference==='light'?'selected':'')+'>Light — สว่าง</option><option value="system" '+(themePreference==='system'?'selected':'')+'>System — ตามอุปกรณ์</option></select></div><p class="theme-help">มีผลกับทุกหน้า รวมถึงหน้าโหลดและหน้าเข้าสู่ระบบ</p></section><section class="profile-card theme-card notification-test-card"><div class="theme-card-heading"><div><div class="eyebrow">การแจ้งเตือน</div><h2>Push Notification</h2><p class="sub">ลงทะเบียนอุปกรณ์นี้เพื่อรับแจ้งเตือนแม้ไม่ได้เปิดหน้า Taskspace</p></div></div><div class="notification-test-actions"><button type="button" class="btn primary" id="enablePushOnProfile">เปิด Push บนอุปกรณ์นี้</button><button type="button" class="btn" id="testPushOnProfile">ทดสอบ Push</button></div><p id="pushDeviceStatus" class="theme-help" role="status">ต้องเปิดใช้งานแยกในแต่ละอุปกรณ์และอนุญาตการแจ้งเตือน</p></section></main></div>';
 bindNav();$('#enablePushOnProfile').onclick=enableBrowserNotifications;$('#testPushOnProfile').onclick=sendPushTestNotification;refreshPushDeviceStatus();$('#profileAvatarButton').onclick=()=>$('#profileAvatarInput').click();$('#profileAvatarInput').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;const button=$('#profileAvatarButton');button.disabled=true;try{await uploadProfileAvatar(file);renderUser();showNotice('เปลี่ยนรูปโปรไฟล์แล้ว');}catch(error){showNotice('อัปโหลดรูปไม่สำเร็จ: '+error.message);}finally{if($('#profileAvatarButton'))$('#profileAvatarButton').disabled=false;}};$('#profileForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),name=String(f.get('name')||'').trim();if(!name)return showNotice('กรุณากรอกชื่อ');const {error}=await taskspaceSupabase.from('profiles').update({display_name:name}).eq('id',authUser.id);if(error)return showNotice(error.message);profile={...profile,name};save();renderUser();showNotice('บันทึกโปรไฟล์แล้ว');};
 $('#themeSelect').onchange=e=>{themePreference=e.target.value;localStorage.setItem('taskspace_theme_preference',themePreference);write('ts_theme',themePreference);applyTheme();showNotice('เปลี่ยนธีมแล้ว');};
}
function authErrorMessage(error){
 const message=String(error?.message||'เกิดข้อผิดพลาดในการยืนยันตัวตน');
 if(/Invalid login credentials/i.test(message))return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
 if(/Email not confirmed/i.test(message))return 'กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ';
 if(/User already registered/i.test(message))return 'อีเมลนี้สมัครสมาชิกแล้ว';
 if(/Password should be at least/i.test(message))return 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร';
 if(/email rate limit exceeded|email rate limit|rate limit.*email/i.test(message))return 'ถึงขีดจำกัดการส่งอีเมลของ Supabase ชั่วคราว กรุณารอสักระยะก่อนลองใหม่ และอย่ากดสมัครซ้ำหลายครั้ง หากยังพบปัญหา ผู้ดูแลระบบต้องตั้งค่า Custom SMTP ใน Supabase เพื่อเพิ่มขีดจำกัดการส่งอีเมล';
 if(/too many requests/i.test(message))return 'มีการร้องขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่';
 return message;
}
function renderAuth(type){
 const isRecovery=type==='forgot'&&new URLSearchParams(location.hash.slice(1)).get('type')==='recovery';
 let cfg;
 if(isRecovery)cfg={title:'ตั้งรหัสผ่านใหม่',desc:'กำหนดรหัสผ่านใหม่สำหรับบัญชีของคุณ',fields:[['รหัสผ่านใหม่','password','password'],['ยืนยันรหัสผ่านใหม่','confirm','password']],button:'บันทึกรหัสผ่าน'};
 else cfg=({login:{title:'ยินดีต้อนรับกลับ',desc:'เข้าสู่ระบบเพื่อจัดการงานและโปรเจกต์ของคุณ',fields:[['อีเมล','email','email'],['รหัสผ่าน','password','password']],button:'เข้าสู่ระบบ'},signin:{title:'สร้างบัญชีใหม่',desc:'เริ่มจัดการงานของคุณในพื้นที่เดียว',fields:[['ชื่อ','name','text'],['อีเมล','email','email'],['รหัสผ่าน','password','password'],['ยืนยันรหัสผ่าน','confirm','password']],button:'สมัครสมาชิก'},forgot:{title:'ลืมรหัสผ่าน?',desc:'กรอกอีเมลเพื่อรับลิงก์ตั้งรหัสผ่านใหม่',fields:[['อีเมล','email','email']],button:'ส่งลิงก์รีเซ็ตรหัสผ่าน'}}[type]);
 $('#app').innerHTML='<div class="auth-wrap"><section class="auth-brand"><a class="brand" href="login.html">task<span>space</span></a><div class="auth-copy"><h1>Make work<br>feel simple.</h1><p>พื้นที่จัดการโปรเจกต์ งาน และกำหนดส่งที่เรียบง่ายในที่เดียว</p></div></section><section class="auth-panel"><form class="auth-form" id="authForm"><h2>'+cfg.title+'</h2><p>'+cfg.desc+'</p>'+cfg.fields.map(([l,n,t])=>'<div class="field"><label>'+l+'</label><input name="'+n+'" type="'+t+'" required '+(t==='password'?'minlength="8"':'')+'></div>').join('')+'<button class="btn primary" id="authSubmit">'+cfg.button+'</button><div class="auth-links"><a href="login.html">เข้าสู่ระบบ</a><a href="signin.html">สมัครสมาชิก</a><a href="forgotpassword.html">ลืมรหัสผ่าน</a></div><div class="auth-note" id="authNote">'+(isRecovery?'ลิงก์รีเซ็ตรหัสผ่านได้รับการตรวจสอบแล้ว':'ระบบยืนยันตัวตนผ่าน Supabase Auth')+'</div></form></section></div>';
 $('#authForm').onsubmit=async e=>{
  e.preventDefault();const form=e.currentTarget,f=new FormData(form),button=$('#authSubmit');button.disabled=true;
  try{
   if(isRecovery){
    if(f.get('password')!==f.get('confirm'))throw new Error('รหัสผ่านใหม่ไม่ตรงกัน');
    const {error}=await taskspaceSupabase.auth.updateUser({password:f.get('password')});if(error)throw error;
    showNotice('เปลี่ยนรหัสผ่านแล้ว');await taskspaceSupabase.auth.signOut();sessionStorage.setItem('ts_auth_scope','guest');location.href='login.html';return;
   }
   if(type==='signin'){
    if(f.get('password')!==f.get('confirm'))throw new Error('รหัสผ่านไม่ตรงกัน');
    const authRedirect=new URL('/index.html',location.origin);
    const pendingInviteLink=sessionStorage.getItem('ts_pending_project_invite_link');
    const pendingEmailInvite=sessionStorage.getItem('ts_pending_project_invite');
    if(pendingInviteLink)authRedirect.searchParams.set('invite_link',pendingInviteLink);
    else if(pendingEmailInvite)authRedirect.searchParams.set('invite',pendingEmailInvite);
    const {data,error}=await taskspaceSupabase.auth.signUp({email:String(f.get('email')).trim().toLowerCase(),password:f.get('password'),options:{data:{display_name:String(f.get('name')).trim()},emailRedirectTo:authRedirect.toString()}});
    if(error)throw error;
    if(data.session){location.href='index.html';return;}
    $('#authNote').textContent='สมัครสมาชิกแล้ว กรุณาเปิดอีเมลเพื่อยืนยันบัญชีก่อนเข้าสู่ระบบ';showNotice('ส่งลิงก์ยืนยันไปยังอีเมลแล้ว');
   }else if(type==='login'){
    const {error}=await taskspaceSupabase.auth.signInWithPassword({email:String(f.get('email')).trim().toLowerCase(),password:f.get('password')});if(error)throw error;location.href='index.html';return;
   }else{
    const {error}=await taskspaceSupabase.auth.resetPasswordForEmail(String(f.get('email')).trim().toLowerCase(),{redirectTo:location.origin+'/forgotpassword.html'});if(error)throw error;
    $('#authNote').textContent='ส่งลิงก์รีเซ็ตรหัสผ่านแล้ว กรุณาตรวจสอบอีเมลของคุณ';showNotice('ส่งอีเมลรีเซ็ตรหัสผ่านแล้ว');
   }
  }catch(error){showNotice(authErrorMessage(error));}
  finally{button.disabled=false;}
 };
}
function migrateLegacyLocalData(userId){
 const hasAccountData=localStorage.getItem('taskspace:'+userId+':ts_projects')!==null;
 if(hasAccountData||localStorage.getItem('ts_legacy_migrated')==='true')return;
 const legacyKeys=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&key.startsWith('ts_'))legacyKeys.push(key);}
 legacyKeys.forEach(key=>localStorage.setItem('taskspace:'+userId+':'+key,localStorage.getItem(key)));
 localStorage.setItem('ts_legacy_migrated','true');
}
async function bootTaskspace(){
 if(!window.taskspaceSupabase){showNotice('โหลดระบบฐานข้อมูลไม่สำเร็จ กรุณารีเฟรชหน้าอีกครั้ง');return;}
 const page=document.body.dataset.page,authPages=['login','signin','forgot'];
 const isRecovery=page==='forgot'&&new URLSearchParams(location.hash.slice(1)).get('type')==='recovery';
 const entryParams=new URLSearchParams(location.search);
 const entryInvite=entryParams.get('invite');
 const entryInviteLink=entryParams.get('invite_link');
 if(entryInvite)sessionStorage.setItem('ts_pending_project_invite',entryInvite);
 if(entryInviteLink)sessionStorage.setItem('ts_pending_project_invite_link',entryInviteLink);
 const {data,error}=await taskspaceSupabase.auth.getSession();
 if(error){showNotice(error.message);if(!authPages.includes(page))location.href='login.html';return;}
 const session=data.session;
 if(!session){
  if(activeStorageScope!=='guest')sessionStorage.setItem('ts_auth_scope','guest');
  if(!authPages.includes(page)){location.replace('login.html');return;}
  renderAuth(page);return;
 }
 authUser=session.user;
 if(activeStorageScope!==authUser.id){
  if(activeStorageScope==='guest')migrateLegacyLocalData(authUser.id);
  activeStorageScope=authUser.id;sessionStorage.setItem('ts_auth_scope',authUser.id);location.reload();return;
 }
 if(authPages.includes(page)&&!isRecovery){location.replace('index.html');return;}
 if(isRecovery){renderAuth('forgot');return;}
 let profileResult=null,profileError=null;
 for(let attempt=0;attempt<3;attempt++){
  const result=await taskspaceSupabase.from('profiles').select('display_name,avatar_url').eq('id',authUser.id).maybeSingle();
  profileResult=result.data;profileError=result.error;
  if(!profileError)break;
  const transient=!navigator.onLine||/fetch|network|timeout|temporar|503|502|504/i.test(String(profileError.message||''));
  if(!transient||attempt===2)break;
  await new Promise(resolve=>setTimeout(resolve,400*(attempt+1)));
 }
 if(profileError){showNotice('โหลดข้อมูลจากฐานข้อมูลไม่สำเร็จ: '+profileError.message+' — ตรวจสอบอินเทอร์เน็ตและสถานะ Supabase แล้วลองใหม่');return;}
 const profileRow=profileResult;
 profile={name:profileRow?.display_name||authUser.user_metadata?.display_name||authUser.email?.split('@')[0]||'ผู้ใช้งาน',email:authUser.email||'',photo:profileRow?.avatar_url||authUser.user_metadata?.avatar_url||profile.photo||''};
 // The profile page only needs the authenticated profile row. Render it before unrelated project/task sync.
 if(page==='user'){renderUser();return;}
 try{await syncProjectsWithSupabase();}catch(syncError){console.error('Taskspace project sync failed:',syncError);showNotice('ซิงก์โปรเจกต์กับ Supabase ไม่สำเร็จ ข้อมูลในเครื่องยังอยู่: '+syncError.message);}
 const inviteParams=new URLSearchParams(location.search);
 const inviteToken=inviteParams.get('invite')||sessionStorage.getItem('ts_pending_project_invite');
 const inviteLinkToken=inviteParams.get('invite_link')||sessionStorage.getItem('ts_pending_project_invite_link');
 if(inviteToken||inviteLinkToken){
  try{
   const accepted=await callProjectInvitations(inviteLinkToken
    ?{action:'accept_link',token:inviteLinkToken}
    :{action:'accept',token:inviteToken});
   sessionStorage.removeItem('ts_pending_project_invite');
   sessionStorage.removeItem('ts_pending_project_invite_link');
   const cleanUrl=new URL(location.href);cleanUrl.searchParams.delete('invite');cleanUrl.searchParams.delete('invite_link');history.replaceState({},'',cleanUrl.pathname+cleanUrl.search+cleanUrl.hash);
   let projectSyncError=null;
   try{await syncProjectsWithSupabase();}catch(syncError){projectSyncError=syncError;console.error('Project sync after invitation failed:',syncError);}
   let acceptedProject=projects.find(item=>item.supabaseId===accepted.projectId);
   if(!acceptedProject){
    const detail=await callProjectInvitations({action:'get_project',projectId:accepted.projectId});
    if(detail.project){
     acceptedProject={id:Date.now()+Math.floor(Math.random()*100000),supabaseId:detail.project.id,createdBy:detail.project.created_by,name:detail.project.name,desc:detail.project.description||'',deadline:detail.project.due_date||'',favorite:false};
     projects.push(acceptedProject);save();
    }
   }
   if(acceptedProject){location.replace('project.html?id='+acceptedProject.id);return;}
   throw projectSyncError||new Error('รับคำเชิญแล้ว แต่ไม่สามารถโหลดข้อมูลโปรเจกต์ได้');
  }catch(inviteError){showNotice('รับคำเชิญไม่สำเร็จ: '+inviteError.message);}
 }
 const activeProjects=projects.filter(item=>!item.deletedAt&&item.supabaseId);
 const selectedProject=page==='project'?activeProjects.find(item=>Number(item.id)===Number(entryParams.get('id'))):null;
 const memberProjects=page==='project'?(selectedProject?[selectedProject]:[]):activeProjects;
 const memberSync=Promise.all(memberProjects.map(async project=>{
  try{await syncProjectMembers(project,project.id);}
  catch(memberError){console.error('Taskspace member sync failed:',memberError);}
 }));
 try{
  await Promise.all([syncTasksWithSupabase(),syncAppNotifications(),syncCalendarReminders(),memberSync]);
  await syncTaskNotificationPreferences();
 }catch(taskSyncError){console.error('Taskspace task sync failed:',taskSyncError);showNotice('ซิงก์ข้อมูลบางส่วนไม่สำเร็จ ข้อมูลที่โหลดได้ยังใช้งานต่อได้: '+taskSyncError.message);}
 if(page==='home'){
  // Home displays every project, so load the remaining member lists after the critical project data.
  Promise.all(activeProjects.filter(project=>!memberProjects.includes(project)).map(project=>syncProjectMembers(project,project.id).catch(error=>console.warn('Background member sync failed:',error)))).then(()=>{if(document.body.dataset.page==='home')renderHome();});
 }
 startTaskRealtime();
 save();
 restoreGrantedPushSubscription().catch(error=>console.warn('Push subscription restore failed:',error));
 refreshPendingProjectInvites(true).catch(error=>console.warn('Invitation refresh failed:',error));
 if(page==='home')renderHome();
 else if(page==='project')renderProject();
 else if(page==='notifications')renderNotifications();
 else if(page==='user')renderUser();
 else location.replace('index.html');
 setInterval(refreshPendingProjectInvites,60000);
}
applyTheme();
bootTaskspace().catch(error=>{
 console.error('Taskspace startup failed:',error);
 const message=String(error?.message||error||'ไม่ทราบสาเหตุ');
 showNotice(/fetch|network|timeout|503|502|504|offline/i.test(message)
  ?'เชื่อมต่อฐานข้อมูลไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองรีเฟรชอีกครั้ง: '+message
  :'เริ่มต้น Taskspace ไม่สำเร็จ: '+message);
});
