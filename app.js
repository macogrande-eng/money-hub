const $=(s)=>document.querySelector(s);
const esc=(s)=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const fmt=(n,d=0)=>(n<0?'-':'')+'$'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const iso=(d)=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const sd=(s)=>{const [y,m,d]=s.split('-');return MN[+m-1]+' '+(+d)+(+y!==new Date().getFullYear()?', '+y:'')};
let D=null, TAB=(location.hash.slice(1)||'spending'), PERIOD='now';

// Category names, debt names and matching rules come from the private data file (D.mh.cfg), never from this code.
let C=null, NEEDS=[], WANTS=[], GROUPS=[];
const useCfg=()=>{C=D.mh.cfg;NEEDS=C.needs;WANTS=C.wants;GROUPS=C.groups};
const gi=(c)=>{const i=GROUPS.findIndex(g=>g[1]&&g[1].includes(c));return i<0?GROUPS.length-1:i};

// ---------- numbers ----------
const spend=()=>D.mh.history.filter(h=>h[3]==='spend');
const monthsAll=()=>[...new Set(D.mh.history.map(h=>h[0].slice(0,7)))].sort();
function lastTwo(){const now=iso(new Date()).slice(0,7);return monthsAll().filter(m=>m<now).slice(-2)}
function catTotals(ms){const o={},set=new Set(ms);for(const h of spend()) if(set.has(h[0].slice(0,7))) o[h[4]]=(o[h[4]]||0)-h[2];return o}
const recAvg=()=>{const ms=lastTwo(),o=catTotals(ms);for(const k in o)o[k]/=ms.length||1;return o};
function needs(){const a=recAvg(),p=D.mh.plan,d=(v,c)=>v==null?Math.round(Math.max(0,a[c]||0)/2/10)*10:v;
  return [d(p.nGro,NEEDS[0]),d(p.nGas,NEEDS[1]),d(p.nHea,NEEDS[2])]}
const billsMonth=()=>D.bills.reduce((t,b)=>t+(+b.amount||0),0);
const debt=(n)=>D.debts.find(d=>d.debt===n)||{balance:0};
// ---------- debt plan ----------
const rate=(n)=>(+debt(n).apr||D.mh.apr[n]||0)/100;
function simulate(extra,order){
  let tax=+debt(C.tax).balance||0, car=+debt(C.car).balance||0, fund=+D.mh.plan.saved||0, interest=0;
  const bill=(n)=>{const b=D.bills.find(b=>b.bill===n);return b?+b.amount:0};
  const taxPay=bill(C.taxBill)/2, carPay=bill(C.carBill||C.car)/2, goal3=3*(billsMonth()+needs().reduce((a,b)=>a+b,0)*2);
  const r={done:{},bal:[tax+car]}, mark=(k,i)=>{if(r.done[k]===undefined)r.done[k]=i};
  if(tax<=0)r.done.tax=0; if(fund>=1000)r.done.f1=0; if(fund>=goal3)r.done.f3=0;
  for(let i=1;i<=480;i++){
    const a=tax*rate(C.tax)/24,b=car*rate(C.car)/24;tax+=a;car+=b;interest+=a+b;
    let pool=extra; const pi=Math.min(taxPay,tax),pc=Math.min(carPay,car);tax-=pi;car-=pc;
    if(extra>0){pool+=taxPay-pi+carPay-pc;
      const take=(need)=>{const p=Math.min(pool,Math.max(0,need));pool-=p;return p};
      fund+=take(1000-fund);tax-=take(tax);
      if(order==='car'){car-=take(car);fund+=take(goal3-fund)}else{fund+=take(goal3-fund);car-=take(car)}}
    if(tax<=.01){tax=0;mark('tax',i)} if(car<=.01){car=0;mark('car',i)}
    if(fund>=999.99)mark('f1',i); if(fund>=goal3-.01)mark('f3',i);
    r.bal.push(tax+car);
    if(!tax&&!car&&(!extra||r.done.f3!==undefined))break;
  }
  r.interest=interest;r.goal3=goal3;return r;
}
// i counts paychecks from now (two a month).
const when=(i)=>{if(i===undefined)return 'not reached';if(i===0)return 'done';const t=new Date(),d=new Date(t.getFullYear(),t.getMonth()+Math.ceil(i/2),1);return MN[d.getMonth()]+' '+d.getFullYear()};

