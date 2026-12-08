// Master Storyteller: the screens. Rules live in storyteller-core.js; the AI coach in api/story-coach.js.
import {
  TARGET_REPS, MIN_REP_SECONDS, INCIDENT_PARTS, QUESTION_GROUPS, PHOTO_PROMPTS, normalizeProfile, addIdea, removeIdea,
  chooseIdea, saveStory, removeStory, missingParts, storyProgress, recordRep, funnel, rankFor, nextStep, pickPrompt
} from './storyteller-core.js';

const STORE = 'sg-storyteller-v1';
const MAX_SECONDS = 180;
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function load() { try { return normalizeProfile(JSON.parse(localStorage.getItem(STORE))); } catch { return normalizeProfile(null); } }
function save() { try { localStorage.setItem(STORE, JSON.stringify(profile)); } catch { /* private mode: works for this visit */ } }

let profile = load();
let view = 'home';            // home | find | bank | story | edit | practice | report
let state = { group: QUESTION_GROUPS[0].id, findTab: 'questions', prompt: '', photo: '', capture: null, storyId: null, edit: null, report: null, error: '', busy: false };
let rec = null;               // the recording in progress

const storyById = id => profile.stories.find(story => story.id === id);
const go = (next, patch = {}) => { state = { ...state, ...patch }; view = next; paint(); const page = $('#storyPage'); if (page && page.getBoundingClientRect().top < 0) page.scrollIntoView({ block: 'start' }); };

// ---------------------------------------------------------------- views
function funnelHtml() {
  const f = funnel(profile);
  const step = (n, icon, label, value, sub, target) => `<button type="button" class="st-step" data-act="go" data-view="${target}">
    <span class="st-step-n">${n}</span><span class="st-step-icon" aria-hidden="true">${icon}</span>
    <span class="st-step-text"><b>${label}</b><small>${sub}</small></span><span class="st-step-value">${value}</span></button>`;
  return `<div class="st-funnel">
    ${step(1, '🔎', 'Find stories', f.ideas, 'Ideas collected from questions and your photos', 'find')}
    ${step(2, '📚', 'Story Bank', f.chosen, 'Stories you chose, with their point', 'bank')}
    ${step(3, '🎙️', 'Practice & refine', `${f.reps}<small>/${f.repTarget || TARGET_REPS}</small>`, `Reps toward ${TARGET_REPS} per story`, 'bank')}
    ${step(4, '👑', 'Mastered', f.mastered, `Stories told ${TARGET_REPS} times`, 'bank')}
  </div>`;
}

function homeHtml() {
  const f = funnel(profile), rank = rankFor(f.mastered), next = nextStep(profile);
  return `<div class="st-in">
    <header class="st-hero"><div class="st-badge" aria-hidden="true">📖</div><h2>Master Storyteller</h2>
      <p>Grow a bank of your own stories and refine each one until you can tell it masterfully, anywhere: to build rapport and to drive your point home.</p></header>
    <div class="st-card st-rank"><span class="st-rank-icon" aria-hidden="true">${rank.current.icon}</span><div><b>${esc(rank.current.name)}</b>
      <small>${rank.next ? `Master ${rank.toNext} more ${rank.toNext === 1 ? 'story' : 'stories'} to become ${esc(rank.next.name)}.` : 'The top rank. Keep growing your bank.'}</small></div><span class="st-xp">${profile.xp} XP</span></div>
    ${funnelHtml()}
    <button type="button" class="st-primary wide" data-act="next" data-view="${next.view}" data-story="${next.storyId || ''}">${esc(next.text)} →</button>
    <div class="st-card st-how"><h3>How a story is built</h3>
      <div class="st-frame">${INCIDENT_PARTS.map(p => `<span><b>${p.label}</b></span>`).join('<i>·</i>')}<i>→</i><span class="st-point"><b>Point</b></span></div>
      <p>The <b>incident</b> tells what happened, when, where and how. Then comes the <b>point</b>: every story must have one. You practice your own stories, not improvised ones: each telling gets an AI report, and after ${TARGET_REPS} reps a story is mastered.</p></div>
  </div>`;
}

