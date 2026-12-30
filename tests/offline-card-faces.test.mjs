import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { loadStartupEngine } from './helpers/load-engine.mjs';

const source = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
const face = url => {
  assert.match(url,/^data:image\/svg\+xml,/);
  return decodeURIComponent(url.slice(url.indexOf(',')+1));
};
function client(catalog, mode) {
  const MTG = Object.create(catalog);
  const context = { MTG, document:{ querySelector:selector =>
    selector==='meta[name="mtg-build"]' && mode ? { content:mode } : null } };
  runInNewContext(source('card-images.js'),context);
  runInNewContext(source('modules/standard-ui.js'),context);
  return MTG;
}

test('private and offline builds keep card lookups on device, including imported and reverse faces', () => {
  const { MTG, complete } = loadStartupEngine();
  const hosted = client(MTG, null);
  const clients = ['local-live','ios-offline'].map(mode => client(MTG, mode));
  const scans = Object.keys(MTG.CARD_CATALOG).filter(name => hosted.cardImageURL(name).startsWith('https:'));
  assert.ok(scans.length > MTG.CARD_IMAGE_MISSING.length);
  for (const U of clients) {
    for (const variant of [undefined, 'art']) {
      for (const name of scans) {
        const text = face(U.cardImageURL(name,variant));
        assert.match(text, /<text /);
        assert.doesNotMatch(text, /(?:href=|<script|undefined)/);
      }
      for (const name of ['Forest','Ponder','Rat Token','Face-down card','Hidden card'])
        assert.equal(U.cardImageURL(name,variant),hosted.cardImageURL(name,variant));
    }
    const description = face(U.cardImageURL('Aggro Amalgam'));
    assert.ok(description.includes('Aggro Amalgam') && description.includes('{X}{G}{G}'));
    assert.match(description,/Rules name · Voracious Hydra/);
    assert.match(face(U.cardImageURL("Black Panther's Claws")),/Rules name · Hammer of Nazahn/);
  }
  complete();
  assert.match(hosted.cardImageURL('Fell Mire'),/^https:.*face=back/);
  for (const U of clients) {
    const front=face(U.cardImageURL('Fell the Profane'));
    const back=face(U.cardImageURL('Fell Mire'));
    assert.match(front,/Fell the Profane/);
    assert.match(front,/Instant/);
    assert.match(back,/Fell Mire/);
    assert.match(back,/Land/);
    assert.notEqual(front,back);
    assert.equal(back,face(U.cardImageURL('Fell Mire','art')));
    assert.equal(front,face(U.cardImageURL('Fell the Profane')));
    assert.match(face(U.cardImageURL('Consign // Oblivion')), /Consign/);
  }
});
