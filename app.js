'use strict';
const KEY='diario-v1', $=s=>document.querySelector(s);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
const fdate=d=>d.split('-').reverse().join('/');
const num=v=>{if(v===''||v==null)return null;const n=Number(String(v).replace(',','.'));return Number.isFinite(n)&&n>=0?n:null};
const fmt=n=>n==null?'–':String(Math.round(n*10)/10).replace('.',',');

// Controlla e ripulisce i dati (memoria o backup)
function clean(d){
  if(!d||!Array.isArray(d.exercises)||!Array.isArray(d.workouts))throw Error('formato non valido');
  const id=v=>{if(!/^[a-z0-9]+$/.test(v))throw Error('id non valido');return v};
  return{
    exercises:d.exercises.map(e=>({id:id(e.id),name:String(e.name),note:String(e.note||'')})),
    workouts:d.workouts.map(w=>{if(!/^\d{4}-\d\d-\d\d$/.test(w.date))throw Error('data non valida');
      return{id:id(w.id),date:w.date,note:String(w.note||''),entries:w.entries.map(x=>({exId:id(x.exId),note:String(x.note||''),
        sets:x.sets.map(s=>({w:num(s.w),r:num(s.r),rest:num(s.rest),rpe:num(s.rpe)}))}))}}),
    timer:d.timer&&Number.isFinite(d.timer.start)?d.timer:null};
}
let db={exercises:[],workouts:[],timer:null}, broken=false;
try{const raw=localStorage.getItem(KEY);if(raw)db=clean(JSON.parse(raw))}catch(e){broken=true}
function save(){
  if(broken)return;
  try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){alert('Salvataggio non riuscito: esporta subito un backup.')}
}
let tab='log', current=null, exId=null, metric='top', cmpA=null, cmpB=null;
const exName=id=>db.exercises.find(e=>e.id===id)?.name||'?';
const sorted=()=>[...db.workouts].sort((a,b)=>b.date.localeCompare(a.date));
const done=s=>s.r>0;
function active(){
  return db.workouts.find(w=>w.id===current)||db.workouts.find(w=>w.date===today());
}
// Una riga per allenamento in cui compare l'esercizio, dal più vecchio
function sessions(id){
  return sorted().reverse().map(w=>{
    const sets=w.entries.filter(x=>x.exId===id).flatMap(x=>x.sets).filter(done);
    if(!sets.length)return null;
    const avg=k=>{const v=sets.map(s=>s[k]).filter(n=>n!=null);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null};
    const top=Math.max(...sets.map(s=>s.w||0));
    return{id:w.id,date:w.date,sets,n:sets.length,top,reps:sets.reduce((a,s)=>a+s.r,0),
      topReps:Math.max(...sets.filter(s=>(s.w||0)===top).map(s=>s.r)),
      vol:sets.reduce((a,s)=>a+(s.w||0)*s.r,0),rest:avg('rest'),rpe:avg('rpe'),
      notes:[w.note,...w.entries.filter(x=>x.exId===id).map(x=>x.note)].filter(Boolean).join(' · ')};
  }).filter(Boolean);
}
const setText=s=>`${fmt(s.w||0)} kg × ${s.r}`+(s.rpe!=null?` @${fmt(s.rpe)}`:'')+(s.rest!=null?` (rec. ${fmt(s.rest)}s)`:'');
const METRICS={top:['Peso massimo (kg)',1],topReps:['Ripetizioni al peso massimo',1],reps:['Ripetizioni totali',1],n:['Serie',1],vol:['Volume (kg × rip.)',1],rest:['Recupero medio (s)',-1],rpe:['RPE medio',0]};
function delta(a,b,dir){
  if(a==null||b==null)return'';
  const d=Math.round((b-a)*10)/10;if(!d)return'<span class="mute">=</span>';
  const cls=!dir?'mute':d*dir>0?'up':'down';
  return`<span class="${cls}">${d>0?'▲ +':'▼ '}${fmt(d)}</span>`;
}
function chart(list){
  const p=list.filter(s=>s[metric]!=null);
  if(p.length<2)return'<p class="mute">Il grafico compare dopo due allenamenti con questo dato.</p>';
  const v=p.map(s=>s[metric]),min=Math.min(...v),max=Math.max(...v);
  const x=i=>40+i*290/(p.length-1),y=n=>max===min?70:120-(n-min)*100/(max-min);
  return`<svg viewBox="0 0 340 150" role="img" aria-label="${METRICS[metric][0]}">
  <text x="0" y="${max===min?74:24}">${fmt(max)}</text>${max!==min?`<text x="0" y="124">${fmt(min)}</text>`:''}
  <polyline fill="none" stroke="#c6f135" stroke-width="2" points="${v.map((n,i)=>x(i)+','+y(n)).join(' ')}"/>
  ${v.map((n,i)=>`<circle cx="${x(i)}" cy="${y(n)}" r="3" fill="#c6f135"/>`).join('')}
  <text x="40" y="145">${fdate(p[0].date)}</text><text x="330" y="145" text-anchor="end">${fdate(p.at(-1).date)}</text></svg>`;
}