function captureHtml() {
  const c = state.capture; if (!c) return '';
  return `<form class="st-card st-capture" data-form="capture">
    ${c.source ? `<p class="st-source">${esc(c.source)}</p>` : ''}
    <label>Give the story a short title<input name="title" maxlength="120" required placeholder="For example: The night I almost quit" value="${esc(c.title || '')}"></label>
    <label>Quick notes (optional)<textarea name="notes" rows="3" maxlength="800" placeholder="Who, what happened, why it stuck with you">${esc(c.notes || '')}</textarea></label>
    <div class="st-pair"><button type="button" class="st-ghost" data-act="cancel-capture">Cancel</button><button type="submit" class="st-primary">Save idea</button></div>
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
      <div class="st-card st-prompt"><p>${esc(prompt)}</p>
        <div class="st-pair"><button type="button" class="st-ghost" data-act="shuffle">↻ Another question</button><button type="button" class="st-primary" data-act="capture" data-source="${esc(prompt)}">I have a story</button></div></div>`;
  } else if (tab === 'photos') {
    body = `<div class="st-card st-prompt photo"><span class="st-tag">📷 Open your photos</span><p>${esc(photo)}</p>
        <div class="st-pair"><button type="button" class="st-ghost" data-act="shuffle-photo">↻ Another prompt</button><button type="button" class="st-primary" data-act="capture" data-source="${esc(photo)}">I found a story</button></div></div>
      <p class="st-fine">Your camera roll is full of stories. Scroll slowly; when a photo makes you remember a moment, save it here.</p>`;
  } else {
    body = `<div class="st-card st-prompt"><p>Already know a story you want to tell? Save it straight away.</p>
      <button type="button" class="st-primary wide" data-act="capture" data-source="">Write my own story idea</button></div>`;
  }
  const ideas = profile.ideas.map(idea => `<li class="st-idea"><div><b>${esc(idea.title)}</b>${idea.notes ? `<small>${esc(idea.notes)}</small>` : ''}</div>
    <div class="st-idea-actions"><button type="button" class="st-primary small" data-act="choose" data-id="${idea.id}">Choose →</button><button type="button" class="st-icon" data-act="drop-idea" data-id="${idea.id}" aria-label="Remove ${esc(idea.title)}">✕</button></div></li>`).join('');
  return `<div class="st-in">
    <header class="st-hero small"><h2>🔎 Find stories</h2><p>The top of the funnel: collect as many story ideas as you can. You choose the best ones for your Story Bank.</p></header>
    <div class="st-tabs" role="group" aria-label="Ways to find stories">${tabs}</div>
    ${state.capture ? captureHtml() : body}
    <h3 class="st-h">Your ideas <small>${profile.ideas.length}</small></h3>
    ${ideas ? `<ul class="st-list">${ideas}</ul>` : '<p class="st-empty">No ideas yet. Answer a question or take a photo walk.</p>'}
  </div>`;
}

function bankHtml() {
  const rows = profile.stories.map(story => {
    const p = storyProgress(story), missing = missingParts(story);
    return `<li><button type="button" class="st-story" data-act="open" data-id="${story.id}">
      <span class="st-story-top"><b>${esc(story.title)}</b>${p.mastered ? '<span class="st-mastered">👑 Mastered</span>' : p.best !== null ? `<span class="st-best">Best ${p.best}</span>` : ''}</span>
      <span class="st-bar"><i style="width:${p.pct * 100}%"></i></span>
      <span class="st-story-sub">${p.reps}/${TARGET_REPS} reps${missing.length ? ` · needs ${missing.join(', ')}` : story.point ? ` · ${esc(story.point)}` : ''}</span></button></li>`;
  }).join('');
  return `<div class="st-in">
    <header class="st-hero small"><h2>📚 Story Bank</h2><p>Your chosen stories. Practice each one ${TARGET_REPS} times to master it.</p></header>
    <div class="st-pair"><button type="button" class="st-ghost" data-act="go" data-view="find">🔎 Find more ideas</button><button type="button" class="st-primary" data-act="new-story">+ Write a story</button></div>
    ${profile.ideas.length ? `<p class="st-fine">You have ${profile.ideas.length} idea${profile.ideas.length === 1 ? '' : 's'} waiting in Find stories.</p>` : ''}
    ${rows ? `<ul class="st-list st-bank">${rows}</ul>` : '<p class="st-empty">Your bank is empty. Choose an idea from Find stories, or write a story.</p>'}
  </div>`;
}

