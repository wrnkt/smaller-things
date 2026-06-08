import nlp from "compromise";

// ── Keyword map for topic auto-suggestion ─────────────────────────────────────
// Each entry lists stem-safe substrings that signal that topic.
const TOPIC_KEYWORDS = {
  Health:        ["health","fitness","workout","exercise","body","diet","nutrition","wellbeing","mental","stress","anxiety","immune","vitamin","calorie","muscle","cardio"],
  Home:          ["home","house","kitchen","room","furniture","clean","organiz","declutter","closet","storage","laundry","tidying","shelf","drawer"],
  Productivity:  ["productiv","task","time","work","goal","habit","routine","schedule","deadline","system","priorit","procrastinat","focus","distract"],
  Finance:       ["money","financ","saving","budget","invest","debt","income","expense","bank","wealth","retire","insurance","interest","dividend"],
  Relationships: ["relationship","partner","family","friend","communicat","trust","conflict","empathy","social","love","colleague","conversation","listen"],
  Food:          ["food","recipe","meal","ingredient","eat","drink","protein","carb","vitamin","mineral","cooking","flavor","taste","portion"],
  Sleep:         ["sleep","rest","tired","insomnia","circadian","nap","fatigue","bed","wake","melatonin","snore","drowsy"],
  Focus:         ["focus","concentrat","attention","deep work","flow","clarity","mindful","meditat","breath","calm","centered","aware"],
  Cooking:       ["cook","recipe","ingredient","bake","boil","saute","roast","grill","simmer","chop","kitchen","pan","oven","stove","heat"],
};

// Verbs that strongly signal an actionable, instructional piece of text.
const ACTION_VERBS = new Set([
  "use","try","add","keep","set","make","avoid","stop","start","do","take","get",
  "put","hold","move","turn","check","replace","switch","limit","reduce","increase",
  "apply","follow","combine","mix","place","cut","rinse","soak","coat","sprinkle",
  "remove","store","prepare","choose","pick","build","create","write","track","eat",
  "drink","sleep","wake","walk","run","stretch","lift","plan","schedule","measure",
]);

// ── Core entity extraction (people / places / numbers) ────────────────────────

export function parseText(text) {
  const doc = nlp(text);
  const people  = doc.people().out("array").map(s => s.trim()).filter(Boolean);
  const places  = doc.places().out("array").map(s => s.trim()).filter(Boolean);
  const numbers = doc.numbers().out("array").map(s => s.trim()).filter(Boolean);
  return { people, places, numbers };
}

// ── Noun extraction for key-concept chips ─────────────────────────────────────

export function extractNouns(text) {
  return nlp(text)
    .nouns()
    .not("#Pronoun")
    .not("#Determiner")
    .out("array")
    .map(s => s.trim().toLowerCase())
    .filter((s, i, arr) => s.length > 2 && arr.indexOf(s) === i) // unique, min 3 chars
    .slice(0, 5);
}

// ── Topic auto-suggestion ─────────────────────────────────────────────────────

export function suggestTopics(text, knownTopics = Object.keys(TOPIC_KEYWORDS)) {
  const lower = text.toLowerCase();

  const scored = knownTopics.map(topic => {
    const keywords = TOPIC_KEYWORDS[topic] || [];
    const hits = keywords.filter(kw => lower.includes(kw)).length;
    return { topic, hits };
  });

  return scored
    .filter(s => s.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .map(s => s.topic);
}

// ── Actionability score (0–1) ─────────────────────────────────────────────────

export function scoreActionability(text) {
  const doc     = nlp(text);
  const words   = text.trim().split(/\s+/);
  const wordCount = words.length;

  const firstWord = words[0].toLowerCase().replace(/[.,!?:;]/g, "");
  const startsWithAction = ACTION_VERBS.has(firstWord);

  // Verbs in base/infinitive form are a proxy for imperatives
  const verbCount = doc.verbs().out("array").length;
  const verbDensity = verbCount / Math.max(wordCount, 1);

  // Phrases that anchor actionable advice
  const actionPhrases = ["you can","you should","try ","instead of","next time",
    "the best way","works by","tip:","trick:","always ","never ","step "];
  const phraseHits = actionPhrases.filter(p => text.toLowerCase().includes(p)).length;

  let score = 0.25;
  if (startsWithAction) score += 0.30;
  if (verbDensity > 0.08) score += 0.15;
  if (verbDensity > 0.14) score += 0.10;
  score += Math.min(phraseHits * 0.05, 0.20);

  return Math.min(Math.max(score, 0), 1);
}
