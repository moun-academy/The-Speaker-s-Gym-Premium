import test from "node:test";
import assert from "node:assert/strict";

process.env.OPENAI_API_KEY ||= "test-key-not-used";

const { analyzePaceVariety, normalizeReport, scoreBand, validatePerformanceReport } = await import("../api/feedback.js");

const dimension = score => ({ score, evidence: "Measured evidence." });

function completeReport() {
  return {
    summary: "A complete report.",
    overallScore: 0,
    vocal: {
      score: 82,
      confidence: "high",
      dimensions: Object.fromEntries(
        ["pace", "volumeVariation", "pitchRange", "pauses"]
          .map(name => [name, dimension(82)])
      ),
    },
    verbal: {
      score: 70,
      confidence: "high",
      dimensions: Object.fromEntries(
        ["clarity", "structure", "logicalFlow", "wordChoice", "concision", "fillerControl", "repetitionControl"]
          .map(name => [name, dimension(70)])
      ),
    },
    prep: {
      score: 70,
      confidence: "high",
      steps: {
        point: dimension(80),
        reason: dimension(70),
        example: dimension(70),
        finalPoint: dimension(60),
      },
    },
    strengths: [1, 2, 3].map(index => ({ category: "Strength", point: `Point ${index}`, evidence: "Evidence" })),
    improvements: [1, 2, 3].map(index => ({ category: "Improvement", point: `Point ${index}`, evidence: "Evidence" })),
    nextFocus: { title: "Use a final point", action: "Repeat the main idea once at the end." },
    scoreUpgrades: [{ area: "Final Point", score: 40, youSaid: "So yeah.", sayInstead: "That is why I believe it matters: start small today.", why: "It ends on one clear takeaway." }],
    topScoreVersion: "P: I believe this matters. R: It saves time and builds confidence for everyone who tries it. E: For example, last week I practiced for five minutes a day and spoke calmly in my meeting. P: That is why I believe it matters: start small today, and keep going every single day until it feels natural and easy for you.",
    previousPerformance: { challenges: [] },
  };
}

function setAllScores(raw, score) {
  for (const item of Object.values(raw.vocal.dimensions)) item.score = score;
  for (const item of Object.values(raw.verbal.dimensions)) item.score = score;
  for (const item of Object.values(raw.prep.steps)) item.score = score;
  return raw;
}

test("uses the agreed 50/30/20 weighting instead of averaging vocal and verbal reviews", () => {
  const raw = completeReport();
  assert.deepEqual(validatePerformanceReport(raw, { hasAudioMetrics: true }), []);
  const report = normalizeReport(raw);
  assert.equal(report.overallScore, 74);
  assert.equal(report.scoreBreakdown.messageAndStructure.weight, 50);
  assert.equal(report.scoreBreakdown.delivery.weight, 30);
  assert.equal(report.scoreBreakdown.languageControl.weight, 20);
  assert.equal(report.version, 8);
});

test("rejects the partial report that previously produced a vocal-only overall score", () => {
  const raw = completeReport();
  for (const item of Object.values(raw.verbal.dimensions)) item.score = null;
  for (const item of Object.values(raw.prep.steps)) item.score = null;
  raw.nextFocus = {};

  const issues = validatePerformanceReport(raw, { hasAudioMetrics: true });
  assert.ok(issues.includes("verbal.clarity"));
  assert.ok(issues.includes("verbal.repetitionControl"));
  assert.ok(issues.includes("prep.point"));
  assert.ok(issues.includes("prep.finalPoint"));
  assert.ok(issues.includes("nextFocus.title"));
});

test("treats a missing PREP element scored as zero as measured", () => {
  const raw = completeReport();
  raw.prep.steps.example = dimension(0);
  assert.deepEqual(validatePerformanceReport(raw, { hasAudioMetrics: true }), []);
});

test("caps a fluent but completely unstructured speech below 50", () => {
  const raw = setAllScores(completeReport(), 90);
  for (const item of Object.values(raw.prep.steps)) item.score = 0;

  const report = normalizeReport(raw);
  assert.equal(report.overallScore, 39);
  assert.equal(report.scoreCap.applied, true);
  assert.match(report.scoreCap.reason, /limited to 39/i);
});

