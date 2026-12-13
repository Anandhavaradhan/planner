/* Weekday Planner. Plain JS, no build step.
   Runs as a website (PWA) and inside the Android app (Capacitor). */
(() => {
'use strict';

/* ---------- platform ---------- */
const Cap = window.Capacitor;
const NATIVE = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const plugin = name => NATIVE ? ((Cap.Plugins && Cap.Plugins[name]) || (Cap.registerPlugin && Cap.registerPlugin(name))) : null;
const LN = plugin('LocalNotifications'), Prefs = plugin('Preferences'), Share = plugin('Share'), FS = plugin('Filesystem'), App = plugin('App');
const VERSION = window.APP_VERSION || 'dev';
const REPO = 'anandhavaradhan/planner';
if (NATIVE) document.documentElement.classList.add('native');

/* ---------- data ---------- */
const DAYS = ['Mon','Tue','Wed','Thu','Fri'], FULL = ['Monday','Tuesday','Wednesday','Thursday','Friday'];
const CATS = {
 home:{n:'Home upkeep',c:'#3f8fd2'},
 laundry:{n:'Laundry',c:'#8a63d2'},
 errand:{n:'Errands & shopping',c:'#d2833f'},
 bills:{n:'Bills & admin',c:'#c2410c'},
 family:{n:'Family & kids',c:'#d23f7a'},
 health:{n:'Health',c:'#0f8b8d'},
 me:{n:'Me time',c:'#b8860b'},
 plants:{n:'Plants & pets',c:'#4c9a2a'}
};
const ALL = [1,2,3,4,5];
const SAMPLE = [
 ['Morning walk or yoga, 20 min','06:30','health',ALL],
 ['Pack school bags and check diary','07:15','family',ALL],
 ['Laundry: wash and hang to dry','09:30','laundry',[1,4]],
 ['Bathroom cleaning','10:00','home',[2]],
 ['Vegetables, milk and groceries shopping','10:00','errand',[3]],
 ['Change bedsheets and pillow covers','10:00','home',[5]],
 ['Sweep and mop the house','10:30','home',[1,3,5]],
 ['Dust fans, shelves and windows','10:30','home',[4]],
 ['Water the plants','11:30','plants',ALL],
 ['Rest or short nap','13:30','health',ALL],
 ['Fold and iron clothes','14:30','laundry',[2,5]],
 ['Check bills: EB, phone recharge, gas booking','15:00','bills',[3]],
 ['Bank or post office errands','15:00','errand',[4]],
 ['Homework time with the kids','16:00','family',ALL],
 ['Call parents or a relative','17:30','family',[1,3,5]],
 ['Evening walk','18:00','health',[2,4]],
 ["Write tomorrow's shopping list",'19:30','errand',ALL],
 ["Lay out tomorrow's clothes and uniforms",'20:30','family',ALL],
 ['Phone away, read for 15 min','21:15','me',ALL],
 ['Plan next week, 10 min','16:30','me',[5]]
];
const IDEAS = {
 home:[['Sweep and mop the floors','10:30'],['Dusting: fans, shelves, TV','10:30'],['Bathroom and toilet cleaning','10:00'],['Wipe sink and counters','11:00'],['Clean out the fridge','11:00'],['Declutter one drawer or shelf','15:30'],['Clean windows and grills','10:00'],['Take out trash and recycling','08:30'],['Wash doormats and curtains','09:30']],
 laundry:[['Laundry: wash and dry','09:30'],['Fold and put clothes away','14:30'],['Ironing','15:00'],['Sort clothes to donate or mend','15:30'],['Give clothes to the tailor','11:00']],
 errand:[['Vegetables and groceries','10:00'],['Order water can or milk','08:00'],['Pharmacy refill','11:00'],['Bank or post office','15:00'],['Pick up tailoring or repairs','16:30'],['Write the shopping list','19:30']],
 bills:[['Pay electricity (EB) bill','15:00'],['Phone and DTH recharge','15:00'],['Book gas cylinder','15:00'],['School or tuition fees','15:00'],['Check bank messages and expenses','20:00'],['Renew insurance or documents','15:00']],
 family:[['Pack school bags and check diary','07:15'],['School drop or pick-up','15:30'],['Homework time with the kids','16:00'],['Call parents or relatives','17:30'],['Family walk or play time','18:00'],["Lay out tomorrow's clothes",'20:30'],['Limit screen time tonight','19:00']],
 health:[['Morning walk or yoga','06:30'],['Stretching, 10 min','07:00'],['Drink water check','11:00'],['Take vitamins or medicines','08:30'],['Afternoon rest','13:30'],['Book or follow up a doctor visit','11:30'],['Evening walk','18:00']],
 me:[['Read for 15 min','21:15'],['Hobby: stitching, drawing or music','15:30'],['Learn something online, 20 min','14:30'],['Prayer or meditation','06:00'],['Catch up with a friend','16:30'],['Plan next week','16:30'],['Journal: 3 good things today','21:30']],
 plants:[['Water the plants','11:30'],['Add compost or fertiliser','09:00'],['Feed pets','08:00'],['Walk the dog','18:30'],['Clean pet bowls and bedding','10:30']]
};

const KEY = 'wkplan.v1';
let uid = 0; const nid = () => Date.now().toString(36) + (uid++).toString(36);
const sample = () => ({v:1, updated:0, tasks:SAMPLE.map(([title,time,cat,days]) => ({id:nid(), title, time, cat, days:[...days], remind:true})), done:{}});
let state = sample();
let fired = {};

/* ---------- helpers ---------- */
const $ = s => document.getElementById(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2,'0');
const ymd = d => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const toMin = t => { const [h,m] = t.split(':').map(Number); return h*60+m; };
const fmt = t => { let [h,m] = t.split(':').map(Number); const ap = h<12?'am':'pm'; h = h%12||12; return h+':'+pad(m)+' '+ap; };
const slotOf = t => { const m = toMin(t); return m<720?0:m<1020?1:2; };
const SLOTS = [
 {n:'Morning',r:'until 12 pm',c:'var(--m)',tip:'Heavy jobs first, while energy is high.'},
 {n:'Afternoon',r:'12 to 5 pm',c:'var(--a)',tip:'Rest first, then lighter work.'},
 {n:'Evening',r:'after 5 pm',c:'var(--e)',tip:'Family time and getting tomorrow ready.'}
];
const now = () => new Date();
function weekMonday(){ const d = now(); d.setHours(0,0,0,0); const w = d.getDay(); if (w===0) d.setDate(d.getDate()+1); else if (w===6) d.setDate(d.getDate()+2); else d.setDate(d.getDate()-(w-1)); return d; }
function dateFor(day){ const d = weekMonday(); d.setDate(d.getDate()+day-1); return d; }
function todayNum(){ const w = now().getDay(); return w>=1 && w<=5 ? w : 0; }
let sel = todayNum() || 1;
let ideaCat = 'home';

function tasksFor(day){ return state.tasks.filter(t => t.days.includes(day)).sort((a,b) => toMin(a.time)-toMin(b.time)); }
function isDone(id, day){ return (state.done[ymd(dateFor(day))]||[]).includes(id); }
function setDoneKey(id, k, v){ let a = (state.done[k]||[]).filter(x => x!==id); if (v) a.push(id); state.done[k] = a; save(); }
function setDone(id, day, v){ setDoneKey(id, ymd(dateFor(day)), v); }

/* ---------- storage: localStorage on the web, Capacitor Preferences in the app ---------- */
function clean(raw){
 // Accepts saved state or a backup file; returns a safe state object or null.
 if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) return null;
 const seen = new Set();
 const tasks = raw.tasks.filter(t => t && typeof t.title === 'string' && t.title.trim()).map(t => {
  let id = typeof t.id === 'string' && t.id && !seen.has(t.id) ? t.id : nid(); seen.add(id);
  const time = /^\d{2}:\d{2}$/.test(t.time) && toMin(t.time) < 1440 ? t.time : '10:00';
  const days = [...new Set((Array.isArray(t.days)?t.days:[]).map(Number).filter(n => n>=1 && n<=5))].sort();
  return {id, title:t.title.trim().slice(0,80), time, cat:CATS[t.cat]?t.cat:'home', days:days.length?days:[1], remind:t.remind!==false};
 });
 const done = {};
 if (raw.done && typeof raw.done === 'object') for (const [k,v] of Object.entries(raw.done)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(v)) done[k] = v.filter(x => typeof x === 'string');
 return {v:1, updated:Number(raw.updated)||0, tasks, done};
}
async function load(){
 let raw = null;
 if (Prefs) { try { const r = await Prefs.get({key:KEY}); if (r && r.value) raw = JSON.parse(r.value); } catch(e){} }
 if (!raw) { try { raw = JSON.parse(localStorage.getItem(KEY)); } catch(e){} }
 state = clean(raw) || sample();
 try { fired = JSON.parse(localStorage.getItem(KEY+'.fired')) || {}; } catch(e){}
}
function persist(){
 const s = JSON.stringify(state);
 try { localStorage.setItem(KEY, s); } catch(e){}
 if (Prefs) Prefs.set({key:KEY, value:s}).catch(()=>{});
}
function save(){
 state.updated = Date.now();
 const keys = Object.keys(state.done).sort(); while (keys.length > 21) delete state.done[keys.shift()];
 persist();
 $('sampleNote').hidden = true;
}
function saveFired(){ try { localStorage.setItem(KEY+'.fired', JSON.stringify(fired)); } catch(e){} }
const ui = (() => { try { return JSON.parse(localStorage.getItem(KEY+'.ui')) || {}; } catch(e){ return {}; } })();
function saveUi(){ try { localStorage.setItem(KEY+'.ui', JSON.stringify(ui)); } catch(e){} }

/* ---------- render ---------- */
const tick = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const bell = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-label="reminder on"><path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 21h4"/></svg>';

function render(){
 const tn = todayNum();
 $('dateLine').textContent = now().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long'}) + (tn ? '' : ' · Weekend, showing next week');
 $('tabs').innerHTML = DAYS.map((d,i) => { const n = i+1, dt = dateFor(n); return `<button type="button" role="tab" data-day="${n}" aria-selected="${n===sel}" class="${n===tn?'today':''}">${d}<small>${dt.getDate()} ${dt.toLocaleDateString('en-IN',{month:'short'})}</small></button>`; }).join('');
 const list = tasksFor(sel);
 $('slots').innerHTML = SLOTS.map((s,si) => {
  const items = list.filter(t => slotOf(t.time)===si);
  return `<section class="slot" style="--c:${s.c}"><h2>${s.n}<span>${s.r}</span></h2><p class="tip">${s.tip}</p><ul>${items.length ? items.map(t => {
   const c = CATS[t.cat]||CATS.home, d = isDone(t.id, sel);
   return `<li class="task ${d?'done':''}" style="--cc:${c.c}"><button type="button" class="chk" data-act="toggle" data-id="${t.id}" aria-pressed="${d}" aria-label="Mark ${esc(t.title)} done">${tick}</button><div class="tx"><b>${esc(t.title)}</b><span>${fmt(t.time)} · <i>${c.n}</i>${t.remind?bell:''}</span></div><button type="button" class="ed" data-act="edit" data-id="${t.id}">Edit</button></li>`;
  }).join('') : '<li class="empty">Nothing planned. Enjoy the free time, or add something.</li>'}</ul><button type="button" class="add" data-act="add" data-slot="${si}">+ Add task</button></section>`;
 }).join('');
 $('ideaDay').textContent = FULL[sel-1];
 $('shareDay').textContent = sel===tn ? "today's" : FULL[sel-1]+"'s";
 stats(); drawArc();
}
function stats(){
 const list = tasksFor(sel), done = list.filter(t => isDone(t.id, sel)).length;
 $('stDone').textContent = done+'/'+list.length;
 $('stBar').style.width = (list.length ? done/list.length*100 : 0)+'%';
 $('stDoneT').textContent = sel===todayNum() ? 'done today' : 'done on '+DAYS[sel-1];
 const nm = now().getHours()*60 + now().getMinutes();
 const nx = list.find(t => !isDone(t.id, sel) && (sel!==todayNum() || toMin(t.time) >= nm));
 $('stNext').textContent = nx ? fmt(nx.time) : 'All set';
 $('stNextT').textContent = nx ? nx.title : 'nothing left';
}
const arc = $('arc');
function drawArc(){
 const W = arc.clientWidth||600, H = 140, L = 24, R = W-24, B = H-24, top = 22;
 const pos = m => { const f = Math.min(1, Math.max(0, (m-360)/960)); return [L+(R-L)*f, B-(B-top)*Math.sin(Math.PI*f)]; };
 let p = ''; for (let i=0; i<=60; i++){ const [x,y] = pos(360+960*i/60); p += (i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1); }
 const marks = [[360,'6 am'],[720,'noon'],[1020,'5 pm'],[1320,'10 pm']].map(([m,l]) => { const x = L+(R-L)*(m-360)/960; return `<line x1="${x}" x2="${x}" y1="${B}" y2="${B+5}" stroke="#8d96c9"/><text x="${x}" y="${H-4}" fill="#cdd3f2" font-size="12" font-family="Nunito,sans-serif" font-weight="700" text-anchor="${m===360?'start':m===1320?'end':'middle'}">${l}</text>`; }).join('');
 const dots = tasksFor(sel).map(t => { const [x,y] = pos(toMin(t.time)), c = (CATS[t.cat]||CATS.home).c, d = isDone(t.id, sel); return `<circle cx="${x}" cy="${y}" r="7" fill="${d?c:'#1a2147'}" stroke="${c}" stroke-width="3"><title>${esc(fmt(t.time)+' '+t.title)}</title></circle>`; }).join('');
 let sun = '';
 if (sel===todayNum()){ const nm = now().getHours()*60+now().getMinutes(); if (nm>=360 && nm<=1320){ const [x,y] = pos(nm); sun = `<circle cx="${x}" cy="${y}" r="17" fill="none" stroke="#f5a524" stroke-width="3" opacity=".45"/><circle cx="${x}" cy="${y}" r="10" fill="#f5a524"/><text x="${x}" y="${y-22}" fill="#f5a524" font-size="12" font-weight="800" font-family="Nunito,sans-serif" text-anchor="middle">now</text>`; } }
 arc.setAttribute('viewBox', `0 0 ${W} ${H}`);
 arc.innerHTML = `<line x1="${L}" x2="${R}" y1="${B}" y2="${B}" stroke="#3a4680"/><path d="${p}" fill="none" stroke="#3f4c8c" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/>${marks}${dots}${sun}`;
}
if ('ResizeObserver' in window) new ResizeObserver(drawArc).observe(arc); else addEventListener('resize', drawArc);

/* ---------- ideas ---------- */
function renderIdeas(){
 $('cats').innerHTML = Object.entries(CATS).map(([k,c]) => `<button type="button" data-cat="${k}" aria-pressed="${k===ideaCat}">${c.n}</button>`).join('');
 $('ilist').innerHTML = IDEAS[ideaCat].map(([t,tm],i) => `<li><div><b>${esc(t)}</b><span>Suggested ${fmt(tm)}</span></div><button type="button" data-act="idea" data-i="${i}" aria-label="Add ${esc(t)}">Add</button></li>`).join('');
}

/* ---------- sheets (modals) ---------- */
function openSheet(id){ $(id).classList.add('open'); }
function closeSheet(id){ $(id).classList.remove('open'); }
const openSheets = () => [...document.querySelectorAll('.modal.open')];

/* ---------- editor ---------- */
let editing = null, fDays = [];
const fCat = $('fCat'); fCat.innerHTML = Object.entries(CATS).map(([k,c]) => `<option value="${k}">${c.n}</option>`).join('');
function drawDays(){ $('fDays').innerHTML = DAYS.map((d,i) => `<button type="button" data-fd="${i+1}" aria-pressed="${fDays.includes(i+1)}">${d}</button>`).join(''); }
function openEditor(t, preset){
 editing = t ? t.id : null;
 const v = t || preset;
 $('mTitle').textContent = t ? 'Edit task' : 'Add task';
 $('fTitle').value = v.title||''; $('fTime').value = v.time||'10:00'; fCat.value = v.cat||'home'; $('fRem').checked = v.remind!==false;
 fDays = [...(v.days||[sel])]; drawDays();
 $('mDel').hidden = !t; $('fErr').textContent = '';
 openSheet('modal');
 if (!t || !v.title) setTimeout(() => $('fTitle').focus(), 60);
}
$('form').addEventListener('submit', e => {
 e.preventDefault();
 const title = $('fTitle').value.trim(), time = $('fTime').value;
 if (!title) { $('fErr').textContent = 'Give the task a name.'; $('fTitle').focus(); return; }
 if (!time) { $('fErr').textContent = 'Pick a time.'; return; }
 if (!fDays.length) { $('fErr').textContent = 'Pick at least one day.'; return; }
 const data = {title, time, cat:fCat.value, days:[...fDays].sort(), remind:$('fRem').checked};
 if (editing) Object.assign(state.tasks.find(t => t.id===editing), data); else state.tasks.push({id:nid(), ...data});
 save(); closeSheet('modal'); render(); resched();
 toast(editing ? 'Task updated' : 'Task added');
});
$('mCancel').onclick = () => closeSheet('modal');
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target===m && m.id!=='welcome') closeSheet(m.id); }));
document.addEventListener('keydown', e => { if (e.key==='Escape') openSheets().forEach(m => m.id!=='welcome' && closeSheet(m.id)); });
$('fDays').addEventListener('click', e => { const b = e.target.closest('[data-fd]'); if (!b) return; const n = +b.dataset.fd; fDays = fDays.includes(n) ? fDays.filter(x => x!==n) : [...fDays, n]; drawDays(); });
let lastDel = null;
$('mDel').onclick = () => {
 const i = state.tasks.findIndex(t => t.id===editing); if (i<0) return;
 lastDel = {t:state.tasks[i], i}; state.tasks.splice(i,1);
 save(); closeSheet('modal'); render(); resched();
 toast('Task deleted', {label:'Undo', onClick:() => { if (lastDel){ state.tasks.splice(lastDel.i, 0, lastDel.t); lastDel = null; save(); render(); resched(); } }});
};