function storyHtml() {
  const story = storyById(state.storyId); if (!story) return bankHtml();
  const p = storyProgress(story), missing = missingParts(story);
  const reps = story.reps.slice().reverse().map((rep, i) => `<li><span>Rep ${story.reps.length - i}</span><span>${clock(rep.seconds)}</span><b>${rep.score ?? '—'}</b></li>`).join('');
  return `<div class="st-in">
    <header class="st-hero small"><h2>${esc(story.title)}</h2>${story.source ? `<p>${esc(story.source)}</p>` : ''}</header>
    <div class="st-card st-progress"><div class="st-ring" style="--p:${p.pct}"><b>${p.reps}</b><small>of ${TARGET_REPS}</small></div>
      <div><b>${p.mastered ? '👑 Mastered' : `${p.left} rep${p.left === 1 ? '' : 's'} to mastery`}</b>
      <small>${p.best !== null ? `Best score ${p.best}${p.gain !== null ? ` · ${p.gain >= 0 ? '+' : ''}${p.gain} since your first telling` : ''}` : 'Not told yet'}</small></div></div>
    <div class="st-card st-notes">${INCIDENT_PARTS.map(part => `<div><span>${part.label}</span><p>${story[part.id] ? esc(story[part.id]) : '<i>Not written yet</i>'}</p></div>`).join('')}
      <div class="st-note-point"><span>Point</span><p>${story.point ? esc(story.point) : '<i>Not written yet</i>'}</p></div></div>
    ${missing.length ? `<p class="st-warn">Fill in ${missing.join(', ')} before you practice: the coach checks every part.</p>` : ''}
    <div class="st-pair"><button type="button" class="st-ghost" data-act="edit" data-id="${story.id}">✎ Edit</button><button type="button" class="st-primary" data-act="practice" data-id="${story.id}">🎙️ Practice this story</button></div>
    ${reps ? `<h3 class="st-h">Your reps</h3><ul class="st-reps">${reps}</ul>` : ''}
    <button type="button" class="st-link" data-act="delete-story" data-id="${story.id}">Delete this story</button>
  </div>`;
}

function editHtml() {
  const s = state.edit || {};
  return `<form class="st-in" data-form="story">
    <header class="st-hero small"><h2>${s.id ? 'Edit story' : 'Write a story'}</h2><p>Short notes only: this is to remember the story, not a script.</p></header>
    <label class="st-field">Title<input name="title" maxlength="120" required value="${esc(s.title || '')}" placeholder="The night I almost quit"></label>
    ${INCIDENT_PARTS.map(part => `<label class="st-field"><span>${part.label}</span><small>${esc(part.ask)}</small><textarea name="${part.id}" rows="2" maxlength="${part.id === 'how' ? 800 : 600}">${esc(s[part.id] || '')}</textarea></label>`).join('')}
    <label class="st-field st-field-point"><span>The point</span><small>One sentence the listener should remember. Every story must have a point.</small><textarea name="point" rows="2" maxlength="300">${esc(s.point || '')}</textarea></label>
    <div class="st-pair"><button type="button" class="st-ghost" data-act="cancel-edit">Cancel</button><button type="submit" class="st-primary">Save story</button></div>
  </form>`;
}

