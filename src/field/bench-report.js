// Shared by the static deck guides and the in-browser worker results.
import { statsForBatch, exclusionReason } from './analysis.js';

export const rateText = value => Number((value * 100).toFixed(1)) + '%';
export function benchTables(rows, names, { escape, seedLink, deckLink }) {
  const byDeck = names.map(deck=>({ deck, ...statsForBatch(rows,deck) }));
  const lineup = byDeck.map(s => {
    const label = deckLink ? deckLink(s.deck) : escape(s.deck);
    const band = s.interval ? s.interval.map(rateText).join(' to ') : '—';
    return '<tr><th scope="row">'+label+'</th><td>'+s.wins+' / '+s.n+'</td><td>'+
      (s.n ? rateText(s.rate) : '—')+'</td><td>'+band+'</td></tr>';
  }).join('');
  const attempts = rows.map(row => {
    const seed = seedLink ? seedLink(row) : escape(row.seed);
    return '<tr><th scope="row">'+seed+'</th><td>'+escape(row.winner || '—')+
      '</td><td>'+escape(row.turns || '—')+'</td><td>'+(exclusionReason(row) || 'Yes')+'</td></tr>';
  }).join('');
  const table = (name, title, headings, content) =>
    '<div class="scroller" role="region" tabindex="0" aria-label="'+title+'"><table class="'+name+'">'+
    '<caption>'+title+'</caption><thead><tr>'+headings.map(h=>'<th scope="col">'+h+'</th>').join('')+
    '</tr></thead><tbody>'+content+'</tbody></table></div>';
  const html = table('bench-seats','Results by deck',['Deck','Wins / decisive','Win rate','95% interval'],lineup)+
    table('bench-games','Individual games',['Seed','Winner','Turns','Counted'],attempts);
  return {html,byDeck};
}
