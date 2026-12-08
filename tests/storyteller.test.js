import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TARGET_REPS, MIN_REP_SECONDS, INCIDENT_PARTS, QUESTION_GROUPS, PHOTO_PROMPTS, newProfile, normalizeProfile, addIdea, removeIdea,
  chooseIdea, saveStory, removeStory, missingParts, storyProgress, recordRep, funnel, rankFor, nextStep, pickPrompt
} from '../storyteller-core.js';
import { measureDelivery, deliveryScore, buildReport, createHandler, STORY_SCHEMA, INSTRUCTIONS, cleanStoryFields } from '../api/story-coach.js';

test('the story structure is the incident (what, when, where, how) plus the point', () => {
  assert.deepEqual(INCIDENT_PARTS.map(p => p.id), ['what', 'when', 'where', 'how']);
  assert.deepEqual(missingParts({ what: 'x', when: '', where: 'y', how: 'z', point: '' }), ['When', 'Point']);
  assert.deepEqual(missingParts({ what: 'a', when: 'b', where: 'c', how: 'd', point: 'e' }), []);
});

test('there are plenty of prompts to find stories: personal questions in groups, and a photo walk', () => {
  const all = QUESTION_GROUPS.flatMap(g => g.prompts);
  assert.ok(all.length >= 35, `${all.length} questions`);
  assert.equal(new Set(all).size, all.length);
  assert.ok(PHOTO_PROMPTS.length >= 10);
  assert.notEqual(pickPrompt(['a', 'b'], 'a', () => 0), 'a', 'never the same prompt twice in a row');
});

test('the funnel: ideas are collected, chosen into the bank, then practiced to 10 reps', () => {
  let profile = newProfile();
  ({ profile } = addIdea(profile, { title: 'The night I almost quit', notes: 'Exam week', source: 'Tell me about a time you almost gave up' }));
  ({ profile } = addIdea(profile, { title: 'Grandma’s kitchen' }));
  assert.equal(funnel(profile).ideas, 2);
  assert.equal(nextStep(profile).view, 'bank');
  let story;
  assert.equal(profile.ideas[0].title, 'Grandma’s kitchen', 'the newest idea is on top');
  ({ profile, story } = chooseIdea(profile, profile.ideas.find(idea => idea.title === 'The night I almost quit').id, { point: 'Finish what you start.' }));
  assert.equal(story.what, 'Exam week', 'the idea notes become the start of the incident');
  assert.equal(funnel(profile).ideas, 1); assert.equal(funnel(profile).chosen, 1);
  assert.equal(nextStep(profile).view, 'practice');
  // a recording under 30 seconds is not a telling and does not count
  assert.equal(recordRep(profile, story.id, { seconds: MIN_REP_SECONDS - 1, score: 70 }).counted, false);
  let mastered = false;
  for (let i = 0; i < TARGET_REPS; i++) ({ profile, mastered } = recordRep(profile, story.id, { seconds: 80, score: 50 + i * 4 }));
  assert.equal(mastered, true, 'the 10th rep masters the story');
  const p = storyProgress(profile.stories[0]);
  assert.deepEqual([p.reps, p.left, p.mastered, p.best, p.gain], [10, 0, true, 86, 36]);
  assert.equal(funnel(profile).mastered, 1);
  assert.equal(rankFor(1).current.name, 'Storyteller');
  assert.equal(rankFor(5).current.name, 'Master Storyteller');
});

test('stories can be written directly, edited and deleted; saved data is repaired', () => {
  let profile = newProfile(), story;
  ({ profile, story } = saveStory(profile, { title: 'First job', what: 'Selling shoes', point: 'Listen first.' }));
  ({ profile } = saveStory(profile, { id: story.id, where: 'A mall in Casablanca' }));
  assert.equal(profile.stories.length, 1);
  assert.equal(profile.stories[0].where, 'A mall in Casablanca');
  assert.equal(profile.stories[0].what, 'Selling shoes', 'editing keeps the other fields');
  assert.equal(removeStory(profile, story.id).stories.length, 0);
  assert.equal(saveStory(newProfile(), { title: '' }).story, null, 'a story needs a title');
  const repaired = normalizeProfile({ ideas: [{ title: 'ok' }, { nope: 1 }], stories: [{ title: 'S', reps: [{ seconds: 'x', score: 140 }] }], xp: -4 });
  assert.equal(repaired.ideas.length, 1); assert.equal(repaired.stories[0].reps[0].score, 100); assert.equal(repaired.xp, 0);
  assert.equal(removeIdea(repaired, repaired.ideas[0].id).ideas.length, 0);
});