test("caps a speech with no clear Point even when the delivery is strong", () => {
  const raw = setAllScores(completeReport(), 90);
  raw.prep.steps.point.score = 25;

  const report = normalizeReport(raw);
  assert.equal(report.overallScore, 39);
  assert.match(report.scoreCap.reason, /clear, coherent, and relevant answer/i);
});

test("limits a Point without a meaningful Reason or Example to 49", () => {
  const raw = setAllScores(completeReport(), 90);
  raw.prep.steps.reason.score = 20;
  raw.prep.steps.example.score = 20;

  const report = normalizeReport(raw);
  assert.equal(report.overallScore, 49);
  assert.match(report.scoreCap.reason, /meaningful Reason or Example/i);
});

test("limits weak or incomplete structure to 59", () => {
  const raw = setAllScores(completeReport(), 80);
  raw.prep.steps.point.score = 60;
  raw.prep.steps.reason.score = 55;
  raw.prep.steps.example.score = 20;
  raw.prep.steps.finalPoint.score = 20;

  const report = normalizeReport(raw);
  assert.equal(report.overallScore, 59);
  assert.match(report.scoreCap.reason, /weak or incomplete/i);
});

test("requires all four meaningful PREP steps for a score of 70", () => {
  const raw = setAllScores(completeReport(), 80);
  raw.prep.steps.point.score = 70;
  raw.prep.steps.reason.score = 70;
  raw.prep.steps.example.score = 70;
  raw.prep.steps.finalPoint.score = 40;

  const report = normalizeReport(raw);
  assert.equal(report.overallScore, 69);
  assert.match(report.scoreCap.reason, /all four meaningful PREP steps/i);
});

test("requires competent delivery for a score of 80", () => {
  const raw = setAllScores(completeReport(), 100);
  for (const item of Object.values(raw.prep.steps)) item.score = 75;
  for (const item of Object.values(raw.vocal.dimensions)) item.score = 64;

  const report = normalizeReport(raw);
  assert.equal(report.overallScore, 79);
  assert.match(report.scoreCap.reason, /competent delivery/i);
});

test("prevents delivery and language from lifting the score more than 10 points above the message", () => {
  const raw = setAllScores(completeReport(), 100);
  for (const item of Object.values(raw.prep.steps)) item.score = 70;
  raw.verbal.dimensions.clarity.score = 50;
  raw.verbal.dimensions.logicalFlow.score = 50;

  const report = normalizeReport(raw);
  assert.equal(report.scoreBreakdown.messageAndStructure.score, 62);
  assert.equal(report.overallScore, 72);
  assert.match(report.scoreCap.reason, /more than 10 points/i);
});

test("weights the four Delivery Review dimensions as 8, 8, 8, and 6", () => {
  const raw = completeReport();
  raw.vocal.dimensions.pace.score = 100;
  raw.vocal.dimensions.volumeVariation.score = 100;
  raw.vocal.dimensions.pitchRange.score = 100;
  raw.vocal.dimensions.pauses.score = 0;

  assert.equal(normalizeReport(raw).scoreBreakdown.delivery.score, 80);
});

test("measured constant delivery scores low even when the AI suggests high scores", () => {
  const raw = setAllScores(completeReport(), 95);
  const metrics = {
    wordCount: 80,
    pauseCount: 0,
    averagePauseDuration: 0,
    longestPause: 0,
    wordsPerMinute: 150,
    paceSegmentCount: 5,
    paceSegmentsWpm: [148, 150, 151, 149, 152],
    paceVariationStdDevWpm: 2,
    acoustic: { volumeVariationDb: 0.5, volumeRangeDb: 1.2, pitchVariationSemitones: 0.3, pitchRangeSemitones: 0.8 },
  };

  const report = normalizeReport(raw, [], metrics);
  assert.ok(report.scoreBreakdown.delivery.score < 25);
  assert.match(report.vocal.dimensions.pace.evidence, /Average pace: 150 WPM/i);
  assert.doesNotMatch(report.vocal.dimensions.pace.evidence, /scores higher/i);
});

