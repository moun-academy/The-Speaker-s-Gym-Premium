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

// ---- data
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const text = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const longText = (value, max) => String(value ?? '').replace(/\r/g, '').trim().slice(0, max);

export const newProfile = () => ({ ideas: [], stories: [], xp: 0 });

function cleanRep(rep) {
  if (!rep || typeof rep !== 'object') return null;
  const n = (value, lo, hi) => { const v = Number(value); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null; };
  return {
    at: n(rep.at, 0, 8.64e15) ?? Date.now(),
    seconds: n(rep.seconds, 0, 3600) ?? 0,
    score: n(rep.score, 0, 100),
    words: n(rep.words, 0, 100000),
    summary: text(rep.summary, 300),
    incident: rep.incident && typeof rep.incident === 'object'
      ? Object.fromEntries(INCIDENT_PARTS.map(part => [part.id, Boolean(rep.incident[part.id])])) : null
  };
}
function cleanStory(story) {
  if (!story || typeof story !== 'object' || !text(story.title, 120)) return null;
  return {
    id: text(story.id, 40) || uid(),
    title: text(story.title, 120),
    what: longText(story.what, 600), when: longText(story.when, 300), where: longText(story.where, 300), how: longText(story.how, 800),
    point: longText(story.point, 300),
    source: text(story.source, 300),
    createdAt: Number(story.createdAt) || Date.now(),
    reps: (Array.isArray(story.reps) ? story.reps : []).map(cleanRep).filter(Boolean).slice(-50)
  };
}
function cleanIdea(idea) {
  if (!idea || typeof idea !== 'object' || !text(idea.title, 120)) return null;
  return { id: text(idea.id, 40) || uid(), title: text(idea.title, 120), notes: longText(idea.notes, 800), source: text(idea.source, 300), createdAt: Number(idea.createdAt) || Date.now() };
}
export function normalizeProfile(raw) {
  if (!raw || typeof raw !== 'object') return newProfile();
  return {
    ideas: (Array.isArray(raw.ideas) ? raw.ideas : []).map(cleanIdea).filter(Boolean).slice(0, 300),
    stories: (Array.isArray(raw.stories) ? raw.stories : []).map(cleanStory).filter(Boolean).slice(0, 200),
    xp: Math.max(0, Number(raw.xp) || 0)
  };
}

// ---- the funnel
export function addIdea(profile, { title, notes = '', source = '' }) {
  const idea = cleanIdea({ title, notes, source, id: uid(), createdAt: Date.now() });
  if (!idea) return { profile, idea: null };
  return { profile: { ...profile, ideas: [idea, ...profile.ideas] }, idea };
}
export const removeIdea = (profile, id) => ({ ...profile, ideas: profile.ideas.filter(idea => idea.id !== id) });

// Choosing an idea moves it down the funnel into the Story Bank, where it gets its incident notes and its point.
export function chooseIdea(profile, id, fields = {}) {
  const idea = profile.ideas.find(item => item.id === id);
  if (!idea) return { profile, story: null };
  const story = cleanStory({ title: idea.title, what: idea.notes, source: idea.source, ...fields, id: uid(), createdAt: Date.now(), reps: [] });
  return { profile: { ...profile, ideas: profile.ideas.filter(item => item.id !== id), stories: [story, ...profile.stories] }, story };
}
export function saveStory(profile, fields) {
  const existing = fields.id ? profile.stories.find(story => story.id === fields.id) : null;
  const story = cleanStory({ ...(existing || {}), ...fields, id: existing?.id || uid(), createdAt: existing?.createdAt || Date.now(), reps: existing?.reps || [] });
  if (!story) return { profile, story: null };
  const stories = existing ? profile.stories.map(item => item.id === story.id ? story : item) : [story, ...profile.stories];
  return { profile: { ...profile, stories }, story };
}
export const removeStory = (profile, id) => ({ ...profile, stories: profile.stories.filter(story => story.id !== id) });

// What a story still needs before it is ready to practice: every incident part and a point.
export function missingParts(story) {
  return [...INCIDENT_PARTS.filter(part => !String(story?.[part.id] || '').trim()).map(part => part.label), ...(String(story?.point || '').trim() ? [] : ['Point'])];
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
    best, last, gain: first !== null && last !== null && scored.length > 1 ? last - first : null,
    lastSeconds: reps.at(-1)?.seconds ?? null, firstSeconds: reps[0]?.seconds ?? null
  };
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
    return { ...story, reps };
  });
  const xp = profile.xp + 10 + Math.round((clean.score ?? 0) / 10) + (justMastered ? 50 : 0);
  return { profile: { ...profile, stories, xp }, counted: true, mastered: justMastered };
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
  const next = RANKS[index + 1] || null;
  return { current: RANKS[index], next, toNext: next ? next.at - mastered : 0 };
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