// ---------- screens ----------
const card=(title,body)=>`<section class="card">${title?`<h2>${title}</h2>`:''}${body}</section>`;
const line=(a,b,cls='')=>`<div class="line"><span>${a}</span><span class="${cls}">${b}</span></div>`;
const tile=(l,v,f)=>`<section class="card"><small>${l}</small><b>${v}</b><small>${f||''}</small></section>`;
const field=(id,label,val)=>`<label>${label}<input type="number" inputmode="decimal" id="${id}" value="${val}"></label>`;
const feedAt=()=>D.feed&&D.feed.at?D.feed.at.replace('T',' '):'never';

// ---------- bills (edited through Life Hub's own code, so Life Hub and its calendar stay in step) ----------
let EDIT=null, BUSY=false, LHW=null;
function lifeHub(action,data){
  if(!LHW){
    LHW=new Worker('../life-hub/worker.js');
    LHW.postMessage({n:0,type:'init',cfg:{token:token(),owner:CFG_OWNER,dataRepo:DATA_REPO,shareRepo:'',calApi:CAL_API,calKey:get('lh_calk'),gemini:null}});
  }
  return new Promise((ok,fail)=>{
    const n=Date.now(), stop=()=>{LHW.terminate();LHW=null};
    LHW.onmessage=(e)=>{if(e.data.n!==n)return;e.data.ok?ok(e.data.data):fail(new Error(e.data.error))};
    LHW.onerror=()=>{stop();fail(new Error('Could not reach Life Hub. Check your connection.'))};
    LHW.postMessage({n,type:'run',item:{id:'mh-'+n,action,data,label:data.name}});
  });
}
function bills(){
  if(EDIT!==null) return billForm();
  const list=D.bills.slice().sort((a,b)=>a.dueDay-b.dueDay);
  return card('Bills each month',`<p class="amount">${fmt(billsMonth(),2)}</p><small>About ${fmt(billsMonth()/2,2)} from each paycheck.</small>`)
  +card('By due date',`<small>Tap a bill to change it. Changes save to Life Hub too.</small>`
    +list.map(b=>`<button class="row" data-bill="${esc(b.bill)}"><span>${esc(b.bill)}<br><small>Due day ${esc(b.dueDay)} · ${esc(b.paidWith)}${b.autopay===true?' · autopay':''}</small></span><span>${fmt(+b.amount,2)}</span></button>`).join('')
    +`<button class="primary" id="addBill">Add a bill</button>`);
}
function billForm(){
  const b=D.bills.find(x=>x.bill===EDIT)||{paidWith:'Bills card',autopay:false};
  const inp=(id,label,val,type,extra='')=>`<label>${label}<input id="${id}" type="${type}" value="${esc(val??'')}" ${extra}></label>`;
  const opt=(v,l,sel)=>`<option value="${v}" ${sel?'selected':''}>${l}</option>`;
  return card(EDIT?'Change '+esc(EDIT):'Add a bill',
    inp('bName','Name',b.bill,'text')+inp('bAmount','Amount each month ($)',b.amount,'number','inputmode="decimal" step="0.01"')+inp('bDay','Day of the month it is due',b.dueDay,'number','inputmode="numeric"')
    +`<label>Paid with<select id="bPaid">${opt('Bills card','Bills card',b.paidWith!=='Direct')}${opt('Direct','Direct from the bank',b.paidWith==='Direct')}</select></label>`
    +inp('bCat','Category',b.category,'text')
    +`<label>Calendar reminder<select id="bRemind">${opt('',EDIT?'Leave as is':'Automatic (on unless autopay)',true)}${opt('true','On')}${opt('false','Off')}</select></label>`
    +`<label class="check"><input id="bAuto" type="checkbox" ${b.autopay===true?'checked':''}> Autopay</label>`
    +`<button class="primary" id="saveBill" ${BUSY?'disabled':''}>${BUSY?'Saving…':'Save'}</button><button class="secondary" id="cancelBill">Cancel</button>`
    +(EDIT?'<button class="link danger" id="removeBill">Remove this bill</button>':''));
}
// Keep the debt plan pointed at a bill after it is renamed.
function renamed(from,to){const c=D.mh.cfg;c.carBill=c.carBill||c.car;let hit=false;for(const k of ['taxBill','carBill'])if(c[k]===from){c[k]=to;hit=true}return hit}
async function sendBill(action,data,done){
  const fields=[...document.querySelectorAll('#main input,#main select,#main button')];
  BUSY=true;fields.forEach(f=>f.disabled=true);
  try{
    const out=await lifeHub(action,data);
    const moved=data.newName&&data.newName!==data.name, from=data.name;
    BUSY=false;EDIT=null;
    await load();
    if(moved&&renamed(from,data.newName)){render();save()}
    const notes=(out&&out.after)||[];toast(notes.length?done+' '+notes.join(' '):done);
  }catch(e){BUSY=false;fields.forEach(f=>f.disabled=false);toast('Not saved: '+e.message)}
}
function saveBill(){
  const v=(id)=>$('#'+id).value.trim(), name=v('bName'), amount=+v('bAmount'), dueDay=+v('bDay');
  if(!name)return toast('Give the bill a name.');
  if(!(amount>0))return toast('Enter the monthly amount.');
  if(!(dueDay>=1&&dueDay<=31&&Number.isInteger(dueDay)))return toast('The due day is a number from 1 to 31.');
  const d={name,amount,dueDay,paidWith:v('bPaid'),autopay:$('#bAuto').checked};
  if(v('bCat'))d.category=v('bCat');
  if(v('bRemind'))d.reminder=v('bRemind')==='true';
  if(EDIT){d.name=EDIT;if(name!==EDIT)d.newName=name}
  sendBill(EDIT?'changeBill':'addBill',d,EDIT?'Saved to Life Hub.':'Added to Life Hub.');
}