test("describes the measured delivery instead of explaining the scoring rule", () => {
  const report = normalizeReport(completeReport(), [], {
    wordCount: 84,
    pauseCount: 5,
    averagePauseDuration: 0.43,
    longestPause: 0.9,
    wordsPerMinute: 150,
    paceSegmentCount: 7,
    paceSegmentsWpm: [148, 154, 90, 172, 185, 158, 143],
    paceSamples: [
      { wpm: 148, startSeconds: 0 },
      { wpm: 154, startSeconds: 6 },
      { wpm: 90, startSeconds: 12 },
      { wpm: 172, startSeconds: 24 },
      { wpm: 185, startSeconds: 30 },
      { wpm: 158, startSeconds: 36 },
      { wpm: 143, startSeconds: 42 },
    ],
    paceVariationStdDevWpm: 28,
    acoustic: {
      volumeVariationDb: 10.3,
      volumeRangeDb: 29.1,
      pitchVariationSemitones: 3.07,
      pitchRangeSemitones: 11.5,
    },
  });

  assert.equal(report.vocal.dimensions.pace.evidence, "Average pace: 150 WPM. Your slowest 12-word sample was 90 WPM, and your fastest was 185 WPM. Around 0:12, you slowed from 154 to 90 WPM. Around 0:24, you accelerated from 90 to 172 WPM.");
  assert.doesNotMatch(report.vocal.dimensions.pace.evidence, /section/i);
  assert.match(report.vocal.dimensions.volumeVariation.evidence, /29\.1 dB range/i);
  assert.match(report.vocal.dimensions.pitchRange.evidence, /11\.5 semitones, about one octave/i);
  assert.match(report.vocal.dimensions.pauses.evidence, /one every 17 words.*Longest pause: 0\.90 seconds/i);
  assert.doesNotMatch(JSON.stringify(report.vocal.dimensions), /scores higher|keeps listeners engaged/i);
});

test("strong deliberate pace variety scores higher than moderate variety", () => {
  const raw = setAllScores(completeReport(), 95);
  const moderate = normalizeReport(raw, [], {
    wordCount: 80,
    pauseCount: 8,
    averagePauseDuration: 0.6,
    paceSegmentCount: 5,
    paceVariationStdDevWpm: 18,
    acoustic: { volumeVariationDb: 6, pitchVariationSemitones: 5.5 },
  });
  const strong = normalizeReport(raw, [], {
    wordCount: 80,
    pauseCount: 8,
    averagePauseDuration: 0.6,
    paceSegmentCount: 5,
    paceVariationStdDevWpm: 50,
    acoustic: { volumeVariationDb: 6, pitchVariationSemitones: 5.5 },
  });

  assert.equal(moderate.vocal.dimensions.pace.score, 72);
  assert.equal(strong.vocal.dimensions.pace.score, 96);
  assert.ok(strong.scoreBreakdown.delivery.score > moderate.scoreBreakdown.delivery.score);
});

test("rewrites vague historical coaching language in plain English", () => {
  const raw = completeReport();
  raw.nextFocus.title = "Build one clear connection and close precisely";
  const history = [{
    id: "previous",
    date: "2026-08-01",
    report: {
      version: 6,
      overallScore: 55,
      improvements: [],
      nextFocus: {
        title: "Build one clear connection and close precisely",
        action: "Close precisely.",
      },
    },
  }];

  const report = normalizeReport(raw, history);
  assert.match(report.nextFocus.title, /Connect your example to your main point/i);
  assert.match(report.previousPerformance.challenges[0].category, /finish with one clear final sentence/i);
});

test("rewrites structured aspiration and generic comparison language", () => {
  const raw = completeReport();
  raw.previousPerformance.challenges = [{
    category: "Replace the joke with a structured aspiration",
    status: "not_measurable",
    evidence: "The current speech does not provide enough direct evidence for a reliable comparison.",
  }];
  const history = [{
    id: "previous",
    date: "2026-08-01",
    report: {
      version: 7,
      overallScore: 55,
      improvements: [{
        category: "Replace the joke with a structured aspiration",
        point: "Replace the joke with a structured aspiration",
        evidence: "",
      }],
      nextFocus: { title: "", action: "" },
    },
  }];

  const challenge = normalizeReport(raw, history).previousPerformance.challenges[0];
  assert.match(challenge.category, /state one real goal/i);
  assert.match(challenge.evidence, /did not include a joke followed by a real goal/i);
  assert.doesNotMatch(challenge.category, /structured aspiration/i);
});