/* ---------- toast ---------- */
let tTimer, tAction = null;
function toast(msg, opt){
 opt = opt || {};
 $('tMsg').textContent = msg; tAction = opt.onClick || null;
 $('tUndo').textContent = opt.label || ''; $('tUndo').hidden = !opt.label;
 $('toast').classList.add('open'); clearTimeout(tTimer);
 tTimer = setTimeout(() => $('toast').classList.remove('open'), opt.ms || 5000);
}
$('tUndo').onclick = () => { const f = tAction; tAction = null; $('toast').classList.remove('open'); if (f) f(); };

/* ---------- clicks ---------- */
document.addEventListener('click', e => {
 const b = e.target.closest('[data-act],[data-day],[data-cat]'); if (!b) return;
 if (b.dataset.day) { sel = +b.dataset.day; render(); return; }
 if (b.dataset.cat) { ideaCat = b.dataset.cat; renderIdeas(); return; }
 const id = b.dataset.id, a = b.dataset.act;
 if (a==='toggle') { const v = !isDone(id, sel); setDone(id, sel, v); render(); if (v && sel===todayNum()) clearDelivered(id); }
 else if (a==='edit') openEditor(state.tasks.find(t => t.id===id));
 else if (a==='add') openEditor(null, {time:['09:30','15:00','18:30'][+b.dataset.slot], cat:'home', days:[sel]});
 else if (a==='idea') { const [t,tm] = IDEAS[ideaCat][+b.dataset.i]; openEditor(null, {title:t, time:tm, cat:ideaCat, days:[sel]}); }
});

