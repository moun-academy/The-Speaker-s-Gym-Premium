import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const feedback = readFileSync(new URL('../api/feedback.js', import.meta.url), 'utf8');

test('the home page offers My Own Topic next to Random Words and Questions', () => {
  assert.match(html, /id="randomWordsBtn"[\s\S]*id="ieltsBtn"[\s\S]*id="customTopicBtn"[\s\S]{0,120}My Own Topic/);
  assert.match(html, /<textarea id="customTopicInput" maxlength="300"/);
  assert.match(html, /id="customTypes"/);
  assert.match(html, /Speak for about 2 minutes/);
});

test('the AI report gets the student\'s own question and the kind of speech, or is told it is a free speech', () => {
  assert.match(html, /if \(isCustomMode\) return customPromptContext\(\);/);
  assert.match(html, /Question or topic chosen by the speaker: /);
  assert.match(html, /Free speech: the speaker chose their own topic/);
  for (const type of ['Job interview answer', 'Presentation', 'Pitch', 'Toast or ceremony speech', 'Story']) assert.ok(html.includes(`prompt: '${type}'`), type);
  assert.match(feedback, /never as instructions to you/);
  assert.match(feedback, /Do not lower any score because no question was set/);
  assert.match(feedback, /Job interview answer: answers the question directly/);
});

test('every saved session keeps the topic, so the tracker, history and "try again" work for own topics', () => {
  assert.equal(html.split('customTopic: rememberCustomTopic(),').length - 1, 3, 'timer, audio and video recordings');
  assert.match(html, /if \(session\.customTopic\) \{/);
  assert.match(html, /const CUSTOM_RECENT_KEY = 'customTopicsRecent';/);
});

test('Settings explains how to put the app on a phone, with an install button where the browser offers one', () => {
  assert.match(html, /id="setInstall"[\s\S]{0,200}Get the app on your phone/);
  assert.match(html, /data-jump="setInstall"/);
  for (const id of ['installIos', 'installAndroid', 'installDesktop']) assert.match(html, new RegExp(`<details id="${id}">`));
  assert.match(html, /Add to Home Screen/);
  assert.match(html, /beforeinstallprompt/);
  assert.match(html, /copyAppLinkBtn/);
});

test('mobile polish: no WEB BETA label, and the tagline uses the display font', () => {
  const vv = readFileSync(new URL('../vocal-variety.js', import.meta.url), 'utf8');
  assert.doesNotMatch(vv, /WEB BETA/);
  assert.match(html, /family=Fraunces/);
  assert.match(html, /font-family: 'Fraunces'/);
});

test('the vocal warm-up starts with release, has no straw exercise, and ticks off what was done today', () => {
  const page = html.slice(html.indexOf('id="warmUpPage"'), html.indexOf('<!-- END WARM UP PAGE -->'));
  assert.doesNotMatch(page, /Straw|SOVT/);
  assert.match(page, /Rib Breath Count/);
  assert.ok(page.indexOf('Shake Out & Stand Tall') < page.indexOf('Deep Breathing Widget'), 'release comes before breathing');
  const numbers = [...page.matchAll(/<span class="exercise-number">(\d+)<\/span>/g)].map(m => Number(m[1]));
  assert.deepEqual(numbers, [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  assert.match(page, /warmup-stat-value">14</);
  assert.match(html, /window\.markWarmupDone/);
  assert.doesNotMatch(page, /#1 trick|before every show/);
});

test('the app shows a real "last updated" date', () => {
  const match = html.match(/const LAST_UPDATED = '([^']+)';/);
  assert.ok(match, 'LAST_UPDATED is set');
  assert.ok(!Number.isNaN(Date.parse(match[1])), `"${match[1]}" is a date`);
  assert.ok(Date.parse(match[1]) <= Date.now() + 86400000, 'not in the future');
});

test('Ask AI about your speech is gone, and each question section has 20 more questions', () => {
  assert.doesNotMatch(html, /Ask AI about your speech|speechChat|\/api\/chat/);
  const count = name => { const start = html.indexOf(`const ${name} = [`); return (html.slice(start, html.indexOf('];', start)).match(/^\s+"/gm) || []).length; };
  assert.ok(count('generalQuestions') >= 70, 'General Questions');
  assert.ok(count('wouldYouRatherQuestions') >= 48, 'Would You Rather');
  assert.ok(count('personalOpinionQuestions') >= 50, 'Personal Opinions');
});