function practiceHtml() {
  const story = storyById(state.storyId); if (!story) return bankHtml();
  const p = storyProgress(story), live = rec?.running;
  return `<div class="st-in">
    <header class="st-hero small"><h2>🎙️ ${esc(story.title)}</h2><p>Rep ${p.reps + 1} of ${TARGET_REPS}. Tell the whole story as you would to a real listener: one to two minutes.</p></header>
    <details class="st-card st-peek"><summary>Peek at your notes</summary>${INCIDENT_PARTS.map(part => story[part.id] ? `<p><b>${part.label}:</b> ${esc(story[part.id])}</p>` : '').join('')}${story.point ? `<p><b>Point:</b> ${esc(story.point)}</p>` : ''}</details>
    <div class="st-card st-recorder ${live ? 'live' : ''}">
      <div class="st-timer" id="stTimer">${clock(rec?.seconds || 0)}</div>
      <div class="st-target"><span>1:00</span><i><b id="stTimerBar" style="width:${Math.min(100, (rec?.seconds || 0) / 120 * 100)}%"></b></i><span>2:00</span></div>
      ${state.busy ? '<p class="st-busy">Your coach is listening to your story…</p>'
        : live ? '<button type="button" class="st-stop" data-act="stop">⏹ Finish telling</button>'
          : '<button type="button" class="st-rec" data-act="record"><span></span> Start telling</button>'}
      ${state.error ? `<p class="st-warn">${esc(state.error)}</p>` : ''}
      <p class="st-fine">${window.MeetingAudio?.enabled?.() ? 'Listening to your Google Meet call (switch it off in Settings to use your microphone).' : 'Uses your microphone. A telling under 30 seconds does not count as a rep.'}</p>
    </div>
  </div>`;
}

function reportHtml() {
  const story = storyById(state.storyId), r = state.report?.report; if (!story || !r) return storyHtml();
  const p = storyProgress(story), prev = story.reps.at(-2);
  const tick = (ok, label, quote) => `<li class="${ok ? 'ok' : 'no'}"><span>${ok ? '✓' : '✗'}</span><div><b>${label}</b>${quote ? `<small>“${esc(quote)}”</small>` : `<small>${ok ? '' : 'Missing in this telling'}</small>`}</div></li>`;
  const bar = (label, value) => `<div class="st-score"><span>${label}</span><i><b style="width:${value}%"></b></i><strong>${value}</strong></div>`;
  const d = r.delivery || {};
  const tightened = String(r.tightenedVersion || '').split(/\n+/).filter(Boolean).map(line => {
    const m = line.match(/^\s*(WHAT|WHEN|WHERE|HOW|POINT)\s*:\s*/i);
    return `<p>${m ? `<b>${m[1].toUpperCase()}</b> ` : ''}${esc(m ? line.slice(m[0].length) : line).replace(/\(pause\)/gi, '<span class="st-pause">pause</span>')}</p>`;
  }).join('');
  return `<div class="st-in">
    <header class="st-hero small"><h2>Rep ${p.reps} of ${TARGET_REPS}</h2><p>${esc(story.title)}</p></header>
    ${state.justMastered ? `<div class="st-card st-master">👑 <b>Story mastered!</b> You have told it ${TARGET_REPS} times. It is ready for the real world.</div>` : ''}
    <div class="st-card st-overall"><div class="st-big">${r.overall}</div><div><b>Story score</b>
      <small>${prev?.score != null ? `${r.overall - prev.score >= 0 ? '+' : ''}${r.overall - prev.score} vs your last rep · ` : ''}${clock(d.seconds || 0)} long${d.length === 'long' ? ' (aim for under 2 min)' : d.length === 'short' ? ' (a little short)' : ''}</small></div></div>
    <p class="st-summary">${esc(r.summary)}</p>
    <div class="st-card"><h3 class="st-h flat">The incident</h3><ul class="st-ticks">
      ${INCIDENT_PARTS.map(part => tick(r.incident?.[part.id]?.present, part.label, r.incident?.[part.id]?.quote)).join('')}</ul>
      <h3 class="st-h flat">The point</h3><ul class="st-ticks">${tick(r.point?.stated, r.point?.stated ? 'Said out loud' : 'Not said out loud', r.point?.quote)}</ul>
      ${r.point?.feedback ? `<p class="st-fine left">${esc(r.point.feedback)}</p>` : ''}</div>
    <div class="st-card st-scores">${bar('Incident', r.scores.incident)}${bar('Point', r.scores.point)}${bar('Efficiency', r.scores.efficiency)}${bar('Connection', r.scores.connection)}${bar('Delivery', r.scores.delivery)}
      <div class="st-numbers"><span><b>${d.wordsPerMinute ?? '—'}</b>WPM</span><span><b>${d.fillerWordCount ?? '—'}</b>Fillers</span><span><b>${d.pauseCount ?? '—'}</b>Pauses</span></div></div>
    ${r.keepDoing ? `<div class="st-keep">✅ <b>Keep doing:</b> ${esc(r.keepDoing)}</div>` : ''}
    <div class="st-card st-practice"><h3 class="st-h flat">Tell it better next time</h3>
      ${r.hookTip ? `<p class="st-hook"><b>Opening:</b> ${esc(r.hookTip)}</p>` : ''}
      ${(r.sayInstead || []).map(item => `<div class="st-upgrade"><b>${esc(item.part)}</b>
        ${item.youSaid && !/^not said$/i.test(item.youSaid) ? `<p class="said"><small>You said</small>“${esc(item.youSaid)}”</p>` : '<p class="said"><small>You said</small><i>Nothing for this part.</i></p>'}
        <p class="instead"><small>Say this instead</small>“${esc(item.sayInstead)}”</p>${item.why ? `<p class="why">${esc(item.why)}</p>` : ''}</div>`).join('')}
      ${r.cutLines?.length ? `<p class="st-cut"><b>Cut:</b> ${r.cutLines.map(line => `<s>${esc(line)}</s>`).join(' · ')}</p>` : ''}
      ${tightened ? `<details class="st-tight"><summary>⭐ Your story, tightened</summary>${tightened}</details>` : ''}</div>
    <div class="st-pair"><button type="button" class="st-ghost" data-act="open" data-id="${story.id}">Back to story</button><button type="button" class="st-primary" data-act="practice" data-id="${story.id}">${p.mastered ? 'Tell it again' : `Rep ${p.reps + 1} →`}</button></div>
  </div>`;
}