/* ---------- share the day's list (WhatsApp etc.) ---------- */
function dayText(){
 const list = tasksFor(sel);
 const head = '*' + FULL[sel-1] + ' plan* · ' + dateFor(sel).toLocaleDateString('en-IN',{day:'numeric',month:'short'});
 const body = SLOTS.map((s,si) => {
  const it = list.filter(t => slotOf(t.time)===si);
  return it.length ? '\n*' + s.n + '*\n' + it.map(t => (isDone(t.id, sel) ? '✅ ' : '◻️ ') + fmt(t.time) + '  ' + t.title).join('\n') : '';
 }).filter(Boolean).join('\n');
 return head + '\n' + (body || '\nNothing planned.');
}
$('shareBtn').onclick = async () => {
 const text = dayText(), title = FULL[sel-1] + ' plan';
 try {
  if (Share) { await Share.share({title, text, dialogTitle:'Send the list'}); return; }
  if (navigator.share) { await navigator.share({title, text}); return; }
 } catch(err) { if (err && (err.name==='AbortError' || /cancel/i.test(err.message||''))) return; }
 try { await navigator.clipboard.writeText(text); toast('List copied. Paste it into WhatsApp or notes.'); }
 catch(err) { location.href = 'https://wa.me/?text=' + encodeURIComponent(text); }
};

