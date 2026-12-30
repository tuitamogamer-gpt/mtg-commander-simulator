// Operator-only report. Use a read-only Redis token and no database URL.
// Examples: node scripts/practice-report.mjs 7 [--json|--csv]
import { connectCommunity,createCommunity } from '../server/community.js';
import { events,period } from '../guides/community-model.js';
import { pathToFileURL } from 'node:url';

export async function practiceReport(store, days=7, now=Date.now()) {
  if (!Number.isInteger(days) || days<1 || days>90)throw Error('Choose 1 to 90 days.');
  if (!store)throw Error('Set the private Upstash URL and a read-only token before requesting counts.');
  const rows=[];
  for(let d=days-1;d>=0;d--) {
    const date=period(now-86400000*d).today;
    rows.push({date,...await store.totals(date)});
  }
  const totals=Object.fromEntries(events.map(key=>[key,rows.reduce((s,r)=>s+r[key],0)]));
  return {basis:'UTC · opt-in events. Day counts are browser-days. Actions may repeat.',rows,totals};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const env=process.env;
  const token=env.KV_REST_API_READ_ONLY_TOKEN || env.UPSTASH_REDIS_REST_READ_ONLY_TOKEN;
  const store=token ? createCommunity(connectCommunity({...env,KV_REST_API_TOKEN:token})) : null;
  try {
    const r=await practiceReport(store,Number(process.argv.find((s,i)=>i>1 && !s.startsWith('--'))||7));
    if(process.argv.includes('--json'))console.log(JSON.stringify(r,null,2));
    else if(process.argv.includes('--csv')){
      console.log(['date',...events].join(','));
      for(const row of r.rows)console.log([row.date,...events.map(k=>row[k])].join(','));
    } else {
      console.log(r.basis);
      console.table(r.rows.map(({date,visit_day,player_day,guide_view,watch_start,play_link,solo_start,solo_action,solo_finish})=>
        ({date,visit_day,player_day,guide_view,watch_start,play_link,solo_start,solo_action,solo_finish})));
      console.table(Object.entries(r.totals).map(([event,count])=>({event,count})));
    }
  }catch(error){
    console.error(store?'Could not read practice totals. Check the day range, token access and Redis availability.':error.message);
    process.exitCode=1;
  }
}
