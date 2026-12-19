/* Reading and saving. Life Hub's files in the private data repo are only READ. The one file this app
   writes is data/money-hub.json. No data or keys live in this code. */
const OWNER='macogrande-eng', REPO='life-hub-data';
const get=(k)=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
const put=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
// Setup link: #t=<GitHub token>. On a device where Life Hub is already set up, its token is used.
(function(){const m=new URLSearchParams(location.hash.slice(1));if(m.get('t')){put('mh_token',m.get('t'));history.replaceState(null,'',location.pathname)}})();
const token=()=>get('mh_token')||get('lh_token');
async function gh(path,opt={}){
  const r=await fetch('https://api.github.com/repos/'+OWNER+'/'+REPO+path,{cache:'no-store',method:opt.method,body:opt.body,
    headers:{Authorization:'Bearer '+token(),Accept:opt.accept||'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  if(!r.ok){const e=new Error(r.status===401?'Your GitHub token is not accepted. Make a new one and open a new setup link.':'GitHub said '+r.status);e.status=r.status;throw e}
  return r;
}
const RAW='application/vnd.github.raw+json';
const file=async(name)=>(await gh('/contents/data/'+name+'.json',{accept:RAW})).json();
async function loadAll(){
  const meta=await (await gh('/contents/data/money-hub.json')).json();
  const [mh,bills,debts,accounts,settings,feed]=await Promise.all([
    gh('/git/blobs/'+meta.sha,{accept:RAW}).then(r=>r.json()),
    file('bills'),file('debts'),file('accounts'),file('settings'),file('feed-cache').catch(()=>null)]);
  return {mh,sha:meta.sha,bills:bills.rows,debts:debts.rows,accounts:accounts.rows,settings,feed};
}
const b64=(s)=>{const b=new TextEncoder().encode(s);let o='';for(let i=0;i<b.length;i+=32768)o+=String.fromCharCode.apply(null,b.subarray(i,i+32768));return btoa(o)};
async function saveMH(D){
  const r=await (await gh('/contents/data/money-hub.json',{method:'PUT',body:JSON.stringify({message:'Money Hub: save',content:b64(JSON.stringify(D.mh)),sha:D.sha})})).json();
  D.sha=r.content.sha;
}
const bankRefresh=()=>gh('/actions/workflows/bank.yml/dispatches',{method:'POST',body:JSON.stringify({ref:'main'})});

/* Add bank-feed transactions that are not in the history yet. Returns how many were added. */
function mergeFeed(D){
  const f=D.feed&&D.feed.transactions; if(!f) return 0;
  const H=D.mh.history, ids=new Set(H.map(h=>h[6]).filter(Boolean)), used=new Set();
  const rules=D.mh.rules.map(([c,rx])=>[c,new RegExp(rx)]), names=D.mh.names.map(([rx,n])=>[new RegExp(rx),n]);
  const C=D.mh.cfg.match, incomeRx=new RegExp(C.income), cardRx=new RegExp(C.card,'i'), skipRx=new RegExp(C.skip), cardSkipRx=new RegExp(C.cardSkip);
  const byName={}; H.forEach(h=>{if(h[3]==='spend')byName[h[5]]=h[4]});
  const day=(s)=>Date.parse(s)/864e5;
  const nameOf=(u,t)=>{for(const [rx,n] of names){const m=u.match(rx);if(m){const w=m[1]||'';return n.replace('$1',w.charAt(0)+w.slice(1).toLowerCase())}}return t.payee||u.slice(0,30)};
  let added=0;
  for(const a of f.accounts){
    const acct=(a.name.match(/\((\d{4})\)/)||[])[1]; if(!acct) continue;
    const card=cardRx.test(a.name);
    for(const t of a.transactions){
      if(ids.has(t.id)) continue;
      const when=t.transacted_at||t.posted; if(!when) continue;
      const date=new Date(when*1000).toLocaleDateString('en-CA',{timeZone:'America/Phoenix'}), amt=+t.amount, u=(t.description||'').toUpperCase();
      const i=H.findIndex((h,i)=>!used.has(i)&&!h[6]&&h[1]===acct&&Math.abs(h[2]-amt)<0.005&&Math.abs(day(h[0])-day(date))<=4);
      if(i>=0){used.add(i);H[i][6]=t.id;continue}
      const name=nameOf(u,t); let kind='spend',cat='';
      if(skipRx.test(u)||(card&&cardSkipRx.test(u))) kind='skip';
      else if(amt>0&&incomeRx.test(u)) kind='income';
      else{ cat=(rules.find(([c,rx])=>rx.test(u))||[])[0]||byName[name]||(card?C.cardDefault:'Other'); if(amt>0&&cat==='Other') kind='income' }
      H.push([date,acct,amt,kind,cat,name,t.id]); used.add(H.length-1); added++;
    }
  }
  return added;
}