/* ---------- backup & settings ---------- */
$('moreBtn').onclick = () => { openSheet('more'); if (NATIVE) remStatus().then(s => { $('remSetNote').textContent = s.text; }); };
$('moreClose').onclick = () => closeSheet('more');
$('expBtn').onclick = async () => {
 const data = JSON.stringify({app:'weekday-planner', exported:new Date().toISOString(), ...state}, null, 1);
 const name = 'weekday-planner-backup-' + ymd(now()) + '.json';
 try {
  if (NATIVE && FS && Share) {
   const r = await FS.writeFile({path:name, data, directory:'CACHE', encoding:'utf8'});
   await Share.share({title:'Weekday Planner backup', files:[r.uri], dialogTitle:'Save or send the backup'});
  } else {
   const a = document.createElement('a');
   a.href = URL.createObjectURL(new Blob([data], {type:'application/json'})); a.download = name;
   document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
   toast('Backup saved to your downloads.');
  }
 } catch(err) { if (!/cancel/i.test((err && err.message)||'')) toast('Could not save the backup.'); }
};
$('impBtn').onclick = () => { $('impFile').value = ''; $('impFile').click(); };
$('impFile').onchange = async () => {
 const f = $('impFile').files[0]; if (!f) return;
 let next = null;
 try { next = clean(JSON.parse(await f.text())); } catch(e){}
 if (!next || !next.tasks.length) { toast('That file is not a Weekday Planner backup.'); return; }
 if (!confirm('Replace your current plan with this backup (' + next.tasks.length + ' tasks)?')) return;
 state = next; save(); render(); resched(); closeSheet('more');
 toast('Backup loaded: ' + next.tasks.length + ' tasks');
};
$('resetBtn').onclick = () => {
 if (!confirm('Start over with the sample plan? Your own tasks will be removed.')) return;
 state = sample(); persist(); render(); resched(); closeSheet('more');
 $('sampleNote').hidden = false;
 toast('Sample plan restored');
};