function chart(labels,series,opt={}){
  const W=Math.min(560,innerWidth)-66,H=opt.h||200,L=44,B=20,T=8,n=labels.length;
  const stacks=series.filter(s=>s.bar), mx=Math.max(1,...labels.map((_,i)=>Math.max(stacks.reduce((t,s)=>t+Math.max(0,s.v[i]),0),...series.filter(s=>!s.bar).map(s=>s.v[i]||0))))*1.08;
  const x=(i)=>L+(W-L)*(stacks.length?(i+.5)/n:i/Math.max(1,n-1)), y=(v)=>T+(H-T-B)*(1-v/mx);
  let s=`<svg width="${W}" height="${H}" role="img">`;
  for(let i=0;i<=3;i++){const v=mx*i/3;s+=`<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#2E3640"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end">${v>=1000?'$'+(v/1000).toFixed(1)+'k':'$'+Math.round(v)}</text>`}
  const step=Math.ceil(n/6);labels.forEach((l,i)=>{if(opt.all?l:i%step===0)s+=`<text x="${x(i)}" y="${H-5}" text-anchor="middle">${l}</text>`});
  const acc=labels.map(()=>0),bw=(W-L)/n*.62;
  for(const se of stacks) se.v.forEach((v,i)=>{if(v<=0)return;s+=`<rect x="${x(i)-bw/2}" y="${y(acc[i]+v)}" width="${bw}" height="${Math.max(0,y(acc[i])-y(acc[i]+v)-1)}" style="fill:${se.c}"><title>${labels[i]}: ${se.name} ${fmt(v)}</title></rect>`;acc[i]+=v});
  for(const se of series.filter(s=>!s.bar)) s+=`<polyline style="fill:none;stroke:${se.c};stroke-width:2" points="${se.v.map((v,i)=>x(i)+','+y(v)).join(' ')}"/>`;
  return s+'</svg>'+`<div class="legend">${series.map(se=>`<span><i style="background:${se.c}"></i>${se.name}</span>`).join('')}</div>`;
}

