// Master Storyteller: the rules. The screen lives in storyteller.js; the AI coach in api/story-coach.js.
// A funnel: find story ideas (questions, a photo walk, your own) → choose them into your Story Bank → practice each
// chosen story until it is mastered (10 reps). A story = the incident (what, when, where, how) + the point.

export const TARGET_REPS = 10;
export const MIN_REP_SECONDS = 30;              // shorter recordings are not a full telling and do not count as a rep
export const IDEAL_SECONDS = [60, 120];         // a told story usually lands best in one to two minutes

export const INCIDENT_PARTS = [
  { id: 'what', label: 'What', ask: 'What happened? The situation in one or two sentences.' },
  { id: 'when', label: 'When', ask: 'When was it? A time the listener can picture: "the night before my first exam".' },
  { id: 'where', label: 'Where', ask: 'Where were you? One concrete place.' },
  { id: 'how', label: 'How', ask: 'How did it unfold? The turning moment, what you did, how it ended.' }
];

export const QUESTION_GROUPS = [
  { id: 'challenges', name: 'Challenges', icon: '⛰️', prompts: [
    'Tell me about a time you failed and what it taught you.',
    'When did you almost give up, and what kept you going?',
    'What is the hardest decision you have ever had to make?',
    'Tell me about a mistake you would never make again.',
    'When did you have to start over from nothing?',
    'Tell me about a time you were afraid but did it anyway.',
    'What problem took you the longest to solve?',
    'When did something go completely wrong in front of other people?'
  ] },
  { id: 'people', name: 'People', icon: '🤝', prompts: [
    'Who changed the way you think, and how?',
    'Tell me about a stranger who helped you when you needed it.',
    'What is the best advice someone gave you, and when did you get it?',
    'Tell me about a teacher or coach you will never forget.',
    'When did a friend tell you a truth you did not want to hear?',
    'Tell me about someone you misjudged at first.',
    'Who believed in you before you believed in yourself?',
    'Tell me about a conversation that changed a relationship.'
  ] },
  { id: 'career', name: 'Work & career', icon: '💼', prompts: [
    'Tell me about your first job and what it taught you.',
    'When were you proudest of your work?',
    'Tell me about a time you disagreed with a boss or a client.',
    'What was your biggest win at work, and how did it happen?',
    'Tell me about a day at work that did not go to plan.',
    'When did you have to learn something new very fast?',
    'Tell me about a time you helped a customer or a colleague in a way that mattered.',
    'Why did you choose the work you do?'
  ] },
  { id: 'leadership', name: 'Leadership', icon: '🧭', prompts: [
    'Tell me about the first time you led a group.',
    'When did you have to make an unpopular decision?',
    'Tell me about a time you had to give difficult feedback.',
    'When did you take responsibility for something that was not your fault?',
    'Tell me about a team that worked better than you expected.',
    'When did you have to convince people who did not agree with you?'
  ] },
  { id: 'turning', name: 'Turning points', icon: '🔀', prompts: [
    'Tell me about a moment that changed the direction of your life.',
    'When did you change your mind about something important?',
    'Tell me about a trip that changed how you see the world.',
    'What is a small moment that turned out to be a big one?',
    'When did you realise you had grown up?',
    'Tell me about a risk you took that paid off.',
    'Tell me about a day you will remember for the rest of your life.',
    'When did you discover something you are really good at?'
  ] }
];

// A photo walk: your camera roll is full of stories. Each card is a way into it.
export const PHOTO_PROMPTS = [
  'Scroll to a photo from exactly one year ago. What happened just before you took it?',
  'Find the oldest photo on your phone. Why did you keep it?',
  'Find a photo of a place you will probably never go back to. What happened there?',
  'Find a photo with someone you have not spoken to in a while. What is your story together?',
  'Find a photo you took on a day that started badly. How did the day end?',
  'Find a photo of food. Who were you with and what was said at that table?',
  'Find a photo from a celebration. What almost went wrong?',
  'Find a screenshot you saved. Why did it matter to you that day?',
  'Find a photo of something you made or built. What did it take to finish it?',
  'Find a photo from a trip. What surprised you most there?',
  'Find a photo from your first week at a new job, school or home. What did you not expect?',
  'Find a photo where you look happy. What happened ten minutes earlier?'
];


