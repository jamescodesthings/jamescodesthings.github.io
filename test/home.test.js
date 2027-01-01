import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { loadData } from '../src/lib/data.js';
import { renderTemplate, formatDate } from '../src/utils.js';

const root = resolve(import.meta.dirname, '..');

async function renderHome() {
  const { posts, ...data } = await loadData(root);
  return renderTemplate(resolve(root, 'src/templates/index.ejs'), {
    ...data,
    blogPosts: posts,
    formatDate,
    path: '/',
    stamp: null,
  });
}

test('the home page names James in JSON-LD, with an absolute image URL', async () => {
  const html = await renderHome();
  const person = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(person['@type'], 'Person');
  assert.equal(person.name, 'James Macmillan');
  assert.equal(person.image, 'https://codesthings.com/cv/assets/profile.jpg');
});

test('the section pill takes its name from its text, and the CampSnap box is a landmark', async () => {
  const html = await renderHome();
  const toggle = html.match(/<button[^>]*data-rail-toggle[^>]*>[\s\S]*?<\/button>/)[0];
  assert.doesNotMatch(toggle.match(/^<button[^>]*>/)[0], /aria-label/);
  assert.match(toggle, /data-rail-current>01<\/span>\s*<span class="visually-hidden">Page sections</);
  assert.match(html, /id="campsnapPopover" role="region" aria-label="CampSnap filters"/);
});