function spending(){
  const ms=monthsAll().slice(-12), per=ms.map(m=>catTotals([m]));
  const series=GROUPS.map((g,i)=>({name:g[0],c:`var(--s${i+1})`,bar:1,v:per.map(o=>Object.entries(o).filter(([c])=>gi(c)===i).reduce((t,[,v])=>t+v,0))}));
  series.push({name:'Money in',c:'var(--ink)',v:ms.map(m=>D.mh.history.filter(h=>h[3]==='income'&&h[0].startsWith(m)).reduce((t,h)=>t+h[2],0))});
  const rm=PERIOD==='now'?lastTwo():PERIOD==='month'?[ms[ms.length-1]]:ms, div=PERIOD==='now'?(rm.length||1):1, tot=catTotals(rm), set=new Set(rm);
  const places={};for(const h of spend()) if(set.has(h[0].slice(0,7))){const k=h[4]+'|'+h[5];places[k]=(places[k]||0)-h[2]/div}
  const pl=Object.entries(places).map(([k,v])=>[...k.split('|'),v]).sort((a,b)=>b[2]-a[2]);
  const cats=Object.entries(tot).map(([c,v])=>[c,v/div]).filter(c=>c[1]>=1).sort((a,b)=>b[1]-a[1]), mx=cats.length?cats[0][1]:1;
  const catHtml=cats.map(([c,v])=>`<details data-k="${esc(c)}"><summary><div class="line" style="border:0;padding:0"><span>${esc(c)}</span><span>${fmt(v)}</span></div><div class="bar"><i style="width:${v/mx*100}%;background:var(--s${gi(c)+1})"></i></div></summary>${pl.filter(p=>p[0]===c).slice(0,12).map(p=>line(esc(p[1]),fmt(p[2]))).join('')}</details>`).join('');
  const avg=recAvg(), save=C.save.map(([c,f,how])=>[c,how,(avg[c]||0)*f]).filter(r=>r[2]>5).sort((a,b)=>b[2]-a[2]);
  return card('Income vs spending by month',chart(ms.map(m=>MN[+m.slice(5)-1]),series,{h:230}))
  +card('Where the money goes',`<div class="seg">${[['now','Per month'],['month','This month'],['year','12 months']].map(([k,l])=>`<button data-p="${k}" class="${PERIOD===k?'on':''}">${l}</button>`).join('')}</div><small>Tap a category to see the places.</small>${catHtml}`)
  +card('Top 15 places',`<small>Everyday spending only: no bills, groceries, car or debt payments</small>`+pl.filter(p=>WANTS.includes(p[0])).slice(0,15).map(p=>line(esc(p[1])+`<br><small>${esc(p[0])}</small>`,fmt(p[2]))).join(''))
  +card('Where you could save',save.map(r=>line(esc(r[0])+`<br><small>${r[1]}</small>`,fmt(r[2])+'/mo','green')).join('')+line('<b>Total</b>','<b>'+fmt(save.reduce((t,r)=>t+r[2],0))+'/mo</b>'));
}