function paint(focus) {
  const root = $('#storyRoot'); if (!root) return;
  root.innerHTML = { home: homeHtml, find: findHtml, bank: bankHtml, story: storyHtml, edit: editHtml, practice: practiceHtml, report: reportHtml }[view]();
  if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
}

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
  state.error = '';
  try {
    const stream = await openStream();
    // Voice quality is plenty for the coach, and keeps a 3-minute story well under the upload limit.
    let recorder;
    try { recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 }); } catch { recorder = new MediaRecorder(stream); }
    rec = { stream, recorder, chunks: [], seconds: 0, running: true, started: performance.now() };
    recorder.ondataavailable = event => { if (event.data?.size) rec.chunks.push(event.data); };
    recorder.onstop = () => finishRecording();
    recorder.start(1000);
    rec.timer = setInterval(() => {
      if (!rec) return;
      rec.seconds = (performance.now() - rec.started) / 1000;
      const t = $('#stTimer'), b = $('#stTimerBar');
      if (t) t.textContent = clock(rec.seconds);
      if (b) b.style.width = `${Math.min(100, rec.seconds / 120 * 100)}%`;
      if (rec.seconds >= MAX_SECONDS) stopRecording();
    }, 250);
    paint('[data-act="stop"]');
  } catch (error) {
    rec = null;
    state.error = error.friendly ? error.message : 'The microphone could not start. Allow microphone access and try again.';
    paint();
  }
}
function stopRecording() { if (rec?.running) { rec.running = false; clearInterval(rec.timer); try { rec.recorder.stop(); } catch { finishRecording(); } } }
function release() { if (rec) { clearInterval(rec.timer); rec.stream?.getTracks().forEach(track => track.stop()); } }

