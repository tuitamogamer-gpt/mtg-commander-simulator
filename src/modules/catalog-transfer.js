'use strict';

// The website distributes the full collection separately from the small
// startup set. No download changes the running engine until every pack is
// present, decoded and in its manifest slot. A network failure can be retried.
((U) => {
  // Repeated scheduler.yield() continuations have boosted priority and can
  // starve timers for the duration of a load. Use a normal task each time.
  const pause = () => new Promise(resolve => {
    if (typeof MessageChannel !== 'function') return setTimeout(resolve, 0);
    const {port1, port2} = new MessageChannel();
    port1.onmessage = () => { port1.close(); port2.close(); resolve(); };
    port2.postMessage(null);
  });

  async function decode(response, pack) {
    if (!response.ok) throw new Error('Card pack HTTP ' + response.status);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > pack.bytes) throw new Error('Unexpected card pack length');
    // Some hosts serve the compressed file with Content-Encoding: gzip,
    // in which case fetch has already decoded it.
    let payload = bytes;
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
      payload = new Uint8Array(pack.bytes);
      let offset = 0;
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        if (offset + value.length > payload.length) {
          await reader.cancel();
          throw new Error('Card pack is larger than declared');
        }
        payload.set(value, offset);
        offset += value.length;
      }
      if (offset !== payload.length) throw new Error('Incomplete card pack');
    }
    if (payload.length !== pack.bytes) throw new Error('Incomplete card pack');
    const data = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(payload));
    if (!Array.isArray(data) || data.length !== pack.ids.length || data.some((batch, i) =>
      batch?.id !== pack.ids[i] || !Array.isArray(batch.cards) || batch.cards.length !== pack.counts[i] ||
      batch.cards.some(entry => !entry?.raw?.name || !entry.oracleId || !entry.semanticClass))) {
      throw new Error('Card pack does not match this edition');
    }
    return data;
  }

  async function download({packs, base}, progress, request = fetch) {
    const controller = new AbortController();
    const results = new Array(packs.length);
    let next = 0, completed = 0;
    const compressed = typeof DecompressionStream === 'function';
    const worker = async () => {
      while (next < packs.length && !controller.signal.aborted) {
        const index = next++;
        const pack = packs[index];
        const url = new URL(pack.path + (compressed ? '.gz' : ''), base);
        let response = await request(url, {signal:controller.signal});
        // A static host may disallow serving .gz files even though the
        // browser can read them. Missing data and transient outages differ.
        if (compressed && [404, 406, 415].includes(response.status)) {
          response = await request(new URL(pack.path, base), {signal:controller.signal});
        }
        results[index] = await decode(response, pack);
        if (!controller.signal.aborted) progress('download', ++completed, packs.length);
        await pause();
      }
    };
    progress('download', 0, packs.length);
    try {
      await Promise.all(Array.from({length:Math.min(3, packs.length)}, worker));
      return results.flat();
    } catch (cause) {
      controller.abort();
      const error = new Error('Download interrupted. Check your connection and try again.', {cause});
      error.catalogRetry = true;
      throw error;
    }
  }

  async function compile(rows, progress) {
    const total = rows.length;
    progress('rules', 0, total);
    await pause();
    let deadline = performance.now() + 16;
    for (let i = 0; i < total; i++) {
      U.registerOracleBatch(rows[i]);
      if (performance.now() >= deadline || i + 1 === total) {
        progress('rules', i + 1, total);
        await pause();
        deadline = performance.now() + 16;
      }
    }
  }

  async function finish(steps, progress) {
    let deadline = performance.now() + 16;
    for (const [phase, completed, total] of steps) {
      if (completed === 0 || completed === total || performance.now() >= deadline) {
        progress(phase, completed, total);
        await pause();
        deadline = performance.now() + 16;
      }
    }
  }

  // Each segment measures a concrete unit. The four phases have different
  // costs, so the meter deliberately makes no estimate of time remaining.
  const stages = {
    download:'Downloading card files',
    rules:'Preparing rule sets',
    definitions:'Preparing cards',
    index:'Indexing the collection'
  };
  async function withProgress(host) {
    if (!host || U.oracleCatalogComplete()) return U.ensureFullCatalog();
    const meter = document.createElement('div');
    meter.className = 'catalog-meter';
    meter.innerHTML = '<div><strong role="status"></strong><output aria-live="off"></output></div>' +
      '<div class="catalog-segments" role="progressbar" aria-valuemin="0">' +
      Object.keys(stages).map(() => '<div></div>').join('') + '</div>';
    const bar = meter.lastElementChild, labels = meter.firstElementChild;
    const number = new Intl.NumberFormat('en-US');
    const show = ({detail: {phase, completed, total}}) => {
      if (!host.isConnected || !total || !Object.hasOwn(stages, phase)) return;
      if (!meter.isConnected) host.appendChild(meter);
      const step = Object.keys(stages).indexOf(phase);
      if (meter.dataset.phase !== phase) {
        meter.dataset.phase = phase;
        labels.firstElementChild.textContent = stages[phase];
        bar.setAttribute('aria-label', stages[phase] + ', step ' + (step + 1) + ' of ' + bar.children.length);
        bar.setAttribute('aria-valuemax', total);
        Array.from(bar.children).forEach((segment, index) => {
          segment.style.setProperty('--filled', index < step ? '1' : '0');
        });
      }
      labels.lastElementChild.textContent = number.format(completed) + ' / ' + number.format(total);
      bar.children[step].style.setProperty('--filled', completed / total);
      bar.setAttribute('aria-valuenow', completed);
    };
    window.addEventListener('mtg:card-catalog-progress', show);
    try { return await U.ensureFullCatalog(); }
    finally {
      window.removeEventListener('mtg:card-catalog-progress', show);
      meter.remove();
    }
  }

  U.CatalogTransfer = {download, compile, finish, withProgress};
})(globalThis.MTG ||= {});
