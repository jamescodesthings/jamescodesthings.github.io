import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { loadData } from '../src/lib/data.js';
import { renderTemplate, formatDate } from '../src/utils.js';

const root = resolve(import.meta.dirname, '..');

test('the home page names James in JSON-LD, with an absolute image URL', async () => {
  const { posts, ...data } = await loadData(root);
  const html = await renderTemplate(resolve(root, 'src/templates/index.ejs'), {
    ...data,
    blogPosts: posts,
    formatDate,
    path: '/',
    stamp: null,
  });
  const person = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(person['@type'], 'Person');
  assert.equal(person.name, 'James Macmillan');
  assert.equal(person.image, 'https://codesthings.com/cv/assets/profile.jpg');
});
