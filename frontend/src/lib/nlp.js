import nlp from "compromise";

/**
 * Parse a tidbit body and return structured entity info.
 * Used to surface key facts inline on FeedCard.
 */
export function parseText(text) {
  const doc = nlp(text);

  const people  = doc.people().out("array").map(s => s.trim()).filter(Boolean);
  const places  = doc.places().out("array").map(s => s.trim()).filter(Boolean);
  // numbers() returns value-bearing phrases like "10 minutes", "350°F", "24 hours"
  const numbers = doc.numbers().out("array").map(s => s.trim()).filter(Boolean);

  return { people, places, numbers };
}
