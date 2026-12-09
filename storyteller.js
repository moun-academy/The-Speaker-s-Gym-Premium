// Master Storyteller: the screens. Rules live in storyteller-core.js; the AI coach in api/story-coach.js.
import {
  TARGET_REPS, MIN_REP_SECONDS, INCIDENT_PARTS, QUESTION_GROUPS, PHOTO_PROMPTS, DRILLS, DRILL_XP, STORY_EMOJIS, STORY_THEMES,
  normalizeProfile, mergeProfiles, addIdea, removeIdea, chooseIdea, saveStory, removeStory, missingParts, storyProgress,
  recordRep, recordDrill, nextFocus, parseTightened, storyLook, funnel, rankFor, nextStep, pickPrompt,
  ideaFields, storyOfTheDay, answeredToday, bankShelves, lastToldText
} from './storyteller-core.js';

const STORE = 'sg-storyteller-v1';
const MAX_SECONDS = 180;
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function load() { try { return normalizeProfile(JSON.parse(localStorage.getItem(STORE))); } catch { return normalizeProfile(null); } }
function persist() { try { localStorage.setItem(STORE, JSON.stringify(profile)); } catch { /* private mode: works for this visit */ } }
function save() { profile = { ...profile, updatedAt: Date.now() }; persist(); scheduleSync(); }

let profile = load();
let view = 'home';            // home | find | bank | story | edit | practice | report | drill
let state = { group: QUESTION_GROUPS[0].id, findTab: 'questions', prompt: '', photo: '', capture: null, storyId: null, edit: null, report: null, error: '', busy: false, drillId: null, drillUrl: null };
let rec = null;               // the recording in progress
let meter = null;             // the live microphone level
let clipUrls = [];            // object URLs for the "hear how far you've come" players

const storyById = id => profile.stories.find(story => story.id === id);
const go = (next, patch = {}) => { state = { ...state, ...patch }; view = next; paint(); const page = $('#storyPage'); if (page && page.getBoundingClientRect().top < 0) page.scrollIntoView({ block: 'start' }); };

// ---------------------------------------------------------------- account sync (Firestore: users/{uid}/storyteller/profile)
let syncTimer = null, pulling = false, signedIn = false;
const fb = () => { try { return window.firebase?.apps?.length ? window.firebase : null; } catch { return null; } };
const currentUid = () => { try { return fb()?.auth?.().currentUser?.uid || null; } catch { return null; } };
const remoteDoc = uid => fb().firestore().collection('users').doc(uid).collection('storyteller').doc('profile');
function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(pushRemote, 1200); }
async function pushRemote() {
  const uid = currentUid(); if (!uid) return;
  try { await remoteDoc(uid).set({ data: JSON.stringify(profile), updatedAt: profile.updatedAt || Date.now() }); }
  catch (error) { console.warn('[storyteller] could not save to the account:', error?.code || error?.message || error); }
}
async function pullRemote() {
  const uid = currentUid(); if (!uid || pulling) return;
  pulling = true;
  try {
    const snap = await remoteDoc(uid).get();
    let remote = null;
    try { remote = snap.exists ? JSON.parse(snap.data()?.data || 'null') : null; } catch { remote = null; }
    const before = JSON.stringify(profile);
    profile = mergeProfiles(profile, remote);
    persist();
    if (JSON.stringify(profile) !== before && !rec?.running && !state.busy && view !== 'edit' && !state.capture) paint();
    if (!remote || JSON.stringify(normalizeProfile(remote)) !== JSON.stringify(profile)) await pushRemote();
  } catch (error) { console.warn('[storyteller] could not load from the account:', error?.code || error?.message || error); }
  finally { pulling = false; }
}
function watchAuth(tries = 0) {
  const f = fb();
  if (!f?.auth) { if (tries < 60) setTimeout(() => watchAuth(tries + 1), 500); return; }
  try {
    f.auth().onAuthStateChanged(user => {
      const was = signedIn; signedIn = Boolean(user);
      if (user) pullRemote();
      if (was !== signedIn && view === 'home') paint();
    });
  } catch { /* auth not ready: stories stay on this device */ }
}

// ---------------------------------------------------------------- recordings kept on this device (first rep and latest rep)
function audioDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('no IndexedDB')); return; }
    const request = indexedDB.open('sg-storyteller-audio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('clips');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function clipStore(mode, work) {
  const db = await audioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('clips', mode), result = work(tx.objectStore('clips'));
    tx.oncomplete = () => resolve(result?.result ?? null); tx.onerror = () => reject(tx.error);
  });
}
const getClip = key => clipStore('readonly', store => store.get(key)).catch(() => null);
async function keepClip(storyId, clip) {
  try {
    if (!(await getClip(`${storyId}:first`))) await clipStore('readwrite', store => store.put(clip, `${storyId}:first`));
    await clipStore('readwrite', store => store.put(clip, `${storyId}:latest`));
  } catch { /* storage full or blocked: the rep still counts */ }
}
const dropClips = storyId => clipStore('readwrite', store => { store.delete(`${storyId}:first`); store.delete(`${storyId}:latest`); }).catch(() => null);
function freeClipUrls() { clipUrls.forEach(url => URL.revokeObjectURL(url)); clipUrls = []; }
async function fillCompare(story) {
  const box = $('#stCompare'); if (!box) return;
  const [first, latest] = await Promise.all([getClip(`${story.id}:first`), getClip(`${story.id}:latest`)]);
  if (!first?.blob || !latest?.blob || latest.rep <= first.rep || !document.contains(box)) return;
  const player = (clip, label) => { const url = URL.createObjectURL(clip.blob); clipUrls.push(url);
    return `<div class="st-clip"><span><b>${label}</b><small>${clip.score != null ? `Score ${clip.score}` : 'No score'} · ${clock(clip.seconds || 0)}</small></span><audio controls preload="none" src="${url}"></audio></div>`; };
  box.innerHTML = `<h3 class="st-h flat">🎧 Hear how far you've come</h3>${player(first, `Rep ${first.rep}`)}${player(latest, `Rep ${latest.rep}`)}<p class="st-fine left">Saved on this device only.</p>`;
  box.hidden = false;
}

// ---------------------------------------------------------------- pieces
const cover = (story, size = '') => { const { emoji, theme } = storyLook(story); return `<span class="st-cover ${size}" style="--a:${theme.a};--b:${theme.b}" aria-hidden="true">${emoji}</span>`; };
const pips = (story, extra = 0) => { const n = story.reps.length;
  return `<span class="st-pips" aria-label="${Math.min(n, TARGET_REPS)} of ${TARGET_REPS} reps">${Array.from({ length: TARGET_REPS }, (_, i) => `<i class="${i < n ? 'on' : i === n && extra ? 'next' : ''}"></i>`).join('')}</span>`; };
const delta = (now, before) => { if (now == null || before == null) return ''; const d = now - before; return `<span class="st-delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d)}</span>`; };
const scoreRing = (value, size = '') => `<div class="st-score-ring ${size}" style="--p:${(value || 0) / 100}"><b>${value ?? '—'}</b></div>`;