test("measures pace variety across successive speech segments", () => {
  const fast = Array.from({ length: 12 }, (_, index) => ({ start: index * 0.5, end: (index * 0.5) + 0.4 }));
  const slow = Array.from({ length: 12 }, (_, index) => ({ start: 6 + index, end: 6.8 + index }));
  const result = analyzePaceVariety([...fast, ...slow]);

  assert.equal(result.paceSegmentCount, 2);
  assert.equal(result.paceSamples[0].startSeconds, 0);
  assert.equal(result.paceSamples[1].startSeconds, 6);
  assert.ok(result.paceVariationWpm > 50);
  assert.ok(result.paceVariationStdDevWpm > 20);
});

test("renames Concision in user-facing report categories", () => {
  const raw = completeReport();
  raw.improvements[0].category = "Concision";
  assert.equal(normalizeReport(raw).improvements[0].category, "Clear and direct");
});

test("places an average complete speech in the developing range", () => {
  const report = normalizeReport(setAllScores(completeReport(), 65));
  assert.equal(report.overallScore, 65);
  assert.equal(report.scoreBand, "Developing");
});

test("reserves exceptional scores for excellent complete speeches", () => {
  const report = normalizeReport(setAllScores(completeReport(), 94));
  assert.equal(report.overallScore, 94);
  assert.equal(report.scoreBand, "Exceptional");
  assert.equal(report.scoreCap.applied, false);
});

test("uses clear score-band labels", () => {
  assert.equal(scoreBand(25), "Poor");
  assert.equal(scoreBand(49), "Needs significant improvement");
  assert.equal(scoreBand(62), "Developing");
  assert.equal(scoreBand(77), "Competent");
  assert.equal(scoreBand(85), "Strong");
  assert.equal(scoreBand(93), "Exceptional");
});

test("the report uses gpt-6-luna and falls back to gpt-5.6-luna if the newer model refuses", async () => {
  const { createReportCompletion, resetReportModelSkips, REPORT_MODELS } = await import("../api/feedback.js");
  assert.deepEqual(REPORT_MODELS, ["gpt-6-luna", "gpt-5.6-luna"]);
  const fakeClient = (fail) => {
    const calls = [];
    return { calls, chat: { completions: { create: async (req) => {
      calls.push(req.model);
      if (fail[req.model]) throw Object.assign(new Error("refused"), { status: fail[req.model] });
      return { choices: [{ message: { content: "{}" } }] };
    } } } };
  };
  const quiet = console.warn; console.warn = () => {};
  try {
    resetReportModelSkips();
    let client = fakeClient({});
    assert.equal((await createReportCompletion(client, { messages: [] })).model, "gpt-6-luna");
    assert.deepEqual(client.calls, ["gpt-6-luna"]);

    client = fakeClient({ "gpt-6-luna": 400 });
    let now = 1000;
    assert.equal((await createReportCompletion(client, { messages: [] }, { now: () => now })).model, "gpt-5.6-luna");
    assert.deepEqual(client.calls, ["gpt-6-luna", "gpt-5.6-luna"], "a refusal falls back to the previous model");

    client = fakeClient({});
    await createReportCompletion(client, { messages: [] }, { now: () => now + 60000 });
    assert.deepEqual(client.calls, ["gpt-5.6-luna"], "after a refusal the newer model is skipped for a while");
    await createReportCompletion(client, { messages: [] }, { now: () => now + 11 * 60000 });
    assert.equal(client.calls.at(-1), "gpt-6-luna", "and tried again later");

    resetReportModelSkips();
    client = fakeClient({ "gpt-6-luna": 500, "gpt-5.6-luna": 500 });
    await assert.rejects(createReportCompletion(client, { messages: [] }), /refused/);
  } finally { console.warn = quiet; resetReportModelSkips(); }
});