/* ---------- reminders: web (only while the page is open) ---------- */
let audio = null, remOn = false, current = null;
function chime(){ if (!audio) return; try { const t = audio.currentTime; [0,.25,.5].forEach((d,i) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = [784,988,1175][i]; g.gain.setValueAtTime(0,t+d); g.gain.linearRampToValueAtTime(.25,t+d+.02); g.gain.exponentialRampToValueAtTime(.001,t+d+.6); o.connect(g).connect(audio.destination); o.start(t+d); o.stop(t+d+.65); }); } catch(e){} }
async function webRemindersOn(){
 try { audio = audio || new (window.AudioContext||window.webkitAudioContext)(); await audio.resume(); } catch(e){ audio = null; }
 remOn = true; chime();
 try { if ('Notification' in window && Notification.permission==='default') await Notification.requestPermission(); } catch(e){}
 $('remBtn').textContent = 'Reminders on'; $('remBtn').classList.add('on');
 $('remNote').textContent = audio ? 'A chime plays at each task time. Keep this page open.' : 'Pop-ups show at each task time. Keep this page open.';
 check();
}
function check(){
 if (!NATIVE) {
  const tn = todayNum();
  if (tn) {
   const d = now(), nm = d.getHours()*60+d.getMinutes(), day = ymd(d);
   for (const t of tasksFor(tn)) {
    if (!t.remind || isDone(t.id, tn)) continue;
    const m = toMin(t.time), k = day+'|'+t.id;
    if (nm<m || nm>m+60) continue;
    if (fired[k] && fired[k] > Date.now()) continue;
    fired[k] = 9e15;
    for (const key of Object.keys(fired)) if (key.slice(0,10) < ymd(new Date(Date.now()-864e5*7))) delete fired[key];
    saveFired(); ring(t, k); break;
   }
  }
 }
 stats(); drawArc();
}
function ring(t, k){
 current = {t, k};
 $('aTime').textContent = 'Now · ' + fmt(t.time); $('aTitle').textContent = t.title; $('alarm').classList.add('open');
 chime();
 try { if (remOn && Notification.permission==='granted') new Notification('Weekday Planner: ' + t.title, {body:fmt(t.time), icon:'icons/icon-192.png'}); } catch(e){}
 document.title = '⏰ ' + t.title;
}
function closeAlarm(){ $('alarm').classList.remove('open'); document.title = 'Weekday Planner'; current = null; }
$('aDone').onclick = () => { if (current) { setDone(current.t.id, todayNum(), true); render(); } closeAlarm(); };
$('aSnooze').onclick = () => { if (current) { fired[current.k] = Date.now()+600000; saveFired(); toast('Snoozed for 10 minutes'); } closeAlarm(); };
$('aClose').onclick = closeAlarm;

