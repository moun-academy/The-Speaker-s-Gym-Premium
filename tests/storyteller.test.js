import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TARGET_REPS, MIN_REP_SECONDS, INCIDENT_PARTS, QUESTION_GROUPS, PHOTO_PROMPTS, newProfile, normalizeProfile, addIdea, removeIdea,
  chooseIdea, saveStory, removeStory, missingParts, storyProgress, recordRep, funnel, rankFor, nextStep, pickPrompt,
  DRILLS, DRILL_XP, recordDrill, nextFocus, parseTightened, mergeProfiles, storyLook, STORY_EMOJIS, STORY_THEMES
} from '../storyteller-core.js';
import { measureDelivery, deliveryScore, buildReport, createHandler, STORY_SCHEMA, INSTRUCTIONS, cleanStoryFields, pauseBeforePoint, STORY_PARTS, CRAFT } from '../api/story-coach.js';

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
  assert.match(INSTRUCTIONS, /Never invent events/);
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

test('every rep has one focus: first the whole story, then the coach’s fix, or the gap the last rep left', () => {
  assert.equal(nextFocus({ reps: [] }).id, 'first');
  assert.equal(nextFocus({ reps: [{ fix: 'Say when it happened first.' }] }).text, 'Say when it happened first.');
  assert.equal(nextFocus({ reps: [{ incident: { what: true, when: true, where: false, how: true } }] }).id, 'where');
  assert.equal(nextFocus({ reps: [{ incident: { what: true, when: true, where: true, how: true }, pointStated: false }] }).id, 'point');
  let profile = newProfile(), story;
  ({ profile, story } = saveStory(profile, { title: 'T' }));
  ({ profile } = recordRep(profile, story.id, { seconds: 70, score: null, focus: 'Get it out', focusMet: true, fix: 'Name the place.' }));
  const rep = profile.stories[0].reps[0];
  assert.deepEqual([rep.score, rep.focus, rep.focusMet, rep.fix], [null, 'Get it out', true, 'Name the place.'], 'a rep without a coach report keeps no score, not a zero');
  assert.equal(nextFocus(profile.stories[0]).text, 'Name the place.');
});

test('drills count per story and give a little XP; each story gets a cover', () => {
  let profile = newProfile(), story;
  ({ profile, story } = saveStory(profile, { title: 'Drill me', emoji: '🔥', theme: 'rose' }));
  profile = recordDrill(profile, story.id, 'point');
  profile = recordDrill(profile, story.id, 'nope');
  assert.equal(profile.stories[0].drills.point, 1);
  assert.equal(profile.xp, DRILL_XP);
  assert.equal(storyProgress(profile.stories[0]).drills, 1);
  assert.ok(DRILLS.length >= 4 && DRILLS.every(d => d.seconds > 0 && d.how));
  assert.deepEqual([storyLook(profile.stories[0]).emoji, storyLook(profile.stories[0]).theme.id], ['🔥', 'rose']);
  const auto = storyLook({ id: 'abc' });
  assert.ok(STORY_EMOJIS.includes(auto.emoji) && STORY_THEMES.includes(auto.theme), 'a story without a chosen cover still gets one');
});

test('the tightened version can become the story notes', () => {
  const notes = parseTightened(['WHAT: I failed my exam.', 'It hurt.', 'WHEN: In June 2019.', 'WHERE: Rabat.', 'HOW: I studied every night.', '(pause)', 'POINT: (pause) Finish what you start.'].join('\n'));
  assert.deepEqual(notes, { what: 'I failed my exam. It hurt.', when: 'In June 2019.', where: 'Rabat.', how: 'I studied every night.', point: 'Finish what you start.' });
  assert.deepEqual(parseTightened(''), {});
});

