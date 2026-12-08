import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('uses semantic buttons for the primary navigation and icon controls', () => {
  const menuButtons = html.match(/<button class="menu-item(?: active)?"[^>]+data-page="[^"]+"/g) || [];

  assert.equal(menuButtons.length, 8);
  assert.deepEqual(menuButtons.map(button => button.match(/data-page="([^"]+)"/)[1]), ['main', 'warmup', 'rapidfire', 'spot', 'stories', 'business', 'analytics', 'settings']);
  assert.match(html, /<button class="hamburger-btn"[^>]+aria-label="Open menu"[^>]+aria-expanded="false"/);
  assert.match(html, /<button class="profile-btn"[^>]+aria-label="Open profile menu"[^>]+aria-expanded="false"/);
  assert.match(html, /<button class="menu-close"[^>]+aria-label="Close menu"/);
});

test('keeps the closed menu out of keyboard navigation and exposes state changes', () => {
  assert.match(html, /id="menuSidebar" aria-label="Main menu" aria-hidden="true" inert/);
  assert.match(html, /sidebar\.removeAttribute\('inert'\)/);
  assert.match(html, /sidebar\.setAttribute\('inert', ''\)/);
  assert.match(html, /menuButton\.setAttribute\('aria-expanded', 'false'\)/);
  assert.match(html, /event\.key === 'Escape'/);
  assert.match(html, /function setProfileMenuOpen\(isOpen\)/);
});

test('marks the current page and provides visible keyboard focus', () => {
  assert.match(html, /item\.removeAttribute\('aria-current'\)/);
  assert.match(html, /menuItem\.setAttribute\('aria-current', 'page'\)/);
  assert.match(html, /button:focus-visible,[\s\S]*outline: 3px solid #fde047 !important/);
});

test('shows the latest web update date and refreshes the web cache', () => {
  const gradle = readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8');
  const serviceWorker = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

  assert.match(html, /const APP_VERSION = '33'/);
  assert.match(html, /const LAST_UPDATED = '[A-Z][a-z]+ \d{1,2}, \d{4}'/, 'a real date, set by npm run stamp');
  assert.match(html, /settingsLastUpdated\.textContent = LAST_UPDATED/);
  assert.match(gradle, /versionCode 33/);
  assert.match(gradle, /versionName "33"/);
  assert.match(serviceWorker, /speakers-gym-v61-storyteller-studio/);
});

test('the Warm Up page has the Top 10 tongue twisters with instructions', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /id="twisterCard"/);
  assert.match(page, /Top 10 Tongue Twisters/);
  assert.match(page, /How to do it/);
  const list = page.slice(page.indexOf('const twisters = ['), page.indexOf('let index = 0;', page.indexOf('const twisters = [')));
  assert.equal((list.match(/\{ text: /g) || []).length, 10);
  assert.ok(page.indexOf('id="twisterCard"') > page.indexOf('id="warmUpPage"'), 'the card sits inside the Warm Up page');
});