test("the report says which model wrote it, and the app shows it under the report", async () => {
  const { readFileSync } = await import("node:fs");
  const api = readFileSync(new URL("../api/feedback.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(api, /normalizeReport\(parsed, history, metrics\)\), model \}/);
  assert.doesNotMatch(html, /Report written by <b>/, "the model is not shown on the report");
  assert.match(html, /id="settingsReportModel"/, "it is shown in Settings");
  assert.match(html, /localStorage\.setItem\('lastReportModel'/);
  assert.match(html, /'gpt-6-luna': 'GPT-6 Luna'/);
});

test("the report gives exact lines to say and a top-score version of the speech", async () => {
  const { readFileSync } = await import("node:fs");
  const api = readFileSync(new URL("../api/feedback.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(api, /scoreUpgrades: \{\s*type: "array"/);
  assert.match(api, /topScoreVersion: \{ type: "string" \}/);
  assert.match(api, /Never write general advice such as add a clear takeaway/);
  assert.match(html, /id="retryUpgrades"/);
  assert.match(html, /Say this instead/);
  assert.match(html, /Your speech, rewritten for a top score/);
  const issues = validatePerformanceReport({});
  assert.ok(issues.includes("scoreUpgrades") && issues.includes("topScoreVersion"), "a report without them is sent back to be completed");
});

test("normalizing keeps the exact rewrites, cleaned and capped", () => {
  const report = normalizeReport({ scoreUpgrades: [{ area: "Final Point", score: 40.4, youSaid: "So yeah.", sayInstead: "That is why every student should learn to speak in public: it turns fear into confidence.", why: "It ends on one clear takeaway." }, { area: "x", score: 10, youSaid: "", sayInstead: "", why: "" }], topScoreVersion: "P: Every student should learn public speaking." });
  assert.equal(report.scoreUpgrades.length, 1, "an empty rewrite is dropped");
  assert.equal(report.scoreUpgrades[0].score, 40);
  assert.match(report.scoreUpgrades[0].sayInstead, /That is why/);
  assert.match(report.topScoreVersion, /^P:/);
});

test("a report missing only the rewrites is still delivered, not failed", async () => {
  const { readFileSync } = await import("node:fs");
  const api = readFileSync(new URL("../api/feedback.js", import.meta.url), "utf8");
  assert.match(api, /const blocking = lastIssues\.filter\(issue => issue !== "scoreUpgrades" && issue !== "topScoreVersion"\);\s*\n\s*if \(!blocking\.length\)/);
});

test("the home report is short: numbers and summary first, practice next, the rest folded away", async () => {
  const { readFileSync } = await import("node:fs");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const order = ['id="aiFeedback"', 'id="retryPractice"', 'id="aiFeedbackMore"', 'id="transcriptDisplay"', 'id="analysisCopyActions"'].map(marker => html.indexOf(marker));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), "report, practice box, folded details, transcript, copy buttons");
  assert.match(html, /function homeReportHtml\(report, metrics, cardsHtml\)/);
  assert.match(html, /See every score/);
  assert.match(html, /since last speech/);
  assert.match(html, /function performanceReportHtml\(report, subtitle/, "the Performance Tracker keeps the full report");
  assert.match(html, /Show full transcript/);
});

test("a vague Point is a near miss: it limits the score to 49, not 39", () => {
  const raw = setAllScores(completeReport(), 90);
  raw.prep.steps.point.score = 40;
  const report = normalizeReport(raw);
  assert.equal(report.overallScore, 49);
  assert.match(report.scoreCap.reason, /Point was there but vague/);
});

test("the coach gives PREP steps partial credit, keeps 0 for steps truly not said, and judges short speeches by their length", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../api/feedback.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /A missing step scores 0/);
  assert.match(source, /0 only when there is truly nothing that could count as that step/);
  assert.match(source, /a general or hypothetical example is still an Example/);
  assert.match(source, /durationSeconds/);
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /notSaid \? 'Not said'/);
  assert.match(html, /Close with: “That is why…”/);
});
