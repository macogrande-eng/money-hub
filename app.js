const $=(s)=>document.querySelector(s);
const esc=(s)=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const fmt=(n,d=0)=>(n<0?'-':'')+'$'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const iso=(d)=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const sd=(s)=>{const [y,m,d]=s.split('-');return MN[+m-1]+' '+(+d)+(+y!==new Date().getFullYear()?', '+y:'')};
let D=null, TAB=(location.hash.slice(1)||'home'), PERIOD='now';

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
const checkPay=()=>+D.settings.takeHomePerCheck||0;
const free=()=>Math.round(checkPay())-Math.round(billsMonth()/2)-needs().reduce((a,b)=>a+b,0);
const debt=(n)=>D.debts.find(d=>d.debt===n)||{balance:0};
// Paydays are the 15th and the last day of the month. Starts with the one already received.
function paydays(n){const t=new Date(),all=[];for(let k=-1;k<n;k++){const y=t.getFullYear(),m=t.getMonth()+k;all.push(iso(new Date(y,m,15)),iso(new Date(y,m+1,0)))}
  const today=iso(t),i=all.filter(d=>d<=today).length-1;return all.slice(i,i+n+1)}
// Payments Life Hub knows about that are not part of the regular bills (Afterpay, Cash App Borrow...).
function oneTime(){const out=[];for(const d of D.debts){let left=+d.balance||0,when=d.nextPayment;const amt=+d.paymentAmount||0;
  if(!when||!amt||!left||d.every==='monthly') continue;
  const step=d.every==='weekly'?7:d.every==='2 weeks'?14:0;
  for(let i=0;i<12&&left>0.01;i++){out.push([when,d.debt,Math.min(amt,left)]);left-=amt;if(!step)break;const x=new Date(when+'T12:00');x.setDate(x.getDate()+step);when=iso(x)}}
  return out}