// Short drills between full tellings: one part of the story at a time, timed, heard back, no AI needed.
export const DRILLS = [
  { id: 'point', icon: '🎯', name: 'Point in one breath', seconds: 15, how: 'Say only your point, in one sentence, as if it is the last thing the listener will remember.', notes: ['point'] },
  { id: 'opening', icon: '🪝', name: 'Opening line', seconds: 10, how: 'Say only your first line. Start in the middle of the action: a moment, a line of dialogue or a surprising detail.', notes: ['what'] },
  { id: 'scene', icon: '📍', name: 'Set the scene', seconds: 20, how: 'Say only when and where it happened, with one detail the listener can see.', notes: ['when', 'where'] },
  { id: 'turn', icon: '⚡', name: 'The turning moment', seconds: 30, how: 'Tell only the moment everything changed, slowly, as if in slow motion.', notes: ['how'] }
];
export const DRILL_XP = 2;

// Each story gets a cover: an emoji and a colour, so the bank reads like a collection.
export const STORY_EMOJIS = ['📖', '🔥', '🌍', '💼', '❤️', '🏔️', '🎓', '⚡', '🌱', '🎯', '🧭', '🌙'];
export const STORY_THEMES = [
  { id: 'gold', a: '#fde047', b: '#f59e0b' }, { id: 'violet', a: '#c4b5fd', b: '#7c3aed' }, { id: 'teal', a: '#67e8f9', b: '#0e7490' },
  { id: 'rose', a: '#fda4af', b: '#e11d48' }, { id: 'emerald', a: '#6ee7b7', b: '#047857' }, { id: 'sky', a: '#93c5fd', b: '#1d4ed8' }
];
const hash = value => [...String(value || '')].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7);
export function storyLook(story) {
  const h = hash(story?.id || story?.title);
  return {
    emoji: STORY_EMOJIS.includes(story?.emoji) ? story.emoji : STORY_EMOJIS[h % STORY_EMOJIS.length],
    theme: STORY_THEMES.find(theme => theme.id === story?.theme) || STORY_THEMES[h % STORY_THEMES.length]
  };
}

// ---- data
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const text = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const longText = (value, max) => String(value ?? '').replace(/\r/g, '').trim().slice(0, max);
const flag = value => (value === true || value === false ? value : null);

export const newProfile = () => ({ ideas: [], stories: [], xp: 0, removed: [], updatedAt: 0 });

function cleanRep(rep) {
  if (!rep || typeof rep !== 'object') return null;
  const n = (value, lo, hi) => { const v = Number(value); return value !== null && value !== '' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null; };
  return {
    at: n(rep.at, 0, 8.64e15) ?? Date.now(),
    seconds: n(rep.seconds, 0, 3600) ?? 0,
    score: n(rep.score, 0, 100),
    words: n(rep.words, 0, 100000),
    summary: text(rep.summary, 300),
    incident: rep.incident && typeof rep.incident === 'object'
      ? Object.fromEntries(INCIDENT_PARTS.map(part => [part.id, Boolean(rep.incident[part.id])])) : null,
    pointStated: flag(rep.pointStated),
    focus: text(rep.focus, 200),          // what this rep set out to do
    focusMet: flag(rep.focusMet),         // whether the coach heard it done
    fix: text(rep.fix, 200)               // the coach's one thing to fix, which becomes the next rep's focus
  };
}
function cleanStory(story) {
  if (!story || typeof story !== 'object' || !text(story.title, 120)) return null;
  const drills = Object.fromEntries(DRILLS.map(drill => [drill.id, Math.max(0, Math.round(Number(story.drills?.[drill.id]) || 0))]));
  return {
    id: text(story.id, 40) || uid(),
    title: text(story.title, 120),
    what: longText(story.what, 600), when: longText(story.when, 300), where: longText(story.where, 300), how: longText(story.how, 800),
    point: longText(story.point, 300),
    source: text(story.source, 300),
    emoji: STORY_EMOJIS.includes(story.emoji) ? story.emoji : '',
    theme: STORY_THEMES.some(theme => theme.id === story.theme) ? story.theme : '',
    createdAt: Number(story.createdAt) || Date.now(),
    updatedAt: Number(story.updatedAt) || Number(story.createdAt) || 0,
    drills,
    reps: (Array.isArray(story.reps) ? story.reps : []).map(cleanRep).filter(Boolean).slice(-50)
  };
}
// Story notes the AI drafted from a spoken idea, kept with the idea until it is chosen into the Story Bank.
const DRAFT_LIMITS = { what: 600, when: 300, where: 300, how: 800, point: 300 };
export function cleanDraft(draft) {
  if (!draft || typeof draft !== 'object') return null;
  const out = {};
  for (const [key, max] of Object.entries(DRAFT_LIMITS)) { const value = longText(draft[key], max); if (value) out[key] = value; }
  return Object.keys(out).length ? out : null;
}
function cleanIdea(idea) {
  if (!idea || typeof idea !== 'object' || !text(idea.title, 120)) return null;
  const draft = cleanDraft(idea.draft);
  return { id: text(idea.id, 40) || uid(), title: text(idea.title, 120), notes: longText(idea.notes, 800), source: text(idea.source, 300), createdAt: Number(idea.createdAt) || Date.now(), ...(draft ? { draft } : {}) };
}
export function normalizeProfile(raw) {
  if (!raw || typeof raw !== 'object') return newProfile();
  return {
    ideas: (Array.isArray(raw.ideas) ? raw.ideas : []).map(cleanIdea).filter(Boolean).slice(0, 300),
    stories: (Array.isArray(raw.stories) ? raw.stories : []).map(cleanStory).filter(Boolean).slice(0, 200),
    xp: Math.max(0, Number(raw.xp) || 0),
    removed: (Array.isArray(raw.removed) ? raw.removed : []).map(id => text(id, 40)).filter(Boolean).slice(-500),
    updatedAt: Math.max(0, Number(raw.updatedAt) || 0)
  };
}
const forget = (profile, id) => [...profile.removed.filter(item => item !== id), id].slice(-500);