function trendSvg(story) {
  const pts = story.reps.map((rep, i) => ({ n: i + 1, s: rep.score })).filter(p => Number.isFinite(p.s));
  if (pts.length < 2) return '';
  const W = 320, H = 110, padX = 14, padY = 14, span = Math.max(TARGET_REPS, story.reps.length) - 1;
  const lo = Math.max(0, Math.floor((Math.min(...pts.map(p => p.s)) - 12) / 10) * 10);
  const x = n => padX + (n - 1) / span * (W - 2 * padX), y = s => H - padY - (s - lo) / (100 - lo) * (H - 2 * padY);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.n).toFixed(1)} ${y(p.s).toFixed(1)}`).join(' ');
  const area = `${line} L${x(pts.at(-1).n).toFixed(1)} ${H - padY} L${x(pts[0].n).toFixed(1)} ${H - padY} Z`;
  const last = pts.at(-1);
  return `<svg class="st-trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your scores rep by rep: ${pts.map(p => p.s).join(', ')}">
    <defs><linearGradient id="stTrendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#facc15" stop-opacity=".32"/><stop offset="1" stop-color="#facc15" stop-opacity="0"/></linearGradient>
      <linearGradient id="stTrendLine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#facc15"/></linearGradient></defs>
    <line x1="${padX}" x2="${W - padX}" y1="${y(80).toFixed(1)}" y2="${y(80).toFixed(1)}" class="st-trend-guide"/><text x="${padX}" y="${(y(80) - 5).toFixed(1)}" class="st-trend-label">80 · strong</text>
    <path d="${area}" fill="url(#stTrendFill)"/><path d="${line}" fill="none" stroke="url(#stTrendLine)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    ${pts.map(p => `<circle cx="${x(p.n).toFixed(1)}" cy="${y(p.s).toFixed(1)}" r="${p === last ? 5 : 3.2}" class="${p === last ? 'st-trend-last' : 'st-trend-dot'}"/>`).join('')}
    <text x="${x(last.n).toFixed(1)}" y="${(y(last.s) - 10).toFixed(1)}" text-anchor="middle" class="st-trend-value">${last.s}</text>
  </svg><div class="st-trend-axis"><span>Rep 1</span><span>Rep ${TARGET_REPS}</span></div>`;
}

function certificate(story) {
  const p = storyProgress(story), { emoji, theme } = storyLook(story);
  const when = new Date(story.reps[TARGET_REPS - 1]?.at || Date.now()).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  return `<div class="st-cert" style="--a:${theme.a};--b:${theme.b}">
    <span class="st-cert-emoji" aria-hidden="true">${emoji}</span><small>Story mastered</small><h3>${esc(story.title)}</h3>
    <p>Told ${plural(p.reps, 'time')}${p.first != null && p.best != null ? ` · from ${p.first} to a best of ${p.best}` : ''}</p>
    <em>The Speaker's Gym · Master Storyteller · ${esc(when)}</em></div>`;
}