// ---------- debt plan ----------
const rate=(n)=>(+debt(n).apr||D.mh.apr[n]||0)/100;
function simulate(extra,order){
  let tax=+debt(C.tax).balance||0, car=+debt(C.car).balance||0, fund=+D.mh.plan.saved||0, interest=0;
  const bill=(n)=>{const b=D.bills.find(b=>b.bill===n);return b?+b.amount:0};
  const taxPay=bill(C.taxBill)/2, carPay=bill(C.car)/2, goal3=3*(billsMonth()+needs().reduce((a,b)=>a+b,0)*2);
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

function home(){
  const days=paydays(6), start=days[0], end=days[1], f=free(), extra=+D.mh.plan.extra||0, nd=needs();
  const inP=spend().filter(h=>h[0]>=start&&h[0]<end);
  const sum=(cats)=>inP.filter(h=>cats.includes(h[4])).reduce((t,h)=>t-h[2],0);
  const one=oneTime(), due=one.filter(o=>o[0]>start&&o[0]<=end), thisOne=Math.round(due.reduce((t,o)=>t+o[2],0));
  const room=f-extra-thisOne, used=Math.round(sum(WANTS)), left=room-used;
  const pay=Math.round(checkPay()), bills=Math.round(billsMonth()/2), needSum=nd.reduce((a,b)=>a+b,0);
  const step=(label,value,hint,cls='')=>line(label+(hint?`<br><small>${hint}</small>`:''),value,cls);
  const meter=(label,spent,budget)=>!budget&&!spent?'':`${line(label,spent>budget?fmt(spent-budget)+' over':fmt(budget-spent)+' left',spent>budget?'neg':'')}<div class="bar ${spent>budget?'over':''}"><i style="width:${budget>0?Math.min(100,Math.max(0,spent/budget*100)):100}%"></i></div><small>${fmt(spent)} spent of ${fmt(budget)} set aside</small>`;
  // Checking and savings come from Life Hub (what it shows); cards and loans come from the bank feed.
  const own=D.accounts.filter(a=>+a.balance).map(a=>line(esc(a.account)+`<br><small>as of ${sd(String(a.checkedAt).slice(0,10))}</small>`,fmt(+a.balance,2))).join('');
  const owed=(D.feed&&D.feed.balances?D.feed.balances.accounts:[]).filter(a=>+a.balance<0)
    .map(a=>line(esc(a.name)+`<br><small>${esc(a.org.name)}, as of ${sd(iso(new Date(a['balance-date']*1000)))}</small>`,fmt(-a.balance,2))).join('');
  const rows=days.slice(1,6).map((d,i)=>{const o=one.filter(x=>x[0]>d&&x[0]<=days[i+2]),v=f-Math.round(o.reduce((t,x)=>t+x[2],0));
    return line(sd(d)+' paycheck'+(o.length?`<br><small>also paying ${o.map(x=>esc(x[1])+' '+fmt(x[2],2)).join(', ')}</small>`:''),v<0?fmt(-v)+' short':fmt(v)+' free',v<0?'neg':'')}).join('');
  const input=(id,label,hint,val)=>`<label><span>${label}</span><input type="number" inputmode="decimal" id="${id}" value="${val}"><small>${hint}</small></label>`;

  return card(left<0?'You are over by':'You can still spend',`<p class="amount ${left<0?'neg':'green'}">${fmt(Math.abs(left))}</p><p>on extras (eating out, shopping, fun) until your next paycheck on <b>${sd(end)}</b>.</p>`)
  +card('How that number is figured',
    step(`Paycheck on ${sd(start)}`,fmt(pay),'Your take-home, from Life Hub')
    +step('Bills','-'+fmt(bills),'Half of the month\'s bills')
    +step('Needs','-'+fmt(needSum),'Set aside for groceries, gas and health')
    +step('<b>Free after needs</b>','<b>'+fmt(f)+'</b>')
    +(extra?step('Your goals','-'+fmt(extra),'Extra toward savings and debt'):'')
    +(thisOne?step('One-time payments','-'+fmt(thisOne),due.map(o=>esc(o[1])).join(', ')):'')
    +step('Already spent on extras','-'+fmt(used),`Since ${sd(start)}`)
    +step(`<b>${left<0?'Over by':'Left to spend'}</b>`,`<b>${fmt(Math.abs(left))}</b>`,'',left<0?'neg':'green')
    +`<small>Take-home is ${fmt(checkPay()*2)} a month (two paychecks).</small>`)
  +card('Your needs this paycheck',`${meter('Groceries & household',Math.round(sum([NEEDS[0]])),nd[0])}${meter('Gas & charging',Math.round(sum([NEEDS[1]])),nd[1])}${meter('Health',Math.round(sum([NEEDS[2]])),nd[2])}
    <details data-k="plan"><summary>Change the amounts</summary><div class="two">${input('nGro','Groceries','each paycheck',nd[0])}${input('nGas','Gas & charging','each paycheck',nd[1])}${input('nHea','Health','each paycheck',nd[2])}${input('extra','Goals','extra to savings and debt each paycheck',extra)}</div></details>`)
  +card('Money you have',own)
  +card('Cards and loans you owe',owed+`<small>Bank data read ${esc(feedAt())}. Tap Check bank at the top for a fresh pull.</small>`)
  +card('Your next paychecks',`<small>What is left of each one after bills and needs, before goals and extras. "Short" means that paycheck does not cover what is due.</small>${rows}`)
  +card('',`<details data-k="bills"><summary>Monthly bills: ${fmt(billsMonth(),2)}</summary>${D.bills.slice().sort((a,b)=>b.amount-a.amount).map(b=>line(esc(b.bill)+` <small>due day ${esc(b.dueDay)}</small>`,fmt(+b.amount,2))).join('')}<small>Change bills in Life Hub.</small></details>`);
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
    <label><span>Extra you put in each paycheck ($)</span><input type="number" inputmode="decimal" id="extra" value="${extra}"><small>On top of your normal payments: ${fmt(taxPay)} a month to ${T} and ${fmt(pays(C.car))} a month on the car. This is the same "goals" amount as on Home.</small></label>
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
const SCREENS={home:['Home',home],spending:['Spending',spending],debt:['Debt',debts],savings:['Savings',savings]};
function render(){
  const open=[...document.querySelectorAll('details[open]')].map(d=>d.dataset.k), y=scrollY;
  if(!SCREENS[TAB])TAB='home';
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
  if(b.dataset.t){TAB=b.dataset.t;history.replaceState(null,'','#'+TAB);render();scrollTo(0,0)}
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
  if(dirty)return;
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