// Two copies of the same student's profile (this device and their account) become one: nothing practiced on either is lost,
// and anything deleted or chosen on either stays gone.
export function mergeProfiles(a, b) {
  const x = normalizeProfile(a), y = normalizeProfile(b);
  const removed = [...new Set([...x.removed, ...y.removed])].slice(-500);
  const gone = new Set(removed);
  const join = (one, two, pick) => {
    const map = new Map();
    for (const item of [...one, ...two]) { if (gone.has(item.id)) continue; const have = map.get(item.id); map.set(item.id, have ? pick(have, item) : item); }
    return [...map.values()].sort((p, q) => q.createdAt - p.createdAt);
  };
  const stories = join(x.stories, y.stories, (p, q) => {
    const newer = (q.updatedAt || 0) > (p.updatedAt || 0) ? q : p;
    const reps = new Map(); [...p.reps, ...q.reps].forEach(rep => reps.set(rep.at, rep));
    const drills = Object.fromEntries(DRILLS.map(drill => [drill.id, Math.max(p.drills[drill.id] || 0, q.drills[drill.id] || 0)]));
    return { ...newer, drills, reps: [...reps.values()].sort((r, s) => r.at - s.at).slice(-50) };
  });
  return { ideas: join(x.ideas, y.ideas, p => p), stories, xp: Math.max(x.xp, y.xp), removed, updatedAt: Math.max(x.updatedAt, y.updatedAt) };
}

// ---- the funnel
export function addIdea(profile, { title, notes = '', source = '', draft = null }) {
  const idea = cleanIdea({ title, notes, source, draft, id: uid(), createdAt: Date.now() });
  if (!idea) return { profile, idea: null };
  return { profile: { ...profile, ideas: [idea, ...profile.ideas] }, idea };
}
export const removeIdea = (profile, id) => ({ ...profile, ideas: profile.ideas.filter(idea => idea.id !== id), removed: forget(profile, id) });

// What an idea brings into the Story Bank: its title, its drafted notes if it was spoken, or its quick notes as the "what".
export function ideaFields(idea) {
  const draft = idea?.draft || {};
  return { title: idea?.title || '', what: draft.what || idea?.notes || '', when: draft.when || '', where: draft.where || '', how: draft.how || '', point: draft.point || '', source: idea?.source || '' };
}
// Choosing an idea moves it down the funnel into the Story Bank, where it gets its incident notes and its point.
export function chooseIdea(profile, id, fields = {}) {
  const idea = profile.ideas.find(item => item.id === id);
  if (!idea) return { profile, story: null };
  const story = cleanStory({ ...ideaFields(idea), ...fields, id: uid(), createdAt: Date.now(), updatedAt: Date.now(), reps: [] });
  if (!story) return { profile, story: null };
  return { profile: { ...profile, ideas: profile.ideas.filter(item => item.id !== id), stories: [story, ...profile.stories], removed: forget(profile, id) }, story };
}
export function saveStory(profile, fields) {
  const existing = fields.id ? profile.stories.find(story => story.id === fields.id) : null;
  const story = cleanStory({ ...(existing || {}), ...fields, id: existing?.id || uid(), createdAt: existing?.createdAt || Date.now(), updatedAt: Date.now(), reps: existing?.reps || [], drills: existing?.drills });
  if (!story) return { profile, story: null };
  const stories = existing ? profile.stories.map(item => item.id === story.id ? story : item) : [story, ...profile.stories];
  return { profile: { ...profile, stories }, story };
}
export const removeStory = (profile, id) => ({ ...profile, stories: profile.stories.filter(story => story.id !== id), removed: forget(profile, id) });

