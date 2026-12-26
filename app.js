const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const todayISO = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
let projects = read('ts_projects', [
 {id:1,name:'Website redesign',desc:'ออกแบบและพัฒนาเว็บไซต์จัดการงาน',deadline:shiftDate(5),favorite:true},
 {id:2,name:'Database assignment',desc:'ออกแบบฐานข้อมูลและเขียน SQL',deadline:shiftDate(2),favorite:false},
 {id:3,name:'Personal study',desc:'รวบรวมงานและหัวข้อที่ต้องทบทวน',deadline:shiftDate(14),favorite:true}
]);
let tasks = read('ts_tasks', [
 {id:1,title:'ส่ง wireframe',date:shiftDate(1),deadline:shiftDate(2),status:'todo',color:'#2878e5',desc:'ตรวจหน้า Home และ Project',projectId:1},
 {id:2,title:'ทบทวน JavaScript',date:shiftDate(0),deadline:shiftDate(3),status:'doing',color:'#17191d',desc:'อ่านเรื่อง array และ object',projectId:1}
]);
// งานเก่าที่สร้างก่อนมี projectId จะถูกย้ายไปยังโปรเจกต์แรกครั้งเดียว
let migratedTasks = false;
tasks.forEach(t => { if (t.projectId == null) { t.projectId = projects[0]?.id ?? 0; migratedTasks = true; } });
if (migratedTasks) write('ts_tasks', tasks);
let profile = read('ts_profile',{name:'ผู้ใช้งาน',email:'hello@example.com',photo:''});
let projectMembers = read('ts_project_members', []);
function shiftDate(n){let d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function save(){write('ts_projects',projects);write('ts_tasks',tasks);write('ts_profile',profile);write('ts_project_members',projectMembers);}
function initials(name){return (name||'U').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();}
function navbar(active){
 const fav=projects.filter(p=>p.favorite);
 return `<nav class="navbar"><a class="brand" href="index.html">task<span>space</span></a><div class="navlinks"><a class="${active==='home'?'active':''}" href="index.html">Home</a>${fav.map(p=>`<a class="${active==='project'&&Number(new URLSearchParams(location.search).get('id'))===p.id?'active':''}" href="project.html?id=${p.id}">${esc(p.name)}</a>`).join('')}</div><div class="nav-user"><button class="avatar" id="userMenuBtn" aria-label="เมนูผู้ใช้">${initials(profile.name)}</button><div class="dropdown" id="userDropdown"><a href="user.html">โปรไฟล์</a><a href="user.html#settings">ตั้งค่า</a><button id="logoutBtn">ล็อกเอาต์</button></div></div></nav>`;
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function sidePanel(){
 const active=tasks.filter(t=>t.status!=='done').sort((a,b)=>a.deadline.localeCompare(b.deadline));
 return `<aside class="side"><section class="side-section"><div class="side-title">To-do list</div><p class="side-sub">งานที่ยังต้องจัดการ</p><div class="todo-list">${active.length?active.slice(0,7).map(t=>`<div class="todo-item"><label><input class="todo-check" type="checkbox" data-done="${t.id}"><strong>${esc(t.title)}</strong></label><small>กำหนดส่ง ${t.deadline}</small></div>`).join(''):'<div class="empty">ไม่มีงานค้าง</div>'}</div></section><section class="side-section"><div class="side-title">Upcoming deadlines</div><p class="side-sub">กำหนดส่งที่ใกล้เข้ามา</p>${active.filter(t=>daysUntil(t.deadline)<=7).slice(0,5).map(t=>`<div class="todo-item"><strong><span class="dot ${daysUntil(t.deadline)<=2?'danger':'blue'}"></span>${esc(t.title)}</strong><small>${daysUntil(t.deadline)<0?'เลยกำหนดแล้ว':daysUntil(t.deadline)===0?'ครบกำหนดวันนี้':`อีก ${daysUntil(t.deadline)} วัน`}</small></div>`).join('')||'<div class="empty">ยังไม่มี deadline ใกล้ถึง</div>'}</section></aside>`;
}
function daysUntil(date){const a=new Date(todayISO()+'T00:00:00'),b=new Date(date+'T00:00:00');return Math.round((b-a)/86400000);}
function bindNav(){ $('#userMenuBtn')?.addEventListener('click',()=>$('#userDropdown').classList.toggle('open'));$('#logoutBtn')?.addEventListener('click',()=>{location.href='login.html';});$$('[data-done]').forEach(el=>el.addEventListener('change',()=>{const t=tasks.find(x=>x.id===Number(el.dataset.done));if(t)t.status='done';save();location.reload();}));}

// หน้า Home: แสดงโปรเจกต์และจัดการรายการโปรด
function renderHome(){
 $('#app').innerHTML=navbar('home')+`<div class="layout"><main class="main"><div class="page-head"><div><div class="eyebrow">Workspace overview</div><h1 class="page-title">Projects</h1><p class="sub">รวมโปรเจกต์และงานที่กำลังดำเนินการ</p></div><button class="btn primary" id="addProject">＋ สร้างโปรเจกต์</button></div><div class="project-grid">${projects.map(p=>`<article class="project-card"><div class="card-top"><span class="eyebrow">PROJECT</span><button class="star ${p.favorite?'on':''}" data-fav="${p.id}" title="ปักหมุดใน Navbar">${p.favorite?'★':'☆'}</button></div><a href="project.html?id=${p.id}"><h3>${esc(p.name)}</h3><p>${esc(p.desc)}</p></a><div class="card-foot"><span><span class="dot ${daysUntil(p.deadline)<=3?'danger':'blue'}"></span>${daysUntil(p.deadline)<0?'Overdue':daysUntil(p.deadline)<=3?'ใกล้ Deadline':'กำหนดส่ง'} · ${p.deadline}</span><a href="project.html?id=${p.id}">เปิด →</a></div></article>`).join('')}</div></main>${sidePanel()}</div><div class="modal-backdrop" id="projectModal"><form class="modal" id="projectForm"><h2>สร้างโปรเจกต์</h2><p>เพิ่มพื้นที่สำหรับจัดการงานของคุณ</p><div class="field"><label>ชื่อโปรเจกต์</label><input name="name" required maxlength="60" placeholder="เช่น Website redesign"></div><div class="field"><label>คำอธิบาย</label><textarea name="desc" placeholder="โปรเจกต์นี้เกี่ยวกับอะไร"></textarea></div><div class="field"><label>Deadline</label><input name="deadline" type="date" required value="${shiftDate(7)}"></div><div class="form-actions"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn primary">สร้างโปรเจกต์</button></div></form></div>`;
 bindNav();$$('[data-fav]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();const p=projects.find(x=>x.id===Number(b.dataset.fav));p.favorite=!p.favorite;save();renderHome();}));
 $('#addProject').onclick=()=>$('#projectModal').classList.add('open');$$('[data-close]').forEach(b=>b.onclick=()=>$('#projectModal').classList.remove('open'));
 $('#projectForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.currentTarget);projects.push({id:Date.now(),name:f.get('name'),desc:f.get('desc'),deadline:f.get('deadline'),favorite:false});save();renderHome();};
}
let viewDate=new Date();

// หน้า Project: ปฏิทิน งาน และหน้าต่างสร้าง/แก้ไขงาน
function renderProject(){
 const id=Number(new URLSearchParams(location.search).get('id'))||projects[0]?.id;
 const project=projects.find(p=>p.id===id)||{id:0,name:'Project',desc:'ปฏิทินงานของโปรเจกต์'};
 // แยกงานตามโปรเจกต์ ไม่ใช้รายการงานรวมของทุกโปรเจกต์
 const projectTasks=tasks.filter(t=>Number(t.projectId)===Number(id));
 const month=viewDate.getMonth(),year=viewDate.getFullYear(),first=new Date(year,month,1),start=(first.getDay()+6)%7,days=new Date(year,month+1,0).getDate(),prevDays=new Date(year,month,0).getDate();
 const dateAt = (i) => { let n,d;if(i<start){n=prevDays-start+i+1;d=new Date(year,month-1,n);}else if(i>=start+days){n=i-start-days+1;d=new Date(year,month+1,n);}else{n=i-start+1;d=new Date(year,month,n);}return {n,d,iso:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,other:i<start||i>=start+days}; };
 const cells=Array.from({length:42},(_,i)=>{
   const {n,iso,other}=dateAt(i);
   const dayEvents=projectTasks.filter(t=>t.date<=iso && t.deadline>=iso).sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title));
   const visible=dayEvents.slice(0,4);
   const bars=visible.map(t=>{
     const isStart=iso===t.date, isEnd=iso===t.deadline;
     const label=isStart || (i%7===0 && t.date<iso);
     return `<button type="button" class="event-segment ${isStart?'start':''} ${isEnd?'end':''}" data-edit-task="${t.id}" style="--event-color:${esc(t.color||'#2878e5')}" title="${esc(t.title)}">${label?esc(t.title):'&nbsp;'}</button>`;
   }).join('');
   const overflow=dayEvents.length>4?`<div class="event-overflow">+${dayEvents.length-4} งาน</div>`:'';
   const pop=dayEvents.length?`<div class="event-pop">${dayEvents.map(t=>`<div class="event-pop-item"><b>${esc(t.title)}</b><span>${esc(t.desc||'ไม่มีคำอธิบาย')} · ${t.date} ถึง ${t.deadline}</span></div>`).join('')}</div>`:'';
   return `<div class="day ${other?'other':''} ${iso===todayISO()?'today':''}" data-date="${iso}"><div class="day-head"><span class="day-num">${n}</span>${dayEvents.length?`<span class="day-count">${dayEvents.length} งาน</span>`:''}</div><div class="day-events">${bars}${overflow}</div>${pop}</div>`;
 }).join('');
 $('#app').innerHTML=navbar('project')+`<div class="layout"><main class="main"><div class="page-head project-page-head"><div class="project-heading"><div class="project-title-block"><div class="eyebrow">Project calendar</div><h1 class="page-title">${esc(project.name)}</h1><p class="sub">${esc(project.desc)}</p></div></div><div class="project-actions"><button class="btn" id="manageMembers">สมาชิก</button><button class="btn primary" id="newTask">＋ เพิ่มงาน</button><a class="btn back-home" href="index.html">← กลับหน้า Home</a></div></div><div class="page-head"><div class="calendar-toolbar"><button class="btn" id="prevMonth">‹</button><div class="month-label">${new Intl.DateTimeFormat('th-TH',{month:'long',year:'numeric'}).format(viewDate)}</div><button class="btn" id="nextMonth">›</button><button class="btn small" id="todayBtn">วันนี้</button></div></div><div class="calendar"><div class="weekdays">${['จันทร์','อังคาร','พุธ','พฤหัส','ศุกร์','เสาร์','อาทิตย์'].map(x=>`<div>${x}</div>`).join('')}</div><div class="calendar-grid">${cells}</div></div><p class="sub calendar-hint">คลิกวันที่เพื่อดูงาน · คลิกงานเพื่อแก้ไข · แถบสีแสดงช่วงวันที่เริ่มถึงวันที่ต้องส่ง</p></main>${sidePanel()}</div>
 <div class="modal-backdrop" id="membersModal"><section class="modal members-modal"><div class="modal-heading-row"><div><h2>สมาชิกโปรเจกต์</h2><p>จัดการรายชื่อและคำเชิญของโปรเจกต์นี้</p></div><button type="button" class="icon-close" id="closeMembers" aria-label="ปิด">×</button></div><div class="demo-notice">โหมดตัวอย่าง: รายชื่อสมาชิกเก็บใน Browser นี้เท่านั้น ยังไม่มีการส่งคำเชิญทางอีเมล</div><form id="inviteMemberForm"><div class="field"><label>อีเมลสมาชิก</label><input type="email" name="email" required placeholder="name@example.com"></div><div class="field"><label>บทบาท</label><select name="role"><option value="member">Member</option><option value="admin">Admin</option></select></div><button class="btn primary" type="submit">＋ เพิ่มคำเชิญ</button></form><div class="members-divider"></div><div class="members-list-head"><strong>รายชื่อสมาชิก</strong><span id="memberCount"></span></div><div id="membersList"></div></section></div>
 <div class="modal-backdrop" id="dayModal"><div class="modal"><h2 id="dayModalTitle">งานในวันนี้</h2><p id="dayModalSubtitle"></p><div id="dayTaskList"></div><div class="form-actions"><button type="button" class="btn" data-close-day>ปิด</button><button type="button" class="btn primary" id="addTaskForDay">＋ เพิ่มงานวันนี้</button></div></div></div>
 <div class="modal-backdrop" id="taskModal"><form class="modal" id="taskForm"><h2 id="taskModalTitle">สร้างงาน</h2><p id="modalDateText">กำหนดวันเริ่มต้นและวันส่งงาน</p><div class="field"><label>ชื่องาน</label><input name="title" required maxlength="80" placeholder="เช่น ส่งรายงาน"></div><div class="field"><label>คำอธิบาย</label><textarea name="desc" placeholder="รายละเอียดของงาน"></textarea></div><div class="field"><label>วันที่เริ่ม</label><input name="date" type="date" required value="${todayISO()}"></div><div class="field"><label>วันที่ต้องส่ง</label><input name="deadline" type="date" required value="${shiftDate(3)}"></div><div class="field"><label>แจ้งเตือน</label><select name="reminder"><option value="none">ไม่แจ้งเตือน</option><option value="1">ก่อนกำหนด 1 วัน</option><option value="3">ก่อนกำหนด 3 วัน</option><option value="7">ก่อนกำหนด 7 วัน</option></select></div><div class="field"><label>สีของงาน</label><div class="color-row"><button type="button" class="color-choice selected" data-color="#2878e5" style="background:#2878e5"></button><button type="button" class="color-choice" data-color="#17191d" style="background:#17191d"></button><button type="button" class="color-choice" data-color="#66758a" style="background:#66758a"></button></div><input type="hidden" name="color" value="#2878e5"></div><div class="form-actions"><button type="button" class="btn danger-outline" id="deleteTask" style="margin-right:auto;display:none">ลบงาน</button><button type="button" class="btn" data-close-task>ยกเลิก</button><button class="btn primary" id="saveTaskBtn">สร้างงาน</button></div></form></div>`;
 bindNav();
 // Members UI is a local prototype; production invitations must be handled by a trusted backend.
 if(!projectMembers.some(m=>Number(m.projectId)===Number(id)&&m.role==='owner')){
   projectMembers.push({id:`owner-${id}`,projectId:id,name:profile.name,email:profile.email,role:'owner',status:'accepted'});save();
 }
 const renderMembers=()=>{
   const list=projectMembers.filter(m=>Number(m.projectId)===Number(id));
   $('#memberCount').textContent=`${list.length} คน`;
   $('#membersList').innerHTML=list.length?list.map(m=>`<div class="member-row"><div class="member-avatar">${initials(m.name||m.email)}</div><div class="member-info"><strong>${esc(m.name||m.email)}</strong><small>${esc(m.email)}</small></div>${m.role==='owner'?'<span class="member-role owner">Owner</span>':`<select class="member-role-select" data-member-role="${esc(m.id)}" aria-label="เปลี่ยนบทบาท"><option value="member" ${m.role==='member'?'selected':''}>Member</option><option value="admin" ${m.role==='admin'?'selected':''}>Admin</option></select>`}<span class="member-status ${m.status}">${m.status==='accepted'?'เข้าร่วมแล้ว':'รอตอบรับ'}</span>${m.role!=='owner'?`<button type="button" class="member-remove" data-remove-member="${esc(m.id)}" aria-label="นำสมาชิกออก">นำออก</button>`:''}</div>`).join(''):'<div class="empty">ยังไม่มีสมาชิก</div>';
   $$('[data-member-role]').forEach(select=>select.onchange=()=>{const target=projectMembers.find(m=>String(m.id)===select.dataset.memberRole);if(target&&target.role!=='owner'){target.role=select.value;save();renderMembers();}});
   $$('[data-remove-member]').forEach(btn=>btn.onclick=()=>{const target=projectMembers.find(m=>String(m.id)===btn.dataset.removeMember);if(target&&confirm(`นำ ${target.email} ออกจากโปรเจกต์?`)){projectMembers=projectMembers.filter(m=>String(m.id)!==btn.dataset.removeMember);save();renderMembers();}});
 };
 $('#manageMembers').onclick=()=>{$('#membersModal').classList.add('open');renderMembers();};
 $('#closeMembers').onclick=()=>$('#membersModal').classList.remove('open');
 $('#inviteMemberForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.currentTarget),email=String(f.get('email')).trim().toLowerCase();if(projectMembers.some(m=>Number(m.projectId)===Number(id)&&m.email.toLowerCase()===email)){alert('อีเมลนี้อยู่ในรายชื่อหรือมีคำเชิญแล้ว');return;}projectMembers.push({id:`invite-${Date.now()}`,projectId:id,name:email.split('@')[0],email,role:f.get('role'),status:'pending'});save();e.currentTarget.reset();renderMembers();};
 $('#prevMonth').onclick=()=>{viewDate=new Date(year,month-1,1);renderProject();};
 $('#nextMonth').onclick=()=>{viewDate=new Date(year,month+1,1);renderProject();};
 $('#todayBtn').onclick=()=>{viewDate=new Date();renderProject();};
 let editingTaskId=null, selectedDay=todayISO();
 const openCreate=(date)=>{editingTaskId=null;selectedDay=date;const form=$('#taskForm');form.reset();form.elements.date.value=date;form.elements.deadline.value=date;form.elements.color.value='#2878e5';$$('.color-choice').forEach((b,i)=>b.classList.toggle('selected',i===0));$('#taskModalTitle').textContent='สร้างงาน';$('#modalDateText').textContent='วันที่เริ่มต้น: '+date;$('#saveTaskBtn').textContent='สร้างงาน';$('#deleteTask').style.display='none';$('#taskModal').classList.add('open');};
 const openEdit=(task)=>{editingTaskId=task.id;const form=$('#taskForm');form.elements.title.value=task.title;form.elements.desc.value=task.desc||'';form.elements.date.value=task.date;form.elements.deadline.value=task.deadline;form.elements.reminder.value=task.reminder||'none';form.elements.color.value=task.color||'#2878e5';$$('.color-choice').forEach(b=>b.classList.toggle('selected',b.dataset.color===form.elements.color.value));$('#taskModalTitle').textContent='แก้ไขงาน';$('#modalDateText').textContent='แก้ไขรายละเอียดและช่วงเวลาของงาน';$('#saveTaskBtn').textContent='บันทึก';$('#deleteTask').style.display='inline-block';$('#taskModal').classList.add('open');};
 const showDay=(date)=>{selectedDay=date;const dayTasks=projectTasks.filter(t=>t.date<=date&&t.deadline>=date);if(dayTasks.length===1){openEdit(dayTasks[0]);return;}$('#dayModalTitle').textContent='งานวันที่ '+date;$('#dayModalSubtitle').textContent=dayTasks.length?`พบ ${dayTasks.length} งานในวันนี้ เลือกงานเพื่อแก้ไข`:'วันนี้ยังไม่มีงาน';$('#dayTaskList').innerHTML=dayTasks.length?dayTasks.map(t=>`<button type="button" class="day-task-choice" data-pick-task="${t.id}"><span class="task-color" style="background:${esc(t.color||'#2878e5')}"></span><span><b>${esc(t.title)}</b><small>${t.date} ถึง ${t.deadline} · ${esc(t.desc||'ไม่มีคำอธิบาย')}</small></span><span>แก้ไข →</span></button>`).join(''):'<div class="empty">ไม่มีงานในวันนี้</div>';$('#dayModal').classList.add('open');$$('[data-pick-task]').forEach(b=>b.onclick=()=>{const t=projectTasks.find(x=>x.id===Number(b.dataset.pickTask));if(t){$('#dayModal').classList.remove('open');openEdit(t);}});};
 $('#newTask').onclick=()=>openCreate(todayISO());
 $$('.day').forEach(d=>d.addEventListener('click',e=>{if(e.target.closest('[data-edit-task]'))return;showDay(d.dataset.date);}));
 $$('[data-edit-task]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();const t=projectTasks.find(x=>x.id===Number(b.dataset.editTask));if(t)openEdit(t);}));
 $$('[data-close-day]').forEach(b=>b.onclick=()=>$('#dayModal').classList.remove('open'));
 $('#addTaskForDay').onclick=()=>{$('#dayModal').classList.remove('open');openCreate(selectedDay);};
 $$('[data-close-task]').forEach(b=>b.onclick=()=>$('#taskModal').classList.remove('open'));
 $$('.color-choice').forEach(b=>b.onclick=()=>{$$('.color-choice').forEach(x=>x.classList.remove('selected'));b.classList.add('selected');$('#taskForm').elements.color.value=b.dataset.color;});
 $('#taskForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(f.get('deadline')<f.get('date')){alert('วันที่ต้องส่งต้องไม่ก่อนวันที่เริ่ม');return;}const data={title:f.get('title'),desc:f.get('desc'),date:f.get('date'),deadline:f.get('deadline'),status:'todo',color:f.get('color'),reminder:f.get('reminder'),projectId:id};if(editingTaskId){const t=tasks.find(x=>x.id===editingTaskId);Object.assign(t,data);}else{tasks.push({id:Date.now(),...data});}save();renderProject();};
 $('#deleteTask').onclick=()=>{if(editingTaskId&&confirm('ต้องการลบงานนี้ใช่หรือไม่?')){tasks=tasks.filter(t=>t.id!==editingTaskId);save();renderProject();}};
}

// หน้า User: แก้ไขข้อมูลโปรไฟล์
function renderUser(){
 $('#app').innerHTML=navbar('user')+`<div class="layout profile-layout"><main class="main profile-main"><div class="page-head"><div><div class="eyebrow">Account</div><h1 class="page-title">โปรไฟล์</h1><p class="sub">จัดการข้อมูลบัญชีของคุณ</p></div></div><form class="profile-card" id="profileForm"><div class="profile-top"><div class="big-avatar">${initials(profile.name)}</div><div><h2 style="margin:0">${esc(profile.name)}</h2><p class="sub">${esc(profile.email)}</p></div></div><div class="field"><label>ชื่อ</label><input name="name" required value="${esc(profile.name)}"></div><div class="field"><label>อีเมล</label><input name="email" type="email" required value="${esc(profile.email)}"></div><div class="field"><label>รูปโปรไฟล์ (URL)</label><input name="photo" type="url" value="${esc(profile.photo)}" placeholder="https://..."></div><button class="btn primary">บันทึกการเปลี่ยนแปลง</button></form></main></div>`;
 bindNav();$('#profileForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.currentTarget);profile={name:f.get('name'),email:f.get('email'),photo:f.get('photo')};save();renderUser();};
}

// หน้า Authentication: Login, Sign in และ Forgot Password
function renderAuth(type){
 const cfg={login:{title:'ยินดีต้อนรับกลับ',desc:'เข้าสู่ระบบเพื่อจัดการงานและโปรเจกต์ของคุณ',fields:[['อีเมล','email','email'],['รหัสผ่าน','password','password']],button:'เข้าสู่ระบบ'},signin:{title:'สร้างบัญชีใหม่',desc:'เริ่มจัดการงานของคุณในพื้นที่เดียว',fields:[['ชื่อ','name','text'],['อีเมล','email','email'],['รหัสผ่าน','password','password'],['ยืนยันรหัสผ่าน','confirm','password']],button:'สมัครสมาชิก'},forgot:{title:'ลืมรหัสผ่าน?',desc:'กรอกอีเมลเพื่อรับรหัสยืนยันสำหรับรีเซ็ตรหัสผ่าน',fields:[['อีเมล','email','email']],button:'ส่งรหัสยืนยัน'} }[type];
 $('#app').innerHTML=`<div class="auth-wrap"><section class="auth-brand"><a class="brand" href="login.html">task<span>space</span></a><div class="auth-copy"><h1>Make work<br>feel simple.</h1><p>พื้นที่จัดการโปรเจกต์ งาน และกำหนดส่งที่เรียบง่ายในที่เดียว</p></div><small style="color:#aeb5c0">TASKSPACE · ORGANIZE YOUR DAY</small></section><section class="auth-panel"><form class="auth-form" id="authForm"><h2>${cfg.title}</h2><p>${cfg.desc}</p>${cfg.fields.map(([label,name,type])=>`<div class="field"><label>${label}</label><input name="${name}" type="${type}" required ${name==='password'?'minlength="6"':''} placeholder="${label}"></div>`).join('')}<button class="btn primary">${cfg.button}</button><div class="auth-links">${type==='login'?'<a href="forgotpassword.html">ลืมรหัสผ่าน?</a><a href="signin.html">สมัครสมาชิก</a>':type==='signin'?'<a href="login.html">มีบัญชีแล้ว? เข้าสู่ระบบ</a>':'<a href="login.html">กลับไปเข้าสู่ระบบ</a>'}</div><div class="auth-note">ตัวอย่างนี้เป็น Frontend prototype เท่านั้น ยังไม่มีระบบยืนยันตัวตนหรือส่งอีเมลจริง</div></form></section></div>`;
 $('#authForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(type==='signin'){if(f.get('password')!==f.get('confirm'))return alert('รหัสผ่านไม่ตรงกัน');profile.name=f.get('name');profile.email=f.get('email');save();alert('ตัวอย่าง: สมัครสมาชิกสำเร็จ');location.href='index.html';}else if(type==='login'){alert('ตัวอย่าง: เข้าสู่ระบบสำเร็จ');location.href='index.html';}else{alert('ตัวอย่าง: ระบบยังไม่ได้เชื่อมต่อบริการส่งอีเมล');}};
}
const page=document.body.dataset.page;
if(page==='home')renderHome();else if(page==='project')renderProject();else if(page==='user')renderUser();else renderAuth(page);