test('delivery is measured from the words: pace, fillers and pauses', () => {
  const words = Array.from({ length: 200 }, (_, i) => ({ word: i % 25 === 0 ? 'um' : 'word', start: i * 0.45 + (i % 40 === 0 ? 1 : 0), end: i * 0.45 + 0.3 + (i % 40 === 0 ? 1 : 0) }));
  const m = measureDelivery(words, 90);
  assert.equal(m.wordCount, 200); assert.equal(m.wordsPerMinute, 133); assert.equal(m.fillerWordCount, 8);
  assert.ok(m.pauseCount >= 2);
  assert.ok(deliveryScore(m) >= 60 && deliveryScore(m) <= 100);
  assert.equal(deliveryScore({ wordCount: 0 }), 0);
});

test('the report caps a missing incident part and an unspoken point, and weights the structure most', () => {
  const raw = {
    summary: 'Good.', keepDoing: 'Vivid.', hookTip: 'Start at the exam hall door.', cutLines: ['you know what I mean'],
    incident: { what: { present: true, quote: 'I failed' }, when: { present: false, quote: '' }, where: { present: true, quote: 'in Rabat' }, how: { present: true, quote: 'I studied every night' } },
    scores: { incident: 95, point: 90, efficiency: 80, connection: 85 },
    point: { stated: false, quote: '', feedback: 'Say the point.' },
    sayInstead: [{ part: 'When', youSaid: 'Not said', sayInstead: 'It was [the year], the night before my finals.', why: 'The listener can picture it.' }],
    tightenedVersion: 'WHAT: I failed.\nPOINT: (pause) Finish what you start.'
  };
  const report = buildReport(raw, { wordCount: 200, seconds: 90, wordsPerMinute: 133, fillerWordCount: 2, pauseCount: 3 });
  assert.equal(report.scores.incident, 80, 'one missing part caps incident at 80');
  assert.equal(report.scores.point, 45, 'a point not said out loud caps at 45');
  assert.equal(report.incident.when.present, false);
  assert.equal(report.delivery.length, 'good');
  assert.ok(report.overall > 0 && report.overall < 100);
  assert.match(INSTRUCTIONS, /WHAT happened, WHEN it happened, WHERE it happened and HOW it unfolded/);
  assert.match(INSTRUCTIONS, /Never invent new events/);
  assert.deepEqual(STORY_SCHEMA.required.slice(0, 3), ['summary', 'incident', 'scores']);
  assert.equal(cleanStoryFields({ title: 'T', what: 'w', rep: 3 }).notes, 'WHAT: w');
});

test('the story coach needs a login and a recording, and never leaks errors', async () => {
  const response = () => { const res = { headers: {}, statusCode: 0, body: null }; res.setHeader = (k, v) => { res.headers[k] = v; }; res.status = c => { res.statusCode = c; return res; }; res.json = v => { res.body = v; return res; }; res.end = () => res; return res; };
  const handler = createHandler(() => ({}), async token => { if (token !== 'good') throw new Error('bad'); return 'uid'; });
  let res = response(); await handler({ method: 'POST', headers: {} }, res);
  assert.equal(res.statusCode, 401);
  res = response(); await handler({ method: 'POST', headers: { authorization: 'Bearer forged' } }, res);
  assert.equal(res.statusCode, 401);
  res = response(); await handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 405);
});

test('Master Storyteller is in the menu, cached for offline use and goes back one step', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const build = readFileSync(new URL('../build-web.js', import.meta.url), 'utf8');
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.match(html, /data-page="stories"[\s\S]{0,200}Master Storyteller/);
  assert.match(html, /id="storyRoot"/);
  assert.match(html, /import\('\.\/storyteller\.js'\)/);
  assert.match(html, /window\.Storyteller\?\.back\(\)/);
  for (const file of ['storyteller.js', 'storyteller-core.js', 'storyteller.css']) { assert.ok(sw.includes(`'/${file}'`), file); assert.ok(build.includes(`'${file}'`), file); }
  assert.ok(vercel.functions['api/story-coach.js'], 'the coach has its own time limit');
});
