// Only locally selected files are stored. Existing printing URLs and local
// scans keep their usual precedence unless the player explicitly replaces one.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function (U) {
  const fold = value => value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]/g,'');
  let names;
  function resolve(fileName) {
    if (!names) {
      names = new Map();
      const put = (key, name) => {
        if (!key) return;
        if (names.has(key) && names.get(key) !== name) names.set(key, null);
        else names.set(key, name);
      };
      for (const name of U.STANDARD_CATALOG.legal) {
        const meta = U.CARD_CATALOG[name];
        if (!meta) continue;
        put(fold(name), name);
        put(fold(name.split(' // ')[0]), name);
        if (meta.oracleId) put(fold(meta.oracleId),name);
        if (meta.standardImportEligible) put('trk' + Number(meta.collectorNumber),name);
      }
    }
    const base = fileName.split(/[\\/]/).at(-1).replace(/\.(?:jpe?g|png|webp|avif)$/i,'');
    const code = /^trk[\s_-]*#?0*(\d{1,3})(?:\b|_)/i.exec(base);
    return names.get(code ? 'trk'+Number(code[1]) : fold(base)) || '';
  }
  const urls = new Map();
  function missingPrints() {
    return U.STANDARD_CATALOG.legal.map(name => U.CARD_CATALOG[name])
      .filter(c => c?.standardImportEligible && c.set === 'trk' && !urls.has(c.name)
        && (!U.CARD_IMAGE_PATHS[c.name] || U.CARD_IMAGE_PATHS[c.name] === U.CARD_IMAGE_PLACEHOLDER))
      .sort((a,b) => Number(a.collectorNumber) - Number(b.collectorNumber));
  }
  function imageList() {
    const lines = ['filename,card_name,oracle_id,scryfall'];
    for (const card of missingPrints()) {
      const file = 'TRK-' + String(card.collectorNumber).padStart(3,'0') + '.jpg';
      lines.push([file,card.name,card.oracleId,card.scryfallUri]
        .map(field => '"' + field.replaceAll('"','""') + '"').join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }
  const release = () => {
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
  };
  let active = null, pending;
  function database() {
    if (!pending) pending = new Promise((resolve,reject) => {
      const request = indexedDB.open('mtgPodStandardFaces',1);
      request.onupgradeneeded = () => request.result.createObjectStore('images');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    return pending;
  }
  const range = id => IDBKeyRange.bound([id,''],[id,'\uffff']);
  function transaction(db,mode,operate) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction('images',mode);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error('Could not access saved card images.'));
      operate(tx.objectStore('images'));
    });
  }
  async function load(id) {
    if (active === id) return;
    release();
    active = id;
    if (!globalThis.indexedDB) return;
    const db = await database();
    await transaction(db,'readonly',store=>{
      const cursor = store.openCursor(range(id));
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (!item || active !== id) return;
        if (U.CARD_CATALOG[item.key[1]]) urls.set(item.key[1],URL.createObjectURL(item.value));
        item.continue();
      };
    });
  }
  async function add(id,files) {
    if (id !== active) throw new Error('Open Standard again for your current profile.');
    const found = new Map(), skipped = [];
    for (const file of files) {
      const name = resolve(file.name);
      if (!name || found.has(name) || !/^image\/(jpeg|png|webp|avif)$/.test(file.type)) {
        skipped.push(file.name);
        continue;
      }
      try {
        const url = URL.createObjectURL(file);
        try {
          const img = new Image();
          img.src = url;
          await img.decode();
          found.set(name,file);
        } finally { URL.revokeObjectURL(url); }
      } catch { skipped.push(file.name); }
    }
    if (found.size) {
      const db = await database();
      if (id !== active) throw new Error('Profile changed during import.');
      await transaction(db,'readwrite', store => {
        for (const [name,file] of found) store.put(file,[id,name]);
      });
      if (id === active) for (const [name,file] of found) {
        if (urls.has(name)) URL.revokeObjectURL(urls.get(name));
        urls.set(name,URL.createObjectURL(file));
      }
    }
    return {added:found.size,skipped};
  }
  async function clear(id) {
    await transaction(await database(),'readwrite',store=>store.delete(range(id)));
    if (active === id) release();
  }
  U.StandardImages = {resolve,load,add,clear,missingPrints,imageList,size:()=>urls.size,release:()=>{active=null;release();}};
  // A network error while playing must leave the cost and rules readable.
  // The failed URL identifies the visible print, including repeated copies.
  let prints;
  U.standardFailedImage = requested => {
    if (globalThis._game?.format !== 'standard') return null;
    const url = new URL(requested);
    if (url.searchParams.get('face') === 'back') return null;
    if (!prints) {
      prints = new Map();
      for (const name of U.STANDARD_CATALOG.legal) {
        const id = U.CARD_CATALOG[name]?.scryfallId;
        if (id) prints.set(id,name);
        prints.set(name,name);
      }
    }
    const name = prints.get(url.searchParams.get('fuzzy') || url.pathname.split('/').at(-1));
    return name && U.DEFS[name] ? U.standardTextFace(name) : null;
  };
  U.standardCardImage = name => {
    if (active !== null && (globalThis._game?.format === 'standard' || !globalThis._game) && urls.has(name))
      return urls.get(name);
    if (U.CARD_CATALOG?.[name]?.standardImportEligible && !U.CARD_IMAGE_PATHS?.[name])
      return U.standardTextFace(name);
    return null;
  };
})(MTG);