function confetti() {
  if (reducedMotion()) return;
  const layer = document.createElement('div');
  layer.className = 'st-confetti'; layer.setAttribute('aria-hidden', 'true');
  const colors = ['#fde047', '#f59e0b', '#a78bfa', '#22d3ee', '#f472b6', '#34d399'];
  for (let i = 0; i < 80; i++) {
    const bit = document.createElement('i');
    bit.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${(Math.random() * 0.7).toFixed(2)}s;animation-duration:${(2.4 + Math.random() * 1.8).toFixed(2)}s;--dx:${Math.round((Math.random() - 0.5) * 180)}px;--r:${Math.round(Math.random() * 900)}deg;width:${6 + Math.round(Math.random() * 6)}px`;
    layer.append(bit);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 5000);
}

function toast(message) {
  const root = $('#storyRoot'); if (!root) return;
  root.querySelector('.st-toast')?.remove();
  const el = document.createElement('div');
  el.className = 'st-toast'; el.setAttribute('role', 'status'); el.textContent = message;
  root.append(el);
  setTimeout(() => el.classList.add('out'), 2600); setTimeout(() => el.remove(), 3100);
}

// ---------------------------------------------------------------- views
const FUNNEL_SEEN = 'sg-storyteller-funnel-seen';
function funnelHtml() {
  const f = funnel(profile);
  let seen = {}; try { seen = JSON.parse(sessionStorage.getItem(FUNNEL_SEEN)) || {}; } catch { /* first look */ }
  try { sessionStorage.setItem(FUNNEL_SEEN, JSON.stringify({ ideas: f.ideas, chosen: f.chosen, reps: f.reps, mastered: f.mastered })); } catch { /* ignore */ }
  const layer = (key, n, icon, label, value, sub, target) => `<button type="button" class="st-layer l${n} ${seen[key] != null && f[key] > seen[key] ? 'bump' : ''}" data-act="go" data-view="${target}">
    <span class="st-layer-icon" aria-hidden="true">${icon}</span><span class="st-layer-text"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="st-layer-value">${value}</span></button>`;
  return `<div class="st-funnel" role="group" aria-label="Your story funnel">
    ${layer('ideas', 1, '🔎', 'Find stories', f.ideas, 'Ideas from questions and photos', 'find')}
    ${layer('chosen', 2, '📚', 'Story Bank', f.chosen, 'Chosen, with a point', 'bank')}
    ${layer('reps', 3, '🎙️', 'Practice', f.reps, `of ${f.repTarget || TARGET_REPS} reps`, 'bank')}
    ${layer('mastered', 4, '👑', 'Mastered', f.mastered, '', 'bank')}
  </div>`;
}

function dailyHtml() {
  const today = storyOfTheDay(), done = answeredToday(profile);
  return `<div class="st-card st-daily ${done ? 'done' : ''}">
    <div class="st-daily-top"><span class="st-tag gold">✨ Story of the day</span><span class="st-daily-group">${today.icon} ${esc(today.name)}</span></div>
    <p>${esc(today.prompt)}</p>
    ${done ? '<span class="st-daily-done">✓ Saved today. A new question tomorrow.</span>'
      : `<div class="st-pair"><button type="button" class="st-ghost" data-act="capture" data-source="${esc(today.prompt)}" data-from="home">✍️ Type it</button><button type="button" class="st-primary" data-act="quick" data-source="${esc(today.prompt)}" data-from="home">🎙️ Tell it</button></div>`}
  </div>`;
}

// What a finished story looks like, shown before the student has any, so they can see where the funnel leads.
const EXAMPLE = {
  emoji: '🔥', theme: 'gold', title: 'The night I almost quit',
  parts: [['What', 'My first big talk fell apart. I lost my notes halfway.'], ['When', 'The night before my final presentation.'], ['Where', 'An empty lecture hall, alone with the slides.'], ['How', 'I put the notes away and told them why I cared. They leaned in.']],
  point: 'You don’t need the perfect script. You need to mean it.'
};
function exampleHtml() {
  return `<div class="st-card st-example">
    <span class="st-tag gold">What you'll build</span>
    <div class="st-book example" style="--a:#fde047;--b:#f59e0b">
      <span class="st-book-top">${cover(EXAMPLE)}<span class="st-book-title"><b>${EXAMPLE.title}</b><small>Told 10 times · 👑 Mastered</small></span></span>
      <span class="st-example-parts">${EXAMPLE.parts.map(([label, line]) => `<span><i>${label}</i>${line}</span>`).join('')}</span>
      <q class="st-book-point">${EXAMPLE.point}</q>
    </div>
    <div class="st-example-growth" aria-label="Score from 52 on rep 1 to 86 on rep 10">
      <span><small>Rep 1</small><b>52</b></span><i><u></u></i><span class="end"><small>Rep 10</small><b>86</b></span>
    </div>
    <p class="st-fine left">One real moment, five short notes and ten tellings. Then it works in any interview, meeting or toast.</p>
  </div>`;
}

function welcomeHtml() {
  return `<div class="st-in">
    <header class="st-hero"><div class="st-badge" aria-hidden="true">📖</div><h2>Master Storyteller</h2>
      <p>The best speakers carry a bank of their own stories. Build yours, one memory at a time, and tell each one until it lands every time.</p></header>
    ${exampleHtml()}
    <button type="button" class="st-primary wide st-next" data-act="go" data-view="find"><span>🔎 Find my first story</span><b aria-hidden="true">→</b></button>
    ${dailyHtml()}
    <div class="st-card st-steps"><h3 class="st-h flat">How it works</h3>
      <ol>${[['🔎', 'Find', 'Answer a question or scroll your photos. Talk it out and the AI writes the notes.'], ['📚', 'Choose', 'Put your best ideas in your Story Bank, each with one point.'], ['🎙️', 'Practice', 'Tell it out loud. Every telling gets a coach report and a focus.'], ['👑', 'Master', `After ${TARGET_REPS} tellings it joins your Hall of Fame.`]]
        .map(([icon, name, line]) => `<li><span aria-hidden="true">${icon}</span><div><b>${name}</b><small>${line}</small></div></li>`).join('')}</ol></div>
  </div>`;
}

function homeHtml() {
  const f = funnel(profile), rank = rankFor(f.mastered), next = nextStep(profile);
  if (!f.ideas && !f.chosen) return welcomeHtml();
  const synced = signedIn || currentUid();
  return `<div class="st-in">
    <header class="st-hero"><div class="st-badge" aria-hidden="true">📖</div><h2>Master Storyteller</h2>
      <p>Grow a bank of your own stories and refine each one until you can tell it masterfully: to build rapport and drive your point home.</p></header>
    <div class="st-card st-rank"><span class="st-rank-icon" aria-hidden="true">${rank.current.icon}</span><div><b>${esc(rank.current.name)}</b>
      <span class="st-rank-bar"><i style="width:${Math.round(rank.pct * 100)}%"></i></span>
      <small>${rank.next ? `Master ${plural(rank.toNext, 'more story', 'more stories')} to become ${esc(rank.next.name)}.` : 'The top rank. Keep growing your bank.'}</small></div><span class="st-xp">${profile.xp}<small>XP</small></span></div>
    ${funnelHtml()}
    <button type="button" class="st-primary wide st-next" data-act="next" data-view="${next.view}" data-story="${next.storyId || ''}"><span>${esc(next.text)}</span><b aria-hidden="true">→</b></button>
    ${dailyHtml()}
    <div class="st-card st-how"><h3>How a story is built</h3>
      <div class="st-spine">${INCIDENT_PARTS.map(p => `<span>${p.label}</span>`).join('')}<span class="pt">Point</span></div>
      <p>The <b>incident</b> says what happened, when, where and how. Then the <b>point</b>: every story needs one. Each telling gets an AI report and a focus for the next rep. After ${TARGET_REPS} reps a story is mastered.</p></div>
    <p class="st-fine">${synced ? '☁️ Your stories are saved to your account.' : '📱 Saved on this device. Sign in to keep your stories on every device.'}</p>
  </div>`;
}

function captureHtml() {
  const c = state.capture; if (!c) return '';
  const d = c.draft;
  const parts = d ? [...INCIDENT_PARTS.map(part => [part.label, d[part.id]]), ['Point', d.point]].filter(([, value]) => value) : [];
  return `<form class="st-card st-capture ${d ? 'drafted' : ''}" data-form="capture">
    ${d ? '<span class="st-tag gold">✨ Your story notes are ready</span>' : ''}
    ${c.source ? `<p class="st-source">${esc(c.source)}</p>` : ''}
    <label>${d ? 'Title' : 'Give the story a short title'}<input name="title" maxlength="120" required placeholder="For example: The night I almost quit" value="${esc(c.title || '')}"></label>
    ${parts.length ? `<div class="st-draft">${parts.map(([label, value]) => `<p><b>${label}</b>${esc(value)}</p>`).join('')}<small>You can change any of this later.</small></div>`
      : `<label>Quick notes (optional)<textarea name="notes" rows="3" maxlength="800" placeholder="Who, what happened, why it stuck with you">${esc(c.notes || '')}</textarea></label>`}
    ${d ? `<button type="submit" class="st-primary wide" name="to" value="bank">📚 Put it in my Story Bank</button>
      <div class="st-pair"><button type="button" class="st-ghost" data-act="cancel-capture">Discard</button><button type="submit" class="st-ghost" name="to" value="idea">💡 Keep as an idea</button></div>`
      : `<div class="st-pair"><button type="button" class="st-ghost" data-act="cancel-capture">Cancel</button><button type="submit" class="st-primary">Save idea</button></div>`}
  </form>`;
}

function findHtml() {
  const tab = state.findTab, group = QUESTION_GROUPS.find(g => g.id === state.group) || QUESTION_GROUPS[0];
  const prompt = state.prompt || group.prompts[0], photo = state.photo || PHOTO_PROMPTS[0];
  const tabs = [['questions', '💬 Questions'], ['photos', '📷 Photo walk'], ['own', '✍️ My own']].map(([id, label]) =>
    `<button type="button" class="st-tab ${tab === id ? 'on' : ''}" data-act="find-tab" data-tab="${id}" aria-pressed="${tab === id}">${label}</button>`).join('');
  let body = '';
  if (tab === 'questions') {
    body = `<div class="st-chips">${QUESTION_GROUPS.map(g => `<button type="button" class="st-chip ${g.id === group.id ? 'on' : ''}" data-act="group" data-group="${g.id}">${g.icon} ${esc(g.name)}</button>`).join('')}</div>
      <div class="st-card st-prompt"><span class="st-quote" aria-hidden="true">“</span><p>${esc(prompt)}</p>
        <button type="button" class="st-primary wide st-talk" data-act="quick" data-source="${esc(prompt)}">🎙️ Tell it out loud <small>The AI writes the notes</small></button>
        <div class="st-pair tight"><button type="button" class="st-ghost" data-act="shuffle">↻ Another question</button><button type="button" class="st-ghost" data-act="capture" data-source="${esc(prompt)}">✍️ Type it</button></div></div>`;
  } else if (tab === 'photos') {
    body = `<div class="st-card st-prompt photo"><span class="st-tag">📷 Open your photos</span><p>${esc(photo)}</p>
        <button type="button" class="st-primary wide st-talk" data-act="quick" data-source="${esc(photo)}">🎙️ Tell me about it <small>The AI writes the notes</small></button>
        <div class="st-pair tight"><button type="button" class="st-ghost" data-act="shuffle-photo">↻ Another prompt</button><button type="button" class="st-ghost" data-act="capture" data-source="${esc(photo)}">✍️ Type it</button></div></div>
      <p class="st-fine">Your camera roll is full of stories. Scroll slowly; when a photo brings back a moment, save it here.</p>`;
  } else {
    body = `<div class="st-card st-prompt"><p>Already know a story you want to tell? Save it straight away.</p>
      <button type="button" class="st-primary wide st-talk" data-act="quick" data-source="">🎙️ Tell it out loud <small>The AI writes the notes</small></button>
      <button type="button" class="st-ghost wide" data-act="capture" data-source="">✍️ Type it instead</button></div>`;
  }
  const ideas = profile.ideas.map(idea => `<li class="st-idea"><div><b>${esc(idea.title)}</b>${idea.draft ? '<small class="ready">✨ Notes ready</small>' : idea.notes ? `<small>${esc(idea.notes)}</small>` : ''}</div>
    <div class="st-idea-actions"><button type="button" class="st-primary small" data-act="choose" data-id="${idea.id}">Choose →</button><button type="button" class="st-icon" data-act="drop-idea" data-id="${idea.id}" aria-label="Remove ${esc(idea.title)}">✕</button></div></li>`).join('');
  return `<div class="st-in">
    <header class="st-hero small"><span class="st-step-badge">Step 1</span><h2>Find stories</h2><p>The top of the funnel: collect as many story ideas as you can, then choose the best for your Story Bank.</p></header>
    <div class="st-tabs" role="group" aria-label="Ways to find stories">${tabs}</div>
    ${state.capture ? captureHtml() : body}
    <h3 class="st-h">Your ideas <small>${profile.ideas.length}</small></h3>
    ${ideas ? `<ul class="st-list">${ideas}</ul>` : '<p class="st-empty">No ideas yet. Answer a question or take a photo walk.</p>'}
  </div>`;
}

function bookHtml(story) {
  const p = storyProgress(story), missing = missingParts(story), { theme } = storyLook(story);
  return `<li><button type="button" class="st-book" data-act="open" data-id="${story.id}" style="--a:${theme.a};--b:${theme.b}">
    <span class="st-book-top">${cover(story)}<span class="st-book-title"><b>${esc(story.title)}</b><small>${lastToldText(story)}${p.best !== null ? ` · Best ${p.best}` : ''}</small></span>
      <span class="st-mini-ring" style="--p:${p.pct}" aria-label="${Math.min(p.reps, TARGET_REPS)} of ${TARGET_REPS} reps"><b>${Math.min(p.reps, TARGET_REPS)}</b></span></span>
    ${missing.length ? `<span class="st-book-needs">Needs ${missing.join(', ')}</span>` : story.point ? `<q class="st-book-point">${esc(story.point)}</q>` : ''}
    ${pips(story)}</button></li>`;
}
function fameHtml(story) {
  const p = storyProgress(story), { emoji } = storyLook(story);
  return `<li><button type="button" class="st-fame" data-act="open" data-id="${story.id}"><span class="st-fame-emoji" aria-hidden="true">${emoji}</span>
    <b>${esc(story.title)}</b><small>👑 ${p.best !== null ? `Best ${p.best}` : 'Mastered'}</small></button></li>`;
}
function bankHtml() {
  const { mastered, desk } = bankShelves(profile);
  const rows = desk.map(bookHtml).join('');
  const fame = mastered.length ? `<h3 class="st-h">🏆 Hall of Fame <small>${mastered.length}</small></h3><ul class="st-fame-shelf">${mastered.map(fameHtml).join('')}</ul>` : '';
  return `<div class="st-in">
    <header class="st-hero small"><span class="st-step-badge">Step 2</span><h2>Story Bank</h2><p>Your chosen stories. Tell each one ${TARGET_REPS} times to master it.</p></header>
    <div class="st-pair"><button type="button" class="st-ghost" data-act="go" data-view="find">🔎 Find more ideas</button><button type="button" class="st-primary" data-act="new-story">+ Write a story</button></div>
    ${profile.ideas.length ? `<p class="st-fine">${plural(profile.ideas.length, 'idea')} waiting in Find stories.</p>` : ''}
    ${fame}
    ${rows ? `${fame ? `<h3 class="st-h">📚 On your desk <small>${desk.length}</small></h3>` : ''}<ul class="st-list st-bank">${rows}</ul>`
      : mastered.length ? '<p class="st-empty">Every story is mastered. Find a new one to keep growing.</p>' : '<p class="st-empty">Your bank is empty. Choose an idea from Find stories, or write a story.</p>'}
  </div>`;
}

function notesHtml(story) {
  return `<div class="st-card st-notes">${INCIDENT_PARTS.map(part => `<div><span>${part.label}</span><p>${story[part.id] ? esc(story[part.id]) : '<i>Not written yet</i>'}</p></div>`).join('')}
    <div class="st-note-point"><span>Point</span><p>${story.point ? esc(story.point) : '<i>Not written yet</i>'}</p></div></div>`;
}

function storyHtml() {
  const story = storyById(state.storyId); if (!story) return bankHtml();
  const p = storyProgress(story), missing = missingParts(story), focus = nextFocus(story), trend = trendSvg(story);
  const reps = story.reps.slice().reverse().map((rep, i) => `<li><span>Rep ${story.reps.length - i}</span><span>${clock(rep.seconds)}</span>${rep.focusMet === true ? '<span class="st-ok" title="Focus done">🎯</span>' : '<span></span>'}<b>${rep.score ?? '—'}</b></li>`).join('');
  return `<div class="st-in">
    <header class="st-story-head">${cover(story, 'big')}<div><h2>${esc(story.title)}</h2>${story.source ? `<p>${esc(story.source)}</p>` : ''}</div></header>
    ${p.mastered ? certificate(story) : ''}
    <div class="st-card st-progress"><div class="st-ring" style="--p:${p.pct}"><b>${Math.min(p.reps, TARGET_REPS)}</b><small>of ${TARGET_REPS}</small></div>
      <div><b>${p.mastered ? '👑 Mastered' : `${plural(p.left, 'rep')} to mastery`}</b>
      <small>${p.best !== null ? `Best ${p.best}${p.gain !== null ? ` · ${p.gain >= 0 ? '+' : ''}${p.gain} since rep 1` : ''}` : 'Not told yet'}${p.drills ? ` · ${plural(p.drills, 'drill')}` : ''}</small>${pips(story, 1)}</div></div>
    ${trend ? `<div class="st-card st-trend-card"><h3 class="st-h flat">Your scores <small>${p.gain !== null ? `${p.gain >= 0 ? '+' : ''}${p.gain}` : ''}</small></h3>${trend}</div>` : ''}
    <div class="st-card st-compare" id="stCompare" hidden></div>
    ${missing.length ? `<p class="st-warn">Fill in ${missing.join(', ')} before you practice: the coach checks every part.</p>` : ''}
    <div class="st-card st-focus"><span>🎯 Next rep's focus</span><p>${esc(focus.text)}</p></div>
    <button type="button" class="st-primary wide" data-act="practice" data-id="${story.id}">🎙️ ${p.mastered ? 'Tell it again' : `Tell it: rep ${p.reps + 1} of ${TARGET_REPS}`}</button>
    <h3 class="st-h">Quick drills <small>Between full tellings</small></h3>
    <div class="st-drills">${DRILLS.map(drill => `<button type="button" class="st-drill" data-act="drill" data-drill="${drill.id}">
      <span aria-hidden="true">${drill.icon}</span><b>${drill.name}</b><small>${drill.seconds} s${story.drills[drill.id] ? ` · done ${story.drills[drill.id]}×` : ''}</small></button>`).join('')}</div>
    <h3 class="st-h">Your notes <button type="button" class="st-mini" data-act="edit" data-id="${story.id}">✎ Edit</button></h3>
    ${notesHtml(story)}
    ${reps ? `<h3 class="st-h">Your reps</h3><ul class="st-reps">${reps}</ul>` : ''}
    <button type="button" class="st-link" data-act="delete-story" data-id="${story.id}">Delete this story</button>
  </div>`;
}

function editHtml() {
  const s = state.edit || {}, look = storyLook(s.id ? s : { title: s.title || 'new' });
  return `<form class="st-in" data-form="story">
    <header class="st-hero small"><h2>${s.id ? 'Edit story' : 'Write a story'}</h2><p>Short notes only: this is to remember the story, not a script.</p></header>
    <label class="st-field">Title<input name="title" maxlength="120" required value="${esc(s.title || '')}" placeholder="The night I almost quit"></label>
    <fieldset class="st-field st-look"><span>Cover</span>
      <div class="st-emojis">${STORY_EMOJIS.map(e => `<label><input type="radio" name="emoji" value="${e}" ${e === look.emoji ? 'checked' : ''}><span>${e}</span></label>`).join('')}</div>
      <div class="st-colors">${STORY_THEMES.map(t => `<label><input type="radio" name="theme" value="${t.id}" ${t.id === look.theme.id ? 'checked' : ''} aria-label="${t.id}"><span style="--a:${t.a};--b:${t.b}"></span></label>`).join('')}</div></fieldset>
    ${INCIDENT_PARTS.map(part => `<label class="st-field"><span>${part.label}</span><small>${esc(part.ask)}</small><textarea name="${part.id}" rows="2" maxlength="${part.id === 'how' ? 800 : 600}">${esc(s[part.id] || '')}</textarea></label>`).join('')}
    <label class="st-field st-field-point"><span>The point</span><small>One sentence the listener should remember. Every story must have a point.</small><textarea name="point" rows="2" maxlength="300">${esc(s.point || '')}</textarea></label>
    <div class="st-pair"><button type="button" class="st-ghost" data-act="cancel-edit">Cancel</button><button type="submit" class="st-primary">Save story</button></div>
  </form>`;
}

function recorderHtml({ target, max, label }) {
  const live = rec?.running, seconds = rec?.seconds || 0;
  return `<div class="st-card st-recorder ${live ? 'live' : ''}">
    <div class="st-timer" id="stTimer">${clock(seconds)}</div>
    <div class="st-target"><span>0:00</span><i><b id="stTimerBar" style="width:${Math.min(100, seconds / target * 100)}%"></b>${max ? '' : '<u style="left:50%"></u>'}</i><span>${clock(target)}</span></div>
    <div class="st-meter ${live ? 'on' : ''}" id="stMeter" aria-hidden="true">${'<i></i>'.repeat(32)}</div>
    <p class="st-meter-hint" id="stMeterHint" hidden>We can't hear you. Check your microphone.</p>
    ${state.busy ? `<div class="st-busy"><span></span><span></span><span></span><p>${view === 'quick' ? 'Writing your story notes…' : 'Your coach is listening to your story…'}</p></div>`
      : live ? '<button type="button" class="st-stop" data-act="stop">⏹ Finish</button>'
        : `<button type="button" class="st-rec" data-act="record"><span></span> ${label}</button>`}
    ${state.error ? `<p class="st-warn">${esc(state.error)}</p>` : ''}
    <p class="st-fine">${window.MeetingAudio?.enabled?.() ? 'Listening to your Google Meet call (switch it off in Settings to use your microphone).' : 'Uses your microphone. Watch the bars move to check it hears you.'}</p>
  </div>`;
}

function quickHtml() {
  return `<div class="st-in">
    <header class="st-hero small"><div class="st-badge small" aria-hidden="true">🎙️</div><h2>Tell it quickly</h2>
      <p>Just talk, like you would to a friend: what happened, when and where, how it ended. The AI turns it into story notes.</p></header>
    ${state.source ? `<div class="st-card st-prompt"><span class="st-quote" aria-hidden="true">“</span><p>${esc(state.source)}</p></div>` : ''}
    ${recorderHtml({ target: 60, label: 'Start talking' })}
    <p class="st-fine">Up to 2 minutes. Rough is fine: this is to remember the story, not to perform it.</p>
  </div>`;
}

function practiceHtml() {
  const story = storyById(state.storyId); if (!story) return bankHtml();
  const p = storyProgress(story), focus = nextFocus(story);
  return `<div class="st-in">
    <header class="st-story-head">${cover(story)}<div><h2>${esc(story.title)}</h2><p>Rep ${p.reps + 1} of ${TARGET_REPS} · one to two minutes</p></div></header>
    <div class="st-card st-focus"><span>🎯 This rep's focus</span><p>${esc(focus.text)}</p></div>
    <details class="st-card st-peek"><summary><span class="st-spine small">${INCIDENT_PARTS.map(part => `<span class="${story[part.id] ? '' : 'empty'}">${part.label}</span>`).join('')}<span class="pt ${story.point ? '' : 'empty'}">Point</span></span><em>Peek</em></summary>
      ${INCIDENT_PARTS.map(part => story[part.id] ? `<p><b>${part.label}</b> ${esc(story[part.id])}</p>` : '').join('')}${story.point ? `<p><b>Point</b> ${esc(story.point)}</p>` : ''}</details>
    ${recorderHtml({ target: 120, label: 'Start telling' })}
    <p class="st-fine">A telling under ${MIN_REP_SECONDS} seconds does not count as a rep.</p>
  </div>`;
}

function drillHtml() {
  const story = storyById(state.storyId), drill = DRILLS.find(d => d.id === state.drillId); if (!story || !drill) return storyHtml();
  const notes = drill.notes.map(id => story[id] ? `<p><b>${id === 'point' ? 'Point' : INCIDENT_PARTS.find(p => p.id === id).label}</b> ${esc(story[id])}</p>` : '').join('');
  return `<div class="st-in">
    <header class="st-hero small"><div class="st-badge small" aria-hidden="true">${drill.icon}</div><h2>${drill.name}</h2><p>${esc(story.title)}</p></header>
    <div class="st-card st-focus"><span>The drill · ${drill.seconds} seconds</span><p>${esc(drill.how)}</p>${notes ? `<div class="st-drill-notes">${notes}</div>` : ''}</div>
    ${state.drillUrl ? `<div class="st-card st-playback"><h3 class="st-h flat">Listen back</h3><audio controls src="${state.drillUrl}"></audio>
        <p class="st-fine left">Would a listener remember it? If not, go again.</p>
        <div class="st-pair"><button type="button" class="st-ghost" data-act="drill-again">↻ Again</button><button type="button" class="st-primary" data-act="drill-done">✓ Nailed it (+${DRILL_XP} XP)</button></div></div>`
      : recorderHtml({ target: drill.seconds, max: true, label: 'Start the drill' })}
  </div>`;
}

const CRAFT_LOOK = { hook: ['🪝', 'Hook'], detail: ['👁️', 'Picture'], dialogue: ['💬', 'Dialogue'], emotion: ['❤️', 'Feeling'], pause: ['⏸️', 'Pause before the point'], ending: ['🎯', 'Clean ending'] };
const STATUS = { strong: ['✓', 'Strong'], weak: ['!', 'Needs work'], missing: ['✗', 'Missing'] };
function transcriptHtml(transcript, cuts) {
  let html = esc(transcript);
  for (const cut of cuts || []) {
    const q = esc(cut.quote); if (!q) continue;
    const i = html.toLowerCase().indexOf(q.toLowerCase());
    if (i >= 0) html = `${html.slice(0, i)}<s>${html.slice(i, i + q.length)}</s>${html.slice(i + q.length)}`;
  }
  return html.replace(/\b(um+|uh+|erm|you know|basically|literally|actually)\b/gi, '<mark>$1</mark>');
}

function reportHtml() {
  const story = storyById(state.storyId), r = state.report?.report; if (!story || !r) return storyHtml();
  const p = storyProgress(story), rep = story.reps.at(-1), prev = story.reps.at(-2), d = r.delivery || {};
  const nodes = [...INCIDENT_PARTS.map(part => ({ label: part.label, ok: Boolean(r.incident?.[part.id]?.present) })), { label: 'Point', ok: Boolean(r.point?.stated), pt: true }];
  const bar = (label, value) => `<div class="st-score"><span>${label}</span><i><b style="width:${value}%"></b></i><strong>${value}</strong></div>`;
  const tightened = String(r.tightenedVersion || '').split(/\n+/).filter(Boolean).map(line => {
    const m = line.match(/^\s*(WHAT|WHEN|WHERE|HOW|POINT)\s*:\s*/i);
    return `<p>${m ? `<b>${m[1].toUpperCase()}</b> ` : ''}${esc(m ? line.slice(m[0].length) : line).replace(/\(pause\)/gi, '<span class="st-pause">pause</span>')}</p>`;
  }).join('');
  const fixes = (r.fixes || []).map((fix, i) => `<li class="st-fix">
      <span class="st-fix-n">${i + 1}</span><div>
      <small>${esc(fix.area)}${i === 0 ? ' · <em>next rep\'s focus</em>' : ''}</small>
      <p class="st-fix-problem">${esc(fix.problem)}</p>
      <p class="said"><small>You said</small>${fix.youSaid && !/^not said$/i.test(fix.youSaid) ? `“${esc(fix.youSaid)}”` : '<i>Nothing. This part was missing.</i>'}</p>
      <p class="instead"><small>Say this instead</small>“${esc(fix.sayInstead)}”</p>
      ${fix.why ? `<p class="why">${esc(fix.why)}</p>` : ''}</div></li>`).join('');
  const parts = (r.parts || []).map(item => { const [mark, label] = STATUS[item.status] || STATUS.missing;
    return `<li class="${item.status}"><span class="st-part-dot">${mark}</span><div><b>${esc(item.part)} <small>${label}</small></b>
      ${item.quote ? `<q>${esc(item.quote)}</q>` : ''}${item.note ? `<p>${esc(item.note)}</p>` : ''}</div></li>`; }).join('');
  const craftItems = Object.entries(r.craft || {}).filter(([id]) => CRAFT_LOOK[id]).sort(([, a], [, b]) => Number(a.done) - Number(b.done));
  const craft = craftItems.map(([id, item]) => `<li class="${item.done ? 'ok' : 'no'}"><span aria-hidden="true">${CRAFT_LOOK[id][0]}</span><div><b>${CRAFT_LOOK[id][1]} <i>${item.done ? '✓' : '✗'}</i></b>${item.note ? `<p>${esc(item.note)}</p>` : ''}</div></li>`).join('');
  const trend = trendSvg(story), transcript = state.report?.transcript || '';
  return `<div class="st-in">
    ${state.justMastered ? certificate(story) + '<p class="st-fine">👑 Story mastered! Screenshot this card and share it.</p>' : ''}
    <header class="st-report-head">${scoreRing(r.overall, 'big')}<div><small>Rep ${p.reps} of ${TARGET_REPS} · ${esc(story.title)}</small><h2>Story score ${delta(r.overall, prev?.score)}</h2>
      <p>${clock(d.seconds || 0)} long${d.length === 'long' ? ' · aim for under 2 min' : d.length === 'short' ? ' · a little short' : ''}</p>${pips(story)}</div></header>
    ${r.summary ? `<p class="st-summary">${esc(r.summary)}</p>` : ''}
    ${rep?.focus ? `<div class="st-check ${r.focusCheck?.met ? 'ok' : 'no'}"><span>${r.focusCheck?.met ? '✓' : '✗'}</span><div><small>This rep's focus</small><b>${esc(rep.focus)}</b>${r.focusCheck?.note ? `<p>${esc(r.focusCheck.note)}</p>` : ''}</div></div>` : ''}
    ${fixes ? `<h3 class="st-h">🔧 Tell it better next time <small>${plural((r.fixes || []).length, 'fix', 'fixes')}</small></h3><ol class="st-fixes">${fixes}</ol>` : ''}
    <button type="button" class="st-primary wide" data-act="practice" data-id="${story.id}">${p.mastered ? '🎙️ Tell it again' : `🎙️ Rep ${p.reps + 1}: try these fixes →`}</button>
    ${r.keepDoing ? `<div class="st-keep">✅ <b>Keep doing:</b> ${esc(r.keepDoing)}</div>` : ''}
    <div class="st-card"><h3 class="st-h flat">Your story, part by part</h3>
      <div class="st-map small">${nodes.map(n => `<span class="st-node ${n.ok ? 'ok' : 'no'} ${n.pt ? 'pt' : ''}"><span>${n.ok ? '✓' : '✗'}</span><small>${n.label}</small></span>`).join('')}</div>
      ${parts ? `<ul class="st-parts">${parts}</ul>` : ''}</div>
    ${craft ? `<div class="st-card"><h3 class="st-h flat">Storyteller's toolkit <small>${craftItems.filter(([, item]) => item.done).length} of ${craftItems.length}</small></h3><ul class="st-craft">${craft}</ul></div>` : ''}
    ${tightened ? `<div class="st-card st-tight"><h3 class="st-h flat">⭐ Your next telling <small>every fix applied</small></h3>${tightened}
      <button type="button" class="st-ghost wide" data-act="use-tight">📝 Use this as my notes</button></div>` : ''}
    ${trend ? `<div class="st-card st-trend-card"><h3 class="st-h flat">Your progress</h3>${trend}</div>` : ''}
    <details class="st-more"><summary>More <small>scores, what to cut, your transcript</small></summary>
      <div class="st-card st-scores">${bar('Incident', r.scores.incident)}${bar('Point', r.scores.point)}${bar('Efficiency', r.scores.efficiency)}${bar('Connection', r.scores.connection)}${bar('Delivery', r.scores.delivery)}
        <div class="st-numbers"><span><b>${d.wordsPerMinute ?? '—'}</b>WPM</span><span><b>${d.fillerWordCount ?? '—'}</b>Fillers</span><span><b>${d.pauseCount ?? '—'}</b>Pauses</span></div></div>
      ${r.point?.feedback ? `<p class="st-fine left">🎯 ${esc(r.point.feedback)}</p>` : ''}
      ${r.cutLines?.length ? `<div class="st-card"><h3 class="st-h flat">✂️ Cut these</h3><ul class="st-cuts">${r.cutLines.map(cut => `<li><s>${esc(cut.quote)}</s>${cut.reason ? `<small>${esc(cut.reason)}</small>` : ''}</li>`).join('')}</ul></div>` : ''}
      ${transcript ? `<div class="st-card"><h3 class="st-h flat">Your telling <small><mark>filler</mark> <s>cut</s></small></h3><p class="st-transcript">${transcriptHtml(transcript, r.cutLines)}</p></div>` : ''}
    </details>
    <button type="button" class="st-ghost wide" data-act="open" data-id="${story.id}">Back to story</button>
  </div>`;
}

function paint(focus) {
  const root = $('#storyRoot'); if (!root) return;
  freeClipUrls();
  root.innerHTML = { home: homeHtml, find: findHtml, bank: bankHtml, story: storyHtml, edit: editHtml, practice: practiceHtml, report: reportHtml, drill: drillHtml, quick: quickHtml }[view]();
  if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
  if (view === 'story') { const story = storyById(state.storyId); if (story && story.reps.length > 1) fillCompare(story); }
}

// ---------------------------------------------------------------- microphone level
function startMeter(stream) {
  try {
    const Context = window.AudioContext || window.webkitAudioContext; if (!Context) return;
    const ctx = new Context(), analyser = ctx.createAnalyser();
    analyser.fftSize = 512; ctx.createMediaStreamSource(stream).connect(analyser);
    ctx.resume?.().catch?.(() => {});
    const data = new Uint8Array(analyser.fftSize), levels = new Array(32).fill(0);
    meter = { ctx, raf: 0, last: 0, quiet: 0 };
    const tick = now => {
      if (!meter) return;
      meter.raf = requestAnimationFrame(tick);
      if (now - meter.last < 70) return;
      meter.last = now;
      analyser.getByteTimeDomainData(data);
      let sum = 0; for (const v of data) sum += (v - 128) ** 2;
      const level = Math.min(1, Math.sqrt(sum / data.length) / 28);
      levels.shift(); levels.push(level);
      meter.quiet = level < 0.04 ? meter.quiet + 70 : 0;
      document.querySelectorAll('#stMeter i').forEach((bar, i) => { bar.style.transform = `scaleY(${Math.max(0.08, levels[i]).toFixed(2)})`; });
      const hint = $('#stMeterHint'); if (hint) hint.hidden = meter.quiet < 4000;
    };
    meter.raf = requestAnimationFrame(tick);
  } catch { meter = null; }
}
function stopMeter() { if (meter) { cancelAnimationFrame(meter.raf); meter.ctx.close?.().catch?.(() => {}); meter = null; } }

// ---------------------------------------------------------------- recording
async function openStream() {
  const meet = window.MeetingAudio;
  if (meet?.enabled?.()) {
    if (!meet.isConnected?.()) throw Object.assign(new Error('Google Meet audio is switched on in Settings but no call is connected.'), { friendly: true });
    const copy = meet.clone(); if (copy) return copy;
  }
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('This browser cannot record audio.'), { friendly: true });
  return navigator.mediaDevices.getUserMedia({ audio: true });
}
async function startRecording() {
  if (rec?.running || state.busy) return;
  const drill = view === 'drill' ? DRILLS.find(d => d.id === state.drillId) : null, quick = view === 'quick';
  const target = drill ? drill.seconds : quick ? 60 : 120, limit = drill ? drill.seconds + 5 : quick ? 120 : MAX_SECONDS;
  state.error = '';
  try {
    const stream = await openStream();
    // Voice quality is plenty for the coach, and keeps a 3-minute story well under the upload limit.
    let recorder;
    try { recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 }); } catch { recorder = new MediaRecorder(stream); }
    rec = { stream, recorder, chunks: [], seconds: 0, running: true, started: performance.now(), mode: drill ? 'drill' : quick ? 'capture' : 'rep' };
    recorder.ondataavailable = event => { if (event.data?.size) rec?.chunks.push(event.data); };
    recorder.onstop = () => finishRecording();
    recorder.start(1000);
    rec.timer = setInterval(() => {
      if (!rec) return;
      rec.seconds = (performance.now() - rec.started) / 1000;
      const t = $('#stTimer'), b = $('#stTimerBar');
      if (t) t.textContent = clock(rec.seconds);
      if (b) b.style.width = `${Math.min(100, rec.seconds / target * 100)}%`;
      if (rec.seconds >= limit) stopRecording();
    }, 250);
    paint('[data-act="stop"]');
    startMeter(stream);
  } catch (error) {
    rec = null;
    state.error = error.friendly ? error.message : 'The microphone could not start. Allow microphone access and try again.';
    paint();
  }
}
function stopRecording() { if (rec?.running) { rec.running = false; clearInterval(rec.timer); try { rec.recorder.stop(); } catch { finishRecording(); } } }
function release() { stopMeter(); if (rec) { clearInterval(rec.timer); rec.stream?.getTracks().forEach(track => track.stop()); } }

async function finishRecording() {
  const r = rec; if (!r) return;
  release(); rec = null;
  const seconds = Math.round(r.seconds), story = storyById(state.storyId);
  const blob = new Blob(r.chunks, { type: r.chunks[0]?.type || 'audio/webm' });
  if (r.mode === 'capture') { await finishCapture(blob, seconds); return; }
  if (!story) return;
  if (r.mode === 'drill') {
    if (state.drillUrl) URL.revokeObjectURL(state.drillUrl);
    state.drillUrl = blob.size ? URL.createObjectURL(blob) : null;
    if (!state.drillUrl) state.error = 'Nothing was recorded. Try again.';
    paint(); return;
  }
  if (seconds < MIN_REP_SECONDS) { state.error = `That telling was ${seconds} seconds. Tell the whole story (at least ${MIN_REP_SECONDS} seconds) for it to count as a rep.`; paint(); return; }
  const focus = nextFocus(story);
  state.busy = true; state.error = ''; paint();
  const body = new FormData();
  body.append('audio', blob, /mp4/.test(blob.type) ? 'story.mp4' : 'story.webm');
  for (const key of ['title', 'what', 'when', 'where', 'how', 'point']) body.append(key, story[key] || '');
  body.append('rep', String(story.reps.length + 1)); body.append('seconds', String(seconds)); body.append('focus', focus.text);
  let data = null, problem = '';
  try {
    const token = await window.getSpeechAuthToken?.().catch(() => null);
    const response = await fetch(`${window.SG_API_BASE || ''}/api/story-coach`, { method: 'POST', body, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    data = await response.json().catch(() => null);
    if (!response.ok) problem = data?.error || 'The story coach could not be reached.';
  } catch { problem = 'The story coach could not be reached. Check your connection.'; }
  state.busy = false;
  const report = !problem && data?.report ? data.report : null;
  const result = recordRep(profile, story.id, {
    seconds, score: report?.overall ?? null, words: report?.delivery?.wordCount ?? null, summary: report?.summary || '',
    incident: report ? Object.fromEntries(INCIDENT_PARTS.map(part => [part.id, report.incident?.[part.id]?.present])) : null,
    pointStated: report ? Boolean(report.point?.stated) : null, focus: focus.text,
    focusMet: report ? Boolean(report.focusCheck?.met) : null, fix: report?.oneFix || ''
  });
  profile = result.profile; save();
  if (result.counted) keepClip(story.id, { blob, rep: story.reps.length + 1, score: report?.overall ?? null, seconds, at: Date.now() });
  if (report) { go('report', { report: data, justMastered: result.mastered }); if (result.mastered) confetti(); return; }
  state.error = `${problem} ${result.counted ? 'Your rep still counts.' : ''}`.trim();
  paint();
}

// A spoken idea goes to the coach, which sends back a title and story notes to review before saving.
async function finishCapture(blob, seconds) {
  if (seconds < 5 || !blob.size) { state.error = 'That was very short. Tell a little more about what happened.'; paint(); return; }
  state.busy = true; state.error = ''; paint();
  const body = new FormData();
  body.append('audio', blob, /mp4/.test(blob.type) ? 'idea.mp4' : 'idea.webm');
  body.append('mode', 'capture'); body.append('source', state.source || ''); body.append('seconds', String(seconds));
  let data = null, problem = '';
  try {
    const token = await window.getSpeechAuthToken?.().catch(() => null);
    if (!token) problem = 'Sign in to have the AI write your notes. You can still type it.';
    else {
      const response = await fetch(`${window.SG_API_BASE || ''}/api/story-coach`, { method: 'POST', body, headers: { Authorization: `Bearer ${token}` } });
      data = await response.json().catch(() => null);
      if (!response.ok || !data?.draft) problem = data?.error || 'The notes could not be written. Try again.';
    }
  } catch { problem = 'The AI could not be reached. Check your connection.'; }
  state.busy = false;
  if (view !== 'quick') return;
  if (problem) { state.error = problem; paint(); return; }
  const d = data.draft;
  go('find', { capture: { source: state.source || '', title: d.title, notes: d.summary, draft: d }, error: '' });
  window.scrollTo?.({ top: 0, behavior: 'smooth' });
}
function cancelQuick() { if (rec?.running) { rec.recorder.onstop = null; release(); rec = null; } }

// ---------------------------------------------------------------- actions
function leaveDrill() { if (state.drillUrl) URL.revokeObjectURL(state.drillUrl); state.drillUrl = null; }
function onClick(event) {
  const el = event.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  if (act === 'go') go(el.dataset.view);
  else if (act === 'next') { if (el.dataset.story) go('practice', { storyId: el.dataset.story, error: '' }); else go(el.dataset.view); }
  else if (act === 'find-tab') go('find', { findTab: el.dataset.tab, capture: null });
  else if (act === 'group') { const group = QUESTION_GROUPS.find(g => g.id === el.dataset.group); go('find', { group: group.id, prompt: pickPrompt(group.prompts, '') }); }
  else if (act === 'shuffle') { const group = QUESTION_GROUPS.find(g => g.id === state.group); go('find', { prompt: pickPrompt(group.prompts, state.prompt) }); }
  else if (act === 'shuffle-photo') go('find', { photo: pickPrompt(PHOTO_PROMPTS, state.photo) });
  else if (act === 'capture') { if (view !== 'find') go('find', { capture: { source: el.dataset.source || '' } }); else state.capture = { source: el.dataset.source || '' }; paint('[name="title"]'); }
  else if (act === 'quick') go('quick', { source: el.dataset.source || '', quickFrom: el.dataset.from || 'find', error: '' });
  else if (act === 'cancel-capture') { state.capture = null; paint(); }
  else if (act === 'drop-idea') { profile = removeIdea(profile, id); save(); paint(); }
  else if (act === 'choose') { const idea = profile.ideas.find(item => item.id === id); go('edit', { edit: { ideaId: id, ...ideaFields(idea) } }); }
  else if (act === 'new-story') go('edit', { edit: {} });
  else if (act === 'open') { leaveDrill(); go('story', { storyId: id, error: '' }); }
  else if (act === 'edit') go('edit', { edit: { ...storyById(id) } });
  else if (act === 'cancel-edit') go(state.edit?.id ? 'story' : state.edit?.ideaId ? 'find' : 'bank');
  else if (act === 'delete-story') { if (confirm('Delete this story and its reps?')) { profile = removeStory(profile, id); save(); dropClips(id); go('bank'); } }
  else if (act === 'practice') go('practice', { storyId: id, error: '', report: null });
  else if (act === 'record') startRecording();
  else if (act === 'stop') stopRecording();
  else if (act === 'drill') { leaveDrill(); go('drill', { drillId: el.dataset.drill, error: '' }); }
  else if (act === 'drill-again') { leaveDrill(); state.error = ''; paint(); }
  else if (act === 'drill-done') {
    profile = recordDrill(profile, state.storyId, state.drillId); save(); leaveDrill();
    go('story'); toast(`✓ Drill done · +${DRILL_XP} XP`);
  } else if (act === 'use-tight') {
    const fields = parseTightened(state.report?.report?.tightenedVersion);
    if (!Object.keys(fields).length) { toast('The tightened version has no parts to copy.'); return; }
    if (!confirm('Replace your notes with the tightened version? Parts it does not cover stay as they are.')) return;
    ({ profile } = saveStory(profile, { id: state.storyId, ...fields })); save();
    toast('📝 Your notes now match the tightened version.');
  }
}
function onSubmit(event) {
  const form = event.target.closest('form[data-form]'); if (!form) return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  if (form.dataset.form === 'capture') {
    const c = state.capture || {};
    let idea;
    ({ profile, idea } = addIdea(profile, { title: data.title, notes: data.notes ?? c.notes ?? '', source: c.source || '', draft: c.draft || null }));
    if (!idea) return;
    if (event.submitter?.value === 'bank') {
      let story; ({ profile, story } = chooseIdea(profile, idea.id));
      save(); state.capture = null;
      if (story) { go('story', { storyId: story.id }); toast('📚 Into your Story Bank'); return; }
    }
    save(); state.capture = null; paint(); toast(c.draft ? '💡 Idea saved with its notes' : '💡 Idea saved');
  } else if (form.dataset.form === 'story') {
    let story;
    const chosen = Boolean(state.edit?.ideaId);
    if (chosen) ({ profile, story } = chooseIdea(profile, state.edit.ideaId, { ...data, source: state.edit.source }));
    else ({ profile, story } = saveStory(profile, { ...data, id: state.edit?.id }));
    if (!story) return;
    save(); go('story', { storyId: story.id, edit: null });
    if (chosen) toast('📚 Into your Story Bank');
  }
}

function mountStyles() {
  if ($('#storyCss')) return;
  const link = document.createElement('link');
  link.id = 'storyCss'; link.rel = 'stylesheet'; link.href = new URL('./storyteller.css', import.meta.url).href;
  document.head.append(link);
}
function mount() {
  const root = $('#storyRoot'); if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';
  mountStyles();
  root.addEventListener('click', onClick);
  root.addEventListener('submit', onSubmit);
  paint();
  watchAuth();
}

const PARENT = { find: 'home', bank: 'home', story: 'bank', edit: 'bank', practice: 'story', report: 'story', drill: 'story', quick: 'find' };
window.Storyteller = {
  // One step back down the funnel's screens; only from the funnel home does the app go to Home. Returns true if handled.
  back() {
    if (view === 'home') return false;
    if (view === 'quick') { cancelQuick(); go(state.quickFrom === 'home' ? 'home' : 'find', { error: '' }); return true; }
    if (rec?.running) { stopRecording(); return true; }
    if (view === 'find' && state.capture) { state.capture = null; paint(); return true; }
    if (view === 'drill') leaveDrill();
    go(PARENT[view] || 'home'); return true;
  },
  render() { profile = mergeProfiles(load(), profile); if (!rec?.running && !state.busy) { view = 'home'; state.capture = null; } paint(); pullRemote(); },
  stop() { if (rec?.running) { rec.recorder.onstop = null; release(); rec = null; } }
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