async function finishRecording() {
  const r = rec; if (!r) return;
  release(); rec = null;
  const seconds = Math.round(r.seconds), story = storyById(state.storyId);
  if (!story) return;
  if (seconds < MIN_REP_SECONDS) { state.error = `That telling was ${seconds} seconds. Tell the whole story (at least 30 seconds) for it to count as a rep.`; paint(); return; }
  state.busy = true; state.error = ''; paint();
  const blob = new Blob(r.chunks, { type: r.chunks[0]?.type || 'audio/webm' });
  const body = new FormData();
  body.append('audio', blob, /mp4/.test(blob.type) ? 'story.mp4' : 'story.webm');
  for (const key of ['title', 'what', 'when', 'where', 'how', 'point']) body.append(key, story[key] || '');
  body.append('rep', String(story.reps.length + 1)); body.append('seconds', String(seconds));
  let data = null, problem = '';
  try {
    const token = await window.getSpeechAuthToken?.().catch(() => null);
    const response = await fetch(`${window.SG_API_BASE || ''}/api/story-coach`, { method: 'POST', body, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    data = await response.json().catch(() => null);
    if (!response.ok) problem = data?.error || 'The story coach could not be reached.';
  } catch { problem = 'The story coach could not be reached. Check your connection.'; }
  state.busy = false;
  const report = !problem && data?.report ? data.report : null;
  const result = recordRep(profile, story.id, { seconds, score: report?.overall ?? null, words: report?.delivery?.wordCount ?? null, summary: report?.summary || '', incident: report ? Object.fromEntries(INCIDENT_PARTS.map(part => [part.id, report.incident?.[part.id]?.present])) : null });
  profile = result.profile; save();
  if (report) { go('report', { report: data, justMastered: result.mastered }); return; }
  state.error = `${problem} ${result.counted ? 'Your rep still counts.' : ''}`.trim();
  paint();
}

// ---------------------------------------------------------------- actions
function onClick(event) {
  const el = event.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  if (act === 'go') go(el.dataset.view);
  else if (act === 'next') { if (el.dataset.story) go('practice', { storyId: el.dataset.story, error: '' }); else go(el.dataset.view); }
  else if (act === 'find-tab') go('find', { findTab: el.dataset.tab, capture: null });
  else if (act === 'group') { const group = QUESTION_GROUPS.find(g => g.id === el.dataset.group); go('find', { group: group.id, prompt: pickPrompt(group.prompts, '') }); }
  else if (act === 'shuffle') { const group = QUESTION_GROUPS.find(g => g.id === state.group); go('find', { prompt: pickPrompt(group.prompts, state.prompt) }); }
  else if (act === 'shuffle-photo') go('find', { photo: pickPrompt(PHOTO_PROMPTS, state.photo) });
  else if (act === 'capture') { state.capture = { source: el.dataset.source || '' }; paint('[name="title"]'); }
  else if (act === 'cancel-capture') { state.capture = null; paint(); }
  else if (act === 'drop-idea') { profile = removeIdea(profile, id); save(); paint(); }
  else if (act === 'choose') { const idea = profile.ideas.find(item => item.id === id); go('edit', { edit: { ideaId: id, title: idea.title, what: idea.notes, source: idea.source } }); }
  else if (act === 'new-story') go('edit', { edit: {} });
  else if (act === 'open') go('story', { storyId: id, error: '' });
  else if (act === 'edit') go('edit', { edit: { ...storyById(id) } });
  else if (act === 'cancel-edit') go(state.edit?.id ? 'story' : state.edit?.ideaId ? 'find' : 'bank');
  else if (act === 'delete-story') { if (confirm('Delete this story and its reps?')) { profile = removeStory(profile, id); save(); go('bank'); } }
  else if (act === 'practice') go('practice', { storyId: id, error: '', report: null });
  else if (act === 'record') startRecording();
  else if (act === 'stop') stopRecording();
}
function onSubmit(event) {
  const form = event.target.closest('form[data-form]'); if (!form) return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  if (form.dataset.form === 'capture') {
    ({ profile } = addIdea(profile, { title: data.title, notes: data.notes, source: state.capture?.source || '' }));
    save(); state.capture = null; paint();
  } else if (form.dataset.form === 'story') {
    let story;
    if (state.edit?.ideaId) ({ profile, story } = chooseIdea(profile, state.edit.ideaId, { ...data, source: state.edit.source }));
    else ({ profile, story } = saveStory(profile, { ...data, id: state.edit?.id }));
    if (!story) return;
    save(); go('story', { storyId: story.id, edit: null });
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
}

const PARENT = { find: 'home', bank: 'home', story: 'bank', edit: 'bank', practice: 'story', report: 'story' };
window.Storyteller = {
  // One step back down the funnel's screens; only from the funnel home does the app go to Home. Returns true if handled.
  back() {
    if (view === 'home') return false;
    if (rec?.running) { stopRecording(); return true; }
    if (view === 'find' && state.capture) { state.capture = null; paint(); return true; }
    go(PARENT[view] || 'home'); return true;
  },
  render() { profile = load(); if (!rec?.running && !state.busy) { view = 'home'; state.capture = null; } paint(); },
  stop() { if (rec?.running) { rec.recorder.onstop = null; release(); rec = null; } }
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