function debts(){
  const order=D.mh.plan.order, extra=+D.mh.plan.extra||0, base=simulate(0,order), plan=simulate(extra,order);
  const owed=D.debts.filter(d=>+d.balance>0).sort((a,b)=>b.balance-a.balance), T=esc(C.tax);
  const monthly=(a)=>a.filter((_,i)=>i%2===0), a=monthly(base.bal), b=monthly(plan.bal), n=Math.max(a.length,b.length), pad=(t)=>t.concat(Array(n-t.length).fill(0));
  const t=new Date(), labels=Array.from({length:n},(_,i)=>{const d=new Date(t.getFullYear(),t.getMonth()+i,1);return d.getMonth()?'':String(d.getFullYear())});
  const tax=+debt(C.tax).balance||0, first=D.mh.track.irs[0], diff=tax-first.balance, pays=(n)=>+(D.bills.find(x=>x.bill===n)||{amount:0}).amount, taxPay=pays(C.taxBill);
  const taxRun=(x)=>{let b=tax,i=0,c=0;while(b>.01&&i<600){const it=b*rate(C.tax)/12;c+=it;b=Math.max(0,b+it-taxPay-x);i++}return[i,c]};
  const opts=[0,100,200,300,500].map(x=>{const [i,c]=taxRun(x);return line('Pay '+fmt(taxPay+x)+' a month<br><small>'+(x?fmt(x)+' more than your plan':'your IRS plan payment')+'</small>','Done '+when(i*2)+'<br><small>costs '+fmt(c)+' in interest</small>')}).join('');
  const date=(i)=>i===undefined?'needs extra':when(i);
  const steps=[['Save $1,000 for emergencies','So a surprise does not go on a card',plan.done.f1],[`Pay off ${T}`,'',plan.done.tax],
    order==='car'?['Pay off the car','',plan.done.car]:['Save 3 months of expenses',fmt(plan.goal3),plan.done.f3],
    order==='car'?['Save 3 months of expenses',fmt(plan.goal3),plan.done.f3]:['Pay off the car','',plan.done.car]]
    .map(([l,h,i],k)=>line(`<b>${k+1}.</b> ${l}`+(h?`<br><small>${h}</small>`:''),date(i))).join('');
  const free2=(r)=>r.done.tax===undefined||r.done.car===undefined?undefined:Math.max(r.done.tax,r.done.car);

  return card('What you owe',`<small>The % is the yearly interest rate. A higher % costs you more.</small>`+owed.map(d=>line(esc(d.debt)+(D.mh.apr[d.debt]?` <small>${D.mh.apr[d.debt]}%</small>`:''),fmt(+d.balance,2))).join('')+line('<b>Total</b>','<b>'+fmt(owed.reduce((s,d)=>s+ +d.balance,0),2)+'</b>')+`<small>Live from Life Hub. ${esc(C.oweNote)}</small>`)
  +card(`Plan to pay off ${T} and the car`,`<p>If you put extra money in every paycheck, this is what it does and when each step is finished.</p>
    <label><span>Extra you put in each paycheck ($)</span><input type="number" inputmode="decimal" id="extra" value="${extra}"><small>On top of your normal payments: ${fmt(taxPay)} a month to ${T} and ${fmt(pays(C.carBill||C.car))} a month on the car.</small></label>
    <small>What comes after ${T}?</small><div class="seg"><button data-o="car" class="${order==='car'?'on':''}">Car first</button><button data-o="fund" class="${order==='fund'?'on':''}">Savings first</button></div>
    <small>Your steps in order, and the month each one is done</small>${steps}`)
  +card('What the extra money gets you',line(`${T} and car both paid off with this plan`,date(free2(plan)),'green')+line('With normal payments only',date(free2(base)))+line('Interest you do not have to pay',fmt(Math.max(0,base.interest-plan.interest)),'green')
    +`<p><b>How much you still owe</b></p><small>${T} plus the car, over time. The line reaching $0 means both are paid off. Lower is better.</small>`
    +chart(labels,[{name:'Normal payments only',c:'var(--s2)',v:pad(a)},{name:'With your extra money',c:'var(--s1)',v:pad(b)}],{all:1})
    +(extra?'':'<small>Enter an extra amount above to see the two lines split apart.</small>'))
  +card(`Paying ${T} faster`,`<small>You owe ${T}</small><p class="amount">${fmt(tax)}</p><small>${Math.abs(diff)<1?'No change':(diff>0?'Up ':'Down ')+fmt(Math.abs(diff))} since ${sd(first.date)}. Change the balance in Life Hub.</small>
    <p>Pick a monthly payment to compare. This looks at ${T} alone, so dates can differ from the plan above.</p>${opts}<small>Interest is what ${T} adds on top of what you owe, estimated at ${D.mh.apr[C.tax]}% a year.</small>`);
}

function savings(){
  const p=D.mh.plan, saved=+p.saved||0, amt=+p.efAmt||0, goal3=simulate(0,p.order).goal3;
  const goal=(l,g)=>{const left=Math.max(0,g-saved);return line(l+' '+fmt(g),left===0?'done':amt>0?when(Math.ceil(left/amt)):'add an amount')+`<div class="bar"><i style="width:${Math.min(100,saved/g*100)}%"></i></div>`};
  const s=D.mh.track.scores, last=s[s.length-1];
  return card('Emergency fund',`<p class="amount green">${fmt(saved)}</p><div class="two">${field('saved','Saved so far',saved)}${field('efAmt','Put in each check',amt)}</div>${goal('Starter',1000)}${goal('3 months',goal3)}`)
  +card('Credit scores',`<div class="two">${tile('TransUnion',last.tu,sd(last.date))}${tile('Equifax',last.eq,sd(last.date))}</div>${s.length>1?chart(s.map(x=>sd(x.date)),[{name:'TransUnion',c:'var(--s1)',v:s.map(x=>x.tu)},{name:'Equifax',c:'var(--s2)',v:s.map(x=>x.eq)}],{h:160}):''}
    <div class="two"><label>New TransUnion<input type="number" id="newTu"></label><label>New Equifax<input type="number" id="newEq"></label></div><button class="secondary" id="addScore">Add scores</button>`);
}