test('the device and the account merge without losing reps or bringing deleted stories back', () => {
  let phone = newProfile(), laptop, story;
  ({ profile: phone, story } = saveStory(phone, { title: 'Shared' }));
  laptop = JSON.parse(JSON.stringify(phone));
  ({ profile: phone } = recordRep(phone, story.id, { seconds: 60, score: 60, at: 1000 }));
  ({ profile: laptop } = recordRep(laptop, story.id, { seconds: 60, score: 70, at: 2000 }));
  let gone; ({ profile: laptop, story: gone } = saveStory(laptop, { title: 'Deleted later' }));
  const phoneCopy = mergeProfiles(phone, laptop);
  laptop = removeStory(laptop, gone.id);
  const merged = mergeProfiles(phoneCopy, laptop);
  assert.equal(merged.stories.length, 1);
  assert.deepEqual(merged.stories[0].reps.map(r => r.score), [60, 70]);
  assert.ok(merged.removed.includes(gone.id));
  assert.deepEqual(mergeProfiles(null, null).stories, []);
});

test('the coach checks the rep focus and names one fix for the next rep', () => {
  assert.ok(STORY_SCHEMA.required.includes('focusCheck') && STORY_SCHEMA.required.includes('oneFix'));
  assert.match(INSTRUCTIONS, /repFocus/);
  const report = buildReport({ scores: {}, focusCheck: { met: true, note: 'You said the year.' }, oneFix: 'Pause before the point.' }, { wordCount: 10, seconds: 60, wordsPerMinute: 120, fillerWordCount: 0, pauseCount: 2 });
  assert.deepEqual(report.focusCheck, { met: true, note: 'You said the year.' });
  assert.equal(report.oneFix, 'Pause before the point.');
  assert.equal(cleanStoryFields({ title: 'T', focus: 'Say the point' }).focus, 'Say the point');
});

test('the report says exactly what to fix: up to 3 fixes with the words to say, every part of the story, and the storyteller toolkit', () => {
  assert.deepEqual(STORY_PARTS, ['Opening', 'What', 'When', 'Where', 'How', 'Point', 'Ending']);
  assert.match(INSTRUCTIONS, /exact words to say instead/);
  assert.match(INSTRUCTIONS, /never generic/);
  const raw = {
    scores: { incident: 80, point: 80, efficiency: 80, connection: 80 }, point: { stated: true, quote: 'finish what you start' },
    fixes: [{ area: 'Where', youSaid: 'Not said', problem: 'The listener cannot picture you.', sayInstead: 'I was on the floor of my room in [city].', why: 'A place makes it real.' }, { area: 'Opening', youSaid: 'So um', problem: 'A slow start.', sayInstead: '', why: '' }],
    parts: [{ part: 'Point', status: 'strong', quote: 'finish what you start', note: 'Clear.' }, { part: 'Where', status: 'bogus', quote: '', note: '' }],
    craft: { hook: { done: false, note: 'Open with her question.' }, pause: { done: false, note: 'guessed' } },
    cutLines: ['you know what I mean', { quote: 'anyway', reason: 'a detour' }]
  };
  const words = ['so', 'that', 'night', 'I', 'learned', 'finish', 'what', 'you', 'start'].map((word, i) => ({ word, start: i * 0.4 + (i >= 5 ? 1.2 : 0), end: i * 0.4 + 0.3 + (i >= 5 ? 1.2 : 0) }));
  const report = buildReport(raw, { wordCount: 120, seconds: 70, wordsPerMinute: 120, fillerWordCount: 1, pauseCount: 2 }, words);
  assert.equal(report.fixes.length, 1, 'a fix without words to say is dropped');
  assert.deepEqual(report.parts.map(p => p.part), STORY_PARTS, 'all seven parts, in order');
  assert.equal(report.parts.find(p => p.part === 'Where').status, 'missing');
  assert.equal(report.parts.find(p => p.part === 'Point').status, 'strong');
  assert.deepEqual(Object.keys(report.craft), CRAFT.map(c => c.id));
  assert.equal(report.craft.pause.done, true, 'the pause before the point is measured from the timings, not guessed');
  assert.equal(report.craft.pause.seconds, 1.3);
  assert.deepEqual(report.cutLines.map(c => c.quote), ['you know what I mean', 'anyway']);
  assert.equal(pauseBeforePoint(words, 'not in the story at all'), null);
});
