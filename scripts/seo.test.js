import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const home = read('index.html');
const root = 'https://in-the-outer.vercel.app/';

test('initial HTML describes the game and links both schema entities', () => {
  assert.ok(home.includes('<title>THE AXIS – Online 3D Space Exploration Game</title>'));
  const data = JSON.parse(home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data['@context'], 'https://schema.org');
  const [site, game] = data['@graph'];
  assert.equal(site['@type'], 'WebSite');
  assert.equal(game['@type'], 'VideoGame');
  assert.equal(site.mainEntity['@id'], game['@id']);
  for (const item of [site, game]) {
    assert.equal(item.url, root);
    assert.equal(item.name, 'THE AXIS');
  }
  assert.ok(home.split('<body>')[1].includes(game.description));
  assert.ok(!game.aggregateRating && !game.review);
});

test('public URLs have unique metadata and private entry points opt out', () => {
  const map = read('public/sitemap.xml');
  const quiz = read('quiz.html');
  assert.equal(map.match(/<loc>/g).length, 2);
  for (const [page, url] of [[home, root], [quiz, root + 'quiz']]) {
    assert.ok(page.includes('rel="canonical" href="' + url + '"'));
    assert.ok(page.includes('property="og:url" content="' + url + '"'));
    assert.ok(page.includes('name="twitter:card"'));
    assert.ok(page.includes('/axis-icon.svg'));
    assert.ok(map.includes('<loc>' + url + '</loc>'));
  }
  for (const file of ['controller.html', 'public/operations.html']) {
    assert.match(read(file), /name="robots" content="noindex/);
  }
  const { headers } = JSON.parse(read('vercel.json'));
  for (const key of ['pin', 'room']) {
    assert.ok(headers.some(rule => rule.has?.some(h => h.key === key) &&
      rule.headers.some(h => h.key === 'X-Robots-Tag' && h.value.includes('noindex'))));
  }
});