const views={
log(){
  const w=active();
  if(!w)return`<h1>Allenamento</h1><button class="primary wide" data-a="new">Inizia l'allenamento di oggi</button>`;
  return`<h1>Allenamento</h1><input type="date" aria-label="Data" value="${w.date}" data-f="date">
  <textarea placeholder="Note sull'allenamento" data-f="wnote">${esc(w.note)}</textarea>
  ${w.entries.map((x,i)=>{
    const prev=sessions(x.exId).filter(s=>s.id!==w.id&&s.date<=w.date).at(-1);
    return`<section class="card"><div class="row"><h2>${esc(exName(x.exId))}</h2><button class="danger" data-a="delEntry" data-i="${i}" aria-label="Rimuovi esercizio">✕</button></div>
    <p class="mute">${prev?`Ultima volta (${fdate(prev.date)}): ${prev.sets.map(setText).join(' · ')}`:'Nessuno storico'}</p>
    <div class="set head"><span>#</span><span>kg</span><span>rip.</span><span>rec. s</span><span>RPE</span><span></span><span></span></div>
    ${x.sets.map((s,j)=>`<div class="set"><span class="mute">${j+1}</span>
      ${['w','r','rest','rpe'].map(k=>`<input inputmode="decimal" aria-label="${{w:'Peso',r:'Ripetizioni',rest:'Recupero',rpe:'RPE'}[k]} serie ${j+1}" value="${s[k]==null?'':fmt(s[k])}" data-f="${k}" data-i="${i}" data-j="${j}">`).join('')}
      <button data-a="start" data-i="${i}" data-j="${j}" aria-label="Avvia recupero">⏱</button><button class="danger" data-a="delSet" data-i="${i}" data-j="${j}" aria-label="Elimina serie">✕</button></div>`).join('')}
    <button data-a="addSet" data-i="${i}">+ Serie</button>
    <textarea placeholder="Note sull'esercizio" data-f="xnote" data-i="${i}">${esc(x.note)}</textarea></section>`}).join('')}
  <section class="card"><h2>Aggiungi esercizio</h2>
  <input id="newName" list="names" placeholder="Es. Panca piana" autocomplete="off">
  <datalist id="names">${db.exercises.map(e=>`<option value="${esc(e.name)}">`).join('')}</datalist>
  <button class="primary" data-a="addEx">Aggiungi</button></section>
  <button class="wide danger" data-a="delWorkout">Elimina questo allenamento</button>`;
},
history(){
  return'<h1>Storico</h1>'+(sorted().map(w=>`<button class="wide" data-a="open" data-id="${w.id}"><b>${fdate(w.date)}</b><br><span class="mute">${w.entries.map(x=>esc(exName(x.exId))+' ('+x.sets.filter(done).length+')').join(', ')||'Vuoto'}${w.note?'<br>'+esc(w.note):''}</span></button>`).join('')||'<p class="mute">Ancora nessun allenamento.</p>')
  +'<button class="primary wide" data-a="new">Nuovo allenamento</button>';
},
exercises(){
  const e=db.exercises.find(e=>e.id===exId);
  if(!e)return'<h1>Esercizi</h1>'+([...db.exercises].sort((a,b)=>a.name.localeCompare(b.name)).map(e=>`<button class="wide" data-a="ex" data-id="${e.id}">${esc(e.name)} <span class="mute">· ${sessions(e.id).length} allenamenti</span></button>`).join('')||'<p class="mute">Aggiungi il primo esercizio dalla scheda Allenamento.</p>');
  const list=sessions(e.id);
  const A=list.find(s=>s.id===cmpA)||list.at(-2), B=list.find(s=>s.id===cmpB)||list.at(-1);
  const opts=sel=>list.map(s=>`<option value="${s.id}" ${s.id===sel.id?'selected':''}>${fdate(s.date)}</option>`).join('');
  return`<button data-a="back">← Esercizi</button><h1>${esc(e.name)}</h1>
  <textarea placeholder="Note fisse (es. altezza del sedile)" data-f="enote">${esc(e.note)}</textarea>
  <section class="card"><h2>Andamento</h2><select data-f="metric" aria-label="Dato del grafico">${Object.entries(METRICS).map(([k,m])=>`<option value="${k}" ${k===metric?'selected':''}>${m[0]}</option>`).join('')}</select>${chart(list)}</section>
  ${list.length>1?`<section class="card"><h2>Confronto</h2><div class="row"><select data-f="a" aria-label="Primo allenamento">${opts(A)}</select><select data-f="b" aria-label="Secondo allenamento">${opts(B)}</select></div>
  <table><tr><th></th><th>Prima</th><th>Dopo</th><th>Diff.</th></tr>${Object.entries(METRICS).map(([k,[label,dir]])=>`<tr><td>${label}</td><td>${fmt(A[k])}</td><td>${fmt(B[k])}</td><td>${delta(A[k],B[k],dir)}</td></tr>`).join('')}</table></section>`:''}
  <h2>Storico</h2>${[...list].reverse().map(s=>`<section class="card"><button data-a="open" data-id="${s.id}">${fdate(s.date)}</button>
  <ol>${s.sets.map(x=>`<li>${setText(x)}</li>`).join('')}</ol>${s.notes?`<p class="mute">${esc(s.notes)}</p>`:''}</section>`).join('')||'<p class="mute">Nessuna serie registrata.</p>'}
  <button class="wide danger" data-a="delEx">Elimina esercizio</button>`;
},
data(){
  return`<h1>Backup</h1><section class="card"><p>I dati sono solo su questo telefono. Se cancelli i dati del browser o perdi il telefono, li perdi: ogni tanto salva un backup.</p>
  <button class="primary wide" data-a="export">Esporta backup</button>
  <label>Ripristina da un file di backup<input type="file" accept=".json,application/json" data-f="import"></label></section>`;
}};
function render(){
  $('#view').innerHTML=(broken?'<p class="card down">I dati salvati non sono leggibili. Non verranno sovrascritti: ripristina un backup.</p>':'')+views[tab]();
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.v===tab));
  tick();
}
function tick(){
  $('#timer').hidden=!db.timer;
  if(!db.timer)return;
  const s=Math.floor((Date.now()-db.timer.start)/1000);
  $('#clock').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}