// ---------- shell ----------
const SCREENS={spending:['Spending',spending],bills:['Bills',bills],debt:['Debt',debts],savings:['Savings',savings]};
function render(){
  const open=[...document.querySelectorAll('details[open]')].map(d=>d.dataset.k), y=scrollY;
  if(!SCREENS[TAB])TAB='spending';
  $('#main').innerHTML=SCREENS[TAB][1]();
  for(const d of document.querySelectorAll('details')) if(open.includes(d.dataset.k)) d.open=true;
  $('#nav').hidden=$('#refresh').hidden=false;
  $('#nav').innerHTML=Object.entries(SCREENS).map(([k,v])=>`<button data-t="${k}" class="${k===TAB?'on':''}">${v[0]}</button>`).join('');
  $('#asof').textContent='Bank data '+feedAt();
  scrollTo(0,y);
}
let toastT;function toast(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,4000)}
let saveT,dirty=false,chain=Promise.resolve();
function save(){dirty=true;clearTimeout(saveT);saveT=setTimeout(()=>{chain=chain.then(()=>saveMH(D)).then(()=>{dirty=false}).catch(e=>{dirty=false;toast(e.status===409?'Changed on another device. Reopen the app and try again.':'Not saved: '+e.message)})},1200)}

document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.t){EDIT=null;TAB=b.dataset.t;history.replaceState(null,'','#'+TAB);render();scrollTo(0,0)}
  else if(b.dataset.bill!==undefined){EDIT=b.dataset.bill;render();scrollTo(0,0)}
  else if(b.id==='addBill'){EDIT='';render();scrollTo(0,0)}
  else if(b.id==='cancelBill'){EDIT=null;render()}
  else if(b.id==='saveBill')saveBill();
  else if(b.id==='removeBill'){if(confirm('Remove '+EDIT+'? It is deleted from Life Hub too, with its calendar reminders.'))sendBill('removeBill',{name:EDIT},'Removed from Life Hub.')}
  else if(b.dataset.p){PERIOD=b.dataset.p;render()}
  else if(b.dataset.o){D.mh.plan.order=b.dataset.o;render();save()}
  else if(b.id==='addScore'){const tu=+$('#newTu').value,eq=+$('#newEq').value,ok=v=>v>=300&&v<=900;
    if(!ok(tu)||!ok(eq))return toast('Enter both scores (300 to 900).');
    const date=iso(new Date()),s=D.mh.track.scores.filter(x=>x.date!==date);s.push({date,tu,eq});D.mh.track.scores=s;render();save();toast('Scores added')}
  else if(b.id==='refresh'){try{await bankRefresh();toast('Bank check started. Balances update in about a minute.');setTimeout(load,75000)}catch(err){toast('Could not start the bank check: '+err.message)}}
});
document.addEventListener('change',e=>{const id=e.target.id;if(!D||!(id in D.mh.plan))return;D.mh.plan[id]=e.target.value===''?null:Math.max(0,+e.target.value);render();save()});

function setup(msg){
  $('#nav').hidden=$('#refresh').hidden=true;
  $('#main').innerHTML=card('Connect this device',`<small>${esc(msg||'Paste your Life Hub setup link or GitHub token. It stays on this device.')}</small><label>Setup link or token<input id="tk" type="password" autocomplete="off"></label><button class="primary" id="connect">Connect</button>`);
  $('#connect').onclick=()=>{const v=$('#tk').value.trim();if(!v)return;const m=v.match(/[#&]t=([^&]+)/);put('mh_token',m?decodeURIComponent(m[1]):v);load()};
}
async function load(){
  if(!token())return setup();
  if(dirty||EDIT!==null)return;
  try{
    D=await loadAll(); useCfg();
    const added=mergeFeed(D), tax=+debt(C.tax).balance||0, hist=D.mh.track.irs;
    const changed=Math.abs(hist[hist.length-1].balance-tax)>0.5;
    if(changed)hist.push({date:iso(new Date()),balance:tax});
    render(); if(added||changed)save();
  }catch(e){if(D)toast(e.message);else if(e.status===401||e.status===404)setup(e.status===404?'This token cannot see your Life Hub data.':e.message);else $('#main').innerHTML=card('Could not load',`<p>${esc(e.message)}</p>`)}
}
addEventListener('hashchange',()=>{if(D){TAB=location.hash.slice(1);render()}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&D)load()});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
load();
