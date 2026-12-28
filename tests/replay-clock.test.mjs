import test from 'node:test';
import assert from 'node:assert/strict';
import {relativeTiming} from '../scripts/replay-positions.mjs';

test('Reconstructed attacks preserve object and layer order across two engine clocks',()=>{
  function proof(start,{id=221,delay=3,layer=4,old=17,reverse=false}={}){
    const restrictions=[
      {kind:'cantAttackPlayerCard',iid:id,timestamp:start+delay,notPlayer:2,oracleLayerTimestamp:start+layer},
      {kind:'cantAttackPlayerCard',iid:13,timestamp:old,notPlayer:2},
    ].map(row=>JSON.stringify(row));
    const fingerprint=JSON.stringify({attackRestrictions:reverse?restrictions.reverse():restrictions});
    return relativeTiming(fingerprint,start,[{iid:id,timestamp:start+3}]);
  }
  const first=proof(130);
  assert.equal(first,proof(323,{reverse:true}));
  for(const mismatch of [{id:119},{delay:4},{layer:3},{old:16}]){
    assert.notEqual(first,proof(323,mismatch));
  }
});
