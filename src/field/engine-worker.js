// Workers have no document or localStorage. User lists only exist here and
// the active tool tab. The web build bundles the startup engine at this path.
import '../data.js';
import '../app-startup.js';
import { describeList } from './analysis.js';
import { simulate } from './benchmark.js';

const U=globalThis.MTG;
U.initData(U.RAW_DATA);
const emit = (type, data={}) => postMessage({ type, ...data });
self.onmessage = async event => {
  try {
    const { text, benchmark, slugIndex, rivals, count, seed, startIndex=0 } = event.data;
    let list;
    if (text != null) {
      if (!text.trim() || text.length>50000) throw Error('Paste one 100-card Commander list.');
      emit('message',{ note:'Loading the full card collection to check your list…' });
      await U.ensureFullCatalog();
      const checked = U.importCommanderDeck(text,{name:'My playtest deck',register:false});
      if (!checked.ok) throw Error(checked.errors.slice(0,4).map(e=>e.message).join(' ') || 'Check this decklist.');
      U.registerImportedDeck(checked,{replace:true});
      list = describeList(U,checked.deck.name,checked.commanders);
      emit('custom',{ list, warnings:checked.warnings.slice(0,3).map(x=>x.message) });
    }
    if (!benchmark) return emit('done');
    const name=list?.name || U.DAILY_DECKS[slugIndex]?.[0];
    if (![1,3,5,10,20].includes(count) || !Number.isInteger(startIndex) ||
        startIndex<0 || startIndex>=count || !Number.isInteger(seed) || seed<1 || seed>99999900) throw Error('Use a valid game count and seed.');
    const names=[name,...rivals.map(i=>U.DAILY_DECKS[i]?.[0])];
    for (let i=startIndex;i<count;i++) {
      emit('progress',{ i, turn:0 });
      const row = await simulate(U,names,seed+i,{leaders:list?.leaders, onTurn(turn) {
        if (turn>0) emit('progress',{i,turn});
      }}).catch(()=>({seed:seed+i, error:true}));
      emit('game',{ row });
    }
    emit('done');
  } catch (error) {
    emit('error',{note:String(error?.message || 'Could not analyze this list.').slice(0,800)});
  }
};