/* ---------- reminders: Android app (real notifications, even when closed) ---------- */
const SNOOZE_BASE = 300000000;
const hash = s => { let h = 0; for (const ch of s) h = (h*31 + ch.charCodeAt(0)) | 0; return Math.abs(h) % 199999 + 1; };
async function remStatus(){
 if (!LN) return {ok:false, text:''};
 let display = 'prompt', exact = 'granted';
 try { display = (await LN.checkPermissions()).display; } catch(e){}
 try { exact = (await LN.checkExactNotificationSetting()).exact_alarm || 'granted'; } catch(e){}
 const ok = display==='granted';
 return {ok, display, exact,
  text: !ok ? 'Reminders are off. Tap to turn them on.' : exact!=='granted' ? 'On, but may be a few minutes late. Tap to fix.' : 'Reminders are on and will ring on time.'};
}
let reschedQ = Promise.resolve();
function resched(){ if (!LN) return Promise.resolve(); reschedQ = reschedQ.then(doResched).catch(e => console.warn('reschedule failed', e)); return reschedQ; }
async function doResched(){
 const st = await remStatus();
 updRemUi(st);
 // Cancel everything we scheduled before (except snoozes), then schedule afresh.
 let old = []; try { old = JSON.parse(localStorage.getItem(KEY+'.ids')) || []; } catch(e){}
 try { const p = await LN.getPending(); for (const n of p.notifications||[]) if (n.id < SNOOZE_BASE) old.push(n.id); } catch(e){}
 old = [...new Set(old)];
 if (old.length) await LN.cancel({notifications:old.map(id => ({id}))});
 if (!st.ok) { localStorage.setItem(KEY+'.ids', '[]'); return; }
 const used = new Set(), list = [];
 for (const t of state.tasks) {
  if (!t.remind) continue;
  let h = hash(t.id); while (used.has(h)) h = h % 199999 + 1; used.add(h);
  const [hour, minute] = t.time.split(':').map(Number);
  for (const d of t.days) list.push({
   id: h*10 + d,
   title: t.title,
   body: fmt(t.time) + ' · ' + (CATS[t.cat]||CATS.home).n,
   channelId: 'reminders', actionTypeId: 'TASK',
   smallIcon: 'ic_stat_sun', iconColor: '#F5A524',
   extra: {taskId:t.id, day:d},
   isExactNotification: st.exact==='granted',
   schedule: {on:{weekday:d+1, hour, minute, second:0}, allowWhileIdle:true}
  });
 }
 if (list.length) await LN.schedule({notifications:list});
 localStorage.setItem(KEY+'.ids', JSON.stringify(list.map(n => n.id)));
}
function updRemUi(st){
 if (!NATIVE) return;
 $('remBtn').textContent = st.ok ? 'Reminders on' : 'Turn on reminders';
 $('remBtn').classList.toggle('on', st.ok);
 $('remNote').textContent = st.ok ? (st.exact==='granted' ? 'They ring at each task time, even when the app is closed.' : 'On. Tap to make them ring exactly on time.') : 'Get a gentle reminder at each task time.';
}
async function snooze(n){
 const at = new Date(Date.now() + 10*60000);
 await LN.schedule({notifications:[{
  id: SNOOZE_BASE + (n.id % SNOOZE_BASE), title: n.title, body: 'Snoozed · ' + (n.body||''),
  channelId:'reminders', actionTypeId:'TASK', smallIcon:'ic_stat_sun', iconColor:'#F5A524',
  extra: n.extra || {}, isExactNotification:false, schedule:{at, allowWhileIdle:true}
 }]});
}
async function clearDelivered(taskId){
 if (!LN) return;
 try { const r = await LN.getDeliveredNotifications(); const n = (r.notifications||[]).filter(x => x.extra && x.extra.taskId===taskId); if (n.length) await LN.removeDeliveredNotifications({notifications:n}); } catch(e){}
}
async function onAction(ev){
 const n = ev.notification || {}, ex = n.extra || {};
 const task = state.tasks.find(t => t.id===ex.taskId);
 if (ev.actionId==='done' && task) {
  setDoneKey(task.id, ymd(now()), true);
  if (todayNum()) sel = todayNum();
  render(); toast('Marked done: ' + task.title);
 } else if (ev.actionId==='snooze') {
  try { await snooze(n); toast('Snoozed for 10 minutes'); } catch(e){}
 } else if (task && ex.day) { sel = todayNum() || +ex.day; render(); }
 try { await LN.removeDeliveredNotifications({notifications:[n]}); } catch(e){}
}