// What a story still needs before it is ready to practice: every incident part and a point.
export function missingParts(story) {
  return [...INCIDENT_PARTS.filter(part => !String(story?.[part.id] || '').trim()).map(part => part.label), ...(String(story?.point || '').trim() ? [] : ['Point'])];
}

// The coach's tightened version, written as WHAT: / WHEN: / WHERE: / HOW: / POINT: lines, turned back into story notes.
export function parseTightened(value) {
  const out = {}; let key = null;
  for (const raw of String(value || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const m = line.match(/^\**\s*(WHAT|WHEN|WHERE|HOW|POINT)\b[^:]{0,20}:\s*\**\s*(.*)$/i);
    if (m) { key = m[1].toLowerCase(); out[key] = [out[key], m[2]].filter(Boolean).join(' '); }
    else if (key) out[key] = [out[key], line].join(' ');
  }
  for (const k of Object.keys(out)) { out[k] = out[k].replace(/\(pause\)/gi, ' ').replace(/\s+/g, ' ').trim(); if (!out[k]) delete out[k]; }
  return out;
}

// ---- practice and mastery
export function storyProgress(story) {
  const reps = story?.reps || [];
  const scored = reps.filter(rep => Number.isFinite(rep.score));
  const best = scored.length ? Math.max(...scored.map(rep => rep.score)) : null;
  const first = scored[0]?.score ?? null, last = scored.at(-1)?.score ?? null;
  return {
    reps: reps.length, target: TARGET_REPS, left: Math.max(0, TARGET_REPS - reps.length),
    mastered: reps.length >= TARGET_REPS, pct: Math.min(1, reps.length / TARGET_REPS),
    best, first, last, gain: first !== null && last !== null && scored.length > 1 ? last - first : null,
    lastSeconds: reps.at(-1)?.seconds ?? null, firstSeconds: reps[0]?.seconds ?? null,
    drills: Object.values(story?.drills || {}).reduce((sum, n) => sum + n, 0)
  };
}

const GAP_FOCUS = {
  what: 'Make it clear what happened in your first few sentences.',
  when: 'Say when it happened, so the listener can place it in time.',
  where: 'Name the place, so the listener can picture where you were.',
  how: 'Walk through how it unfolded: the turning moment and how it ended.'
};
// Every rep has one focus, so practice is deliberate: the coach's fix from the last rep, or the gap it left.
export function nextFocus(story) {
  const last = story?.reps?.at(-1);
  if (!last) return { id: 'first', text: 'Tell it from start to finish. Just get the whole story out.' };
  if (last.fix) return { id: 'coach', text: last.fix };
  const gap = last.incident ? INCIDENT_PARTS.find(part => !last.incident[part.id]) : null;
  if (gap) return { id: gap.id, text: GAP_FOCUS[gap.id] };
  if (last.pointStated === false) return { id: 'point', text: 'Say your point out loud, then pause and let it land.' };
  return { id: 'tighten', text: 'Cut one detour and land your point in under two minutes.' };
}

export function recordRep(profile, storyId, rep) {
  const clean = cleanRep({ ...rep, at: rep?.at ?? Date.now() });
  if (!clean || clean.seconds < MIN_REP_SECONDS) return { profile, counted: false, mastered: false };
  let justMastered = false;
  const stories = profile.stories.map(story => {
    if (story.id !== storyId) return story;
    const before = story.reps.length;
    const reps = [...story.reps, clean].slice(-50);
    justMastered = before < TARGET_REPS && reps.length >= TARGET_REPS;
    return { ...story, reps, updatedAt: Date.now() };
  });
  const xp = profile.xp + 10 + Math.round((clean.score ?? 0) / 10) + (justMastered ? 50 : 0);
  return { profile: { ...profile, stories, xp }, counted: true, mastered: justMastered };
}
export function recordDrill(profile, storyId, drillId) {
  if (!DRILLS.some(drill => drill.id === drillId) || !profile.stories.some(story => story.id === storyId)) return profile;
  const stories = profile.stories.map(story => story.id !== storyId ? story
    : { ...story, drills: { ...story.drills, [drillId]: (story.drills?.[drillId] || 0) + 1 }, updatedAt: Date.now() });
  return { ...profile, stories, xp: profile.xp + DRILL_XP };
}

export function funnel(profile) {
  const stories = profile.stories || [];
  const progress = stories.map(storyProgress);
  return {
    ideas: (profile.ideas || []).length,
    chosen: stories.length,
    reps: progress.reduce((sum, item) => sum + item.reps, 0),
    repTarget: stories.length * TARGET_REPS,
    inPractice: progress.filter(item => item.reps > 0 && !item.mastered).length,
    mastered: progress.filter(item => item.mastered).length
  };
}

export const RANKS = [
  { name: 'Story Collector', at: 0, icon: '📓' }, { name: 'Storyteller', at: 1, icon: '🎙️' },
  { name: 'Captivating Storyteller', at: 3, icon: '✨' }, { name: 'Master Storyteller', at: 5, icon: '👑' },
  { name: 'Legendary Storyteller', at: 10, icon: '🏆' }
];
export function rankFor(mastered) {
  let index = 0;
  RANKS.forEach((rank, i) => { if (mastered >= rank.at) index = i; });
  const current = RANKS[index], next = RANKS[index + 1] || null;
  return { current, next, toNext: next ? next.at - mastered : 0, pct: next ? (mastered - current.at) / (next.at - current.at) : 1 };
}

// The next step the funnel suggests, so the home screen always says what to do.
export function nextStep(profile) {
  const f = funnel(profile);
  if (!f.ideas && !f.chosen) return { view: 'find', text: 'Start at the top of the funnel: find your first story ideas.' };
  if (!f.chosen) return { view: 'bank', text: 'You have ideas. Choose one for your Story Bank and write its point.' };
  const inProgress = (profile.stories || []).find(story => { const p = storyProgress(story); return p.reps > 0 && !p.mastered; });
  if (inProgress) return { view: 'practice', storyId: inProgress.id, text: `Keep refining "${inProgress.title}": ${storyProgress(inProgress).left} reps to mastery.` };
  const fresh = (profile.stories || []).find(story => !storyProgress(story).mastered);
  if (fresh) return { view: 'practice', storyId: fresh.id, text: `Tell "${fresh.title}" for the first time.` };
  return { view: 'find', text: 'Every story in your bank is mastered. Find a new one to grow your bank.' };
}

export function pickPrompt(list, avoid, rng = Math.random) {
  const options = list.filter(item => item !== avoid);
  return options[Math.floor(rng() * options.length)] || list[0];
}

// ---- story of the day: one question for everyone each day, so collecting stories becomes a small daily habit
export const ALL_PROMPTS = QUESTION_GROUPS.flatMap(group => group.prompts.map(prompt => ({ prompt, group: group.id, icon: group.icon, name: group.name })));
export const dayNumber = (date = new Date()) => Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
export function storyOfTheDay(date = new Date()) {
  const day = dayNumber(date);
  return { ...ALL_PROMPTS[(day * 7 + 3) % ALL_PROMPTS.length], day };
}
// Whether today's question has been answered: an idea or a story saved from it today.
export function answeredToday(profile, date = new Date()) {
  const { prompt, day } = storyOfTheDay(date);
  return [...(profile.ideas || []), ...(profile.stories || [])].some(item => item.source === prompt && dayNumber(new Date(item.createdAt)) === day);
}

// ---- the bank's shelves
export function daysSince(at, now = Date.now()) { return at ? Math.max(0, dayNumber(new Date(now)) - dayNumber(new Date(at))) : null; }
export function lastToldText(story, now = Date.now()) {
  const days = daysSince(story?.reps?.at(-1)?.at, now);
  return days === null ? 'Not told yet' : days === 0 ? 'Told today' : days === 1 ? 'Told yesterday' : `Told ${days} days ago`;
}
// Mastered stories go to the Hall of Fame; the rest sit on the desk, the ones in practice first, then the newest.
export function bankShelves(profile) {
  const stories = profile.stories || [];
  const mastered = stories.filter(story => storyProgress(story).mastered);
  const desk = stories.filter(story => !storyProgress(story).mastered).sort((a, b) => {
    const ra = a.reps.at(-1)?.at || 0, rb = b.reps.at(-1)?.at || 0;
    if (Boolean(ra) !== Boolean(rb)) return ra ? -1 : 1;
    return (rb || b.createdAt) - (ra || a.createdAt);
  });
  return { mastered, desk };
}
