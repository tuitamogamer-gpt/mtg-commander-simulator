// One-shot, read-only release check. Never create a room, sign in, write a
// score or print a response, provider detail, DNS token or user identifier.
import { pathToFileURL } from 'node:url';
const production = 'https://www.mtgpod.xyz';
const guest = data => data?.ok===true && data.user===null && data.save===null && data.profile===null;

export async function checkServices(origin, request=fetch) {
  if (origin!==production && !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin)) throw Error('Use --live or a loopback service.');
  const result=[];
  const probe=async (service, path, test, type='json', optional=false) => {
    let status=0,ok=false,detail='';
    try{
      const r=await request(origin+path,{method:'GET',redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer',
        cache:'no-store',signal:AbortSignal.timeout(15000)});
      status=r.status;
      if(!r.ok)await r.body?.cancel();
      else{
        const data=type==='json'?await r.json():await r.text();
        const check=test(data);
        ok=check===true || typeof check==='string';
        if(typeof check==='string')detail=check;
      }
    }catch{ /* Storage and network errors are never printed. */ }
    result.push({service,status,ok,detail,optional});
  };
  await probe('Site','/',html=>html.includes('<link rel="canonical" href="'+production+'/"')
    && (/<meta name="google-site-verification" content="[A-Za-z0-9_-]+"/.test(html)?'HTML proof present':'No HTML proof tag detected'), 'html');
  await probe('Sitemap','/sitemap.xml',xml=>{
    const urls=Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g),m=>m[1]);
    return urls.length>0 && urls.every(u=>u.startsWith(production+'/')) && new Set(urls).size===urls.length && urls.length+' URLs';
  },'xml');
  await probe('Guest startup','/api/account?action=session&passive=1',guest);
  await probe('Account storage','/api/account?action=session',guest);
  await probe('Table discovery','/api/ws?tables=1',v=>v?.ok===true && typeof v.serverTables==='boolean');
  await probe('Live storage','/api/ws',v=>v?.ok===true && v.service==='commander-live' && ['redis','postgres','memory'].includes(v.storage) &&
    (origin!==production||v.storage!=='memory') && v.storage);
  await probe('Live prompt','/api/ws?availability=1',v=>v?.service==='commander-live' && typeof v.available==='boolean'
    && (v.available?'Live offered':'Solo fallback'));
  await probe('Opt-in scores','/api/community',v=>Array.isArray(v?.daily)&&Array.isArray(v?.weekly),'json',true);
  return result;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const endpoint=process.argv[2]==='--live'?production:process.argv[2]==='--local'?process.argv[3]:'';
  if(!endpoint)throw Error('Usage: node scripts/check-services.mjs --live | --local http://127.0.0.1:PORT');
  const result=await checkServices(endpoint);
  console.log(new Date().toISOString(),endpoint);
  console.table(result);
  console.log('A guest startup or table discovery response can succeed while storage is down. HTML proof alone does not establish search ownership.');
  if(result.some(row=>!row.ok && !row.optional))process.exitCode=1;
}