/* first-run welcome and reminder setup */
function showStep(n){ ['wStep1','wStep2','wStep3'].forEach((id,i) => $(id).hidden = i!==n-1); openSheet('welcome'); }
async function reminderFlow(){
 const st = await remStatus();
 showStep(!st.ok ? 1 : st.exact!=='granted' ? 2 : 3);
}
$('wAllow').onclick = async () => {
 let r = {}; try { r = await LN.requestPermissions(); } catch(e){}
 if (r.display!=='granted') {
  closeSheet('welcome'); ui.welcomed = true; saveUi();
  toast('Reminders are off. To allow them later: Settings › Apps › Weekday Planner › Notifications.', {ms:9000});
  updRemUi(await remStatus()); return;
 }
 const st = await remStatus();
 if (st.exact!=='granted') showStep(2); else { showStep(3); }
 resched();
};
$('wExact').onclick = async () => { try { await LN.changeExactNotificationSetting(); } catch(e){} showStep(3); resched(); };
$('wLater').onclick = () => { showStep(3); resched(); };
$('wSkip').onclick = () => { closeSheet('welcome'); ui.welcomed = true; saveUi(); };
$('wDone').onclick = () => { closeSheet('welcome'); ui.welcomed = true; saveUi(); resched(); };
$('remSetBtn').onclick = () => { closeSheet('more'); reminderFlow(); };