setInterval(tick,500);
function stopTimer(){
  const t=db.timer;if(!t)return;
  const s=db.workouts.find(w=>w.id===t.w)?.entries[t.i]?.sets[t.j];
  if(s)s.rest=Math.round((Date.now()-t.start)/1000);
  db.timer=null;
}

document.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-a]');if(!b)return;
  const {a,v,id}=b.dataset,i=+b.dataset.i,j=+b.dataset.j,w=active();
  if(a==='tab'){tab=v;if(v==='exercises')exId=null}
  if(a==='new'){const n={id:uid(),date:today(),note:'',entries:[]};db.workouts.push(n);current=n.id;tab='log'}
  if(a==='open'){current=id;tab='log';scrollTo(0,0)}
  if(a==='ex'){exId=id;cmpA=cmpB=null;scrollTo(0,0)}
  if(a==='back')exId=null;
  if(a==='addEx'){
    const name=$('#newName').value.trim();if(!name)return;
    let e=db.exercises.find(e=>e.name.toLowerCase()===name.toLowerCase());
    if(!e){e={id:uid(),name,note:''};db.exercises.push(e)}
    w.entries.push({exId:e.id,note:'',sets:[{w:null,r:null,rest:null,rpe:null}]});
  }
  if(a==='addSet'){const s=w.entries[i].sets,l=s.at(-1);s.push({w:l?.w??null,r:l?.r??null,rest:null,rpe:null})}
  // gli indici cambiano dopo un'eliminazione: prima si chiude il timer
  if(a==='delSet'){stopTimer();w.entries[i].sets.splice(j,1)}
  if(a==='delEntry'){if(!confirm('Rimuovere l\'esercizio da questo allenamento?'))return;stopTimer();w.entries.splice(i,1)}
  if(a==='delWorkout'){if(!confirm('Eliminare l\'allenamento?'))return;stopTimer();db.workouts=db.workouts.filter(x=>x!==w);current=null;tab='history'}
  if(a==='delEx'){
    if(!confirm('Eliminare l\'esercizio e tutto il suo storico?'))return;
    stopTimer();db.workouts.forEach(w=>w.entries=w.entries.filter(x=>x.exId!==exId));
    db.exercises=db.exercises.filter(e=>e.id!==exId);exId=null;
  }
  if(a==='start'){stopTimer();db.timer={start:Date.now(),w:w.id,i,j}}
  if(a==='stop')stopTimer();
  if(a==='export'){
    const url=URL.createObjectURL(new Blob([JSON.stringify(db)],{type:'application/json'}));
    const l=document.createElement('a');l.href=url;l.download=`diario-backup-${today()}.json`;l.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);return;
  }
  save();render();
});
// salva mentre si scrive, senza ridisegnare
document.addEventListener('input',ev=>{
  const t=ev.target,f=t.dataset.f;if(!f)return;
  const w=active(),i=+t.dataset.i,j=+t.dataset.j;
  if(['w','r','rest','rpe'].includes(f)){
    let n=num(t.value);if(f==='rpe'&&n>10)n=10;
    w.entries[i].sets[j][f]=n;
  }
  if(f==='wnote')w.note=t.value;
  if(f==='xnote')w.entries[i].note=t.value;
  if(f==='enote')db.exercises.find(e=>e.id===exId).note=t.value;
  save();
});
document.addEventListener('change',async ev=>{
  const t=ev.target,f=t.dataset.f;
  if(f==='date'&&t.value){const w=active();w.date=t.value;current=w.id;save();render()}
  if(f==='rpe'&&num(t.value)>10)t.value='10';
  if(f==='metric'){metric=t.value;render()}
  if(f==='a'){cmpA=t.value;render()}
  if(f==='b'){cmpB=t.value;render()}
  if(f==='import'&&t.files[0]){
    try{
      const d=clean(JSON.parse(await t.files[0].text()));
      if(confirm('Sostituire tutti i dati attuali con quelli del backup?')){db=d;broken=false;current=exId=null;save();tab='history'}
    }catch(e){alert('File di backup non valido.')}
    render();
  }
});
navigator.storage?.persist?.();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
render();
