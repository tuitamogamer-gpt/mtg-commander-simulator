import { get, params, getList, esc, changeQuery, track, publicLink, copyText } from './common.js';

const form = get('#compare');
const notice = get('#compare-note');
const results = get('#comparison');
const { a, b } = form.elements;
let generation = 0;
const side = deck => '<article class="side"><img src="'+esc(deck.art)+'" alt=""><div><span class="eyebrow">'+esc(deck.level)+'</span><h2><a href="/decks/'+deck.slug+'/">'+esc(deck.name)+'</a></h2><b>'+
  esc(deck.leaders.join(' + '))+'</b><p>'+esc(deck.plan)+'</p><h3>Opening hand</h3><p>'+esc(deck.mulligan)+'</p></div></article>';
async function show() {
  const run = ++generation, first = a.value, second = b.value;
  results.replaceChildren();
  if (!first || !second || first === second) { notice.textContent = 'Choose two different decks.'; return; }
  notice.textContent = 'Checking the two lists…';
  try {
    const [left, right] = await Promise.all([getList(first), getList(second)]);
    if (run !== generation) return;
    const names = new Set(right.library.filter(c => c.mv !== null).map(c => c.name));
    const shared = [...new Set(left.library.filter(c => c.mv !== null && names.has(c.name)).map(c => c.name))];
    const rows = [
      ['Lands', d=>d.stats.lands],['Avg. spell value',d=>d.stats.avg.toFixed(2)],['Early non-X spells', d=>d.stats.early],
      ['2–4 lands in seven',d=>d.stats.opening+'%'], ['Ramp signals',d=>d.stats.counts.ramp],
      ['Draw signals', d=>d.stats.counts.draw],['Answer signals',d=>d.stats.counts.answers],
      ...left.stats.curve.map((_,i)=>['Mana value '+(i===7?'7+':i),d=>d.stats.curve[i]]),
    ];
    changeQuery({a:first,b:second});
    const match = '/?match=1.1.45001.'+left.id+'.'+right.id;
    results.innerHTML = '<div class="split sides">'+side(left)+side(right)+'</div>'+
      '<div class="scroller"><table><caption>Lists and opening odds</caption><thead><tr><th>Metric</th><th>'+esc(left.name)+'</th><th>'+esc(right.name)+
      '</th></tr></thead><tbody>'+rows.map(([key,f])=>'<tr><th scope="row">'+key+'</th><td>'+f(left)+'</td><td>'+f(right)+'</td></tr>').join('')+'</tbody></table></div>'+
      '<p class="note">Mana values include commanders and count X as zero. Early spells are non-X cards up to two mana in the library. Text signals can overlap.</p>'+
      '<h3>Shared nonlands · '+shared.length+'</h3><p>'+esc(shared.join(' · ')||'No nonland names in common.')+'</p>'+
      '<div class="actions"><a class="action" href="'+match+'">Play this matchup →</a><button id="copy-pair">Copy comparison link</button><span role="status"></span></div>';
    get('#copy-pair').onclick = e => copyText(publicLink({a:first,b:second}),e.currentTarget.nextElementSibling);
    notice.textContent = 'Comparing '+left.name+' with '+right.name+'.';
    track('comparison_open');
  } catch (error) { if (generation===run) notice.textContent=error.message; }
}
form.onsubmit = event => { event.preventDefault(); void show(); };
form.onchange = () => { generation++; results.replaceChildren(); notice.textContent='Choose Compare to update the table.'; };
if (params.has('a') && params.has('b')) {
  const chosen = [params.get('a'),params.get('b')];
  if (chosen.every(value => Array.from(a.options).some(o=>o.value===value))) {
    [a.value,b.value] = chosen;
    void show();
  } else notice.textContent='Choose two decks from the current collection.';
}