$('remBtn').onclick = () => { if (NATIVE) reminderFlow(); else webRemindersOn(); };

async function setupNative(){
 try {
  await LN.createChannel({id:'reminders', name:'Task reminders', description:'A reminder at each task time', importance:5, visibility:1, vibration:true, lights:true, lightColor:'#F5A524'});
  await LN.registerActionTypes({types:[{id:'TASK', actions:[{id:'done', title:'Done'}, {id:'snooze', title:'Snooze 10 min'}]}]});
  await LN.addListener('localNotificationActionPerformed', onAction);
 } catch(e){ console.warn(e); }
 if (App) {
  App.addListener('backButton', () => {
   const open = openSheets();
   if (open.length) { const m = open[open.length-1]; if (m.id==='welcome') { ui.welcomed = true; saveUi(); } closeSheet(m.id); }
   else if ($('alarm').classList.contains('open')) closeAlarm();
   else App.minimizeApp ? App.minimizeApp() : App.exitApp();
  });
  App.addListener('resume', () => { sel = sel || todayNum() || 1; render(); resched(); });
 }
 const st = await remStatus();
 updRemUi(st);
 if (!st.ok && !ui.welcomed) showStep(1);
 resched();
 checkUpdate();
}

/* ---------- app updates (Android): tell the user when a newer APK is on GitHub ---------- */
const newer = (a, b) => { const p = s => s.replace(/^v/,'').split('.').map(n => parseInt(n,10)||0); const x = p(a), y = p(b); for (let i=0; i<3; i++){ if ((x[i]||0)!==(y[i]||0)) return (x[i]||0) > (y[i]||0); } return false; };
async function checkUpdate(){
 if (!/^\d+\.\d+/.test(VERSION)) return;
 if (Date.now() - (ui.lastUpdateCheck||0) < 6*3600e3 && !ui.updateTag) return;
 try {
  let tag = ui.updateTag, url = ui.updateUrl;
  if (Date.now() - (ui.lastUpdateCheck||0) >= 6*3600e3) {
   const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest', {headers:{Accept:'application/vnd.github+json'}});
   if (!r.ok) return;
   const rel = await r.json();
   const apk = (rel.assets||[]).find(a => /\.apk$/i.test(a.name));
   tag = rel.tag_name; url = apk ? apk.browser_download_url : rel.html_url;
   Object.assign(ui, {lastUpdateCheck:Date.now(), updateTag:tag, updateUrl:url}); saveUi();
  }
  if (tag && newer(tag, VERSION)) toast('A new version of the app is ready.', {label:'Download', ms:15000, onClick:() => { location.href = url; }});
 } catch(e){}
}

/* ---------- start ---------- */
async function start(){
 await load();
 render(); renderIdeas();
 $('sampleNote').hidden = !!state.updated;
 $('ver').textContent = 'Weekday Planner ' + VERSION + (NATIVE ? ' · Android app' : ' · web');
 if (!NATIVE) {
  $('getApp').hidden = /Android/i.test(navigator.userAgent) ? false : true;
  if ('serviceWorker' in navigator && location.protocol==='https:') navigator.serviceWorker.register('sw.js').catch(()=>{});
 }
 setInterval(check, 20000); setTimeout(check, 1500);
 if (NATIVE && LN) setupNative();
}
start();
})();
