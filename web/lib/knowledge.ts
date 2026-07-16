// Aviana Travel policy knowledge base, mirrored from
// ../knowledge_base/aviana-travel-policy.md (kept in sync by hand — see README).
// Hand-rolled TF-IDF + cosine similarity: no external embeddings API, no
// persistent storage, works fine in a stateless serverless function at this
// content scale (NFR-4/NFR-6 in the project's technical spec).

const KB_CHUNKS: string[] = [
  "Cooling-off cancellation: bookings can be cancelled free of charge up to 48 hours after purchase, regardless of travel date.",
  "Standard cancellation: 14+ days before departure gets a full refund minus a $35 service fee per traveler. 3-13 days before departure gets a 50% refund. Within 72 hours of departure, bookings are non-refundable except for documented medical emergencies.",
  "Date changes are free up to twice per booking if requested more than 7 days before departure; a $25 change fee applies after that.",
  "Loyalty program: every dollar spent earns 2 Miles. Gold tier (25,000+ Miles/year) gets free seat selection and priority check-in. Platinum tier (75,000+ Miles/year) additionally gets one free checked bag and airport lounge access.",
  "Baggage: Economy fares include one personal item and one carry-on bag (max 8kg) free. A first checked bag (max 23kg) costs $30 domestic / $45 international at booking, $60 at check-in.",
  "Travel documents: travelers are responsible for confirming their own passport, visa, and vaccination requirements — Aviana Travel does not verify these. Most countries require a passport valid 6+ months beyond the return date.",
  "Group bookings: groups of 8+ travelers on the same itinerary get a 10% discount on base fare and one complimentary seat per 20 paid seats. A $100/traveler deposit is due within 5 business days of booking.",
];

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "is", "are",
  "be", "this", "that", "with", "as", "at", "by", "it", "its", "if", "per",
  "up", "you", "your", "do", "does", "not", "gets",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function termFreq(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  return tf;
}

const docTokens = KB_CHUNKS.map(tokenize);
const docTF = docTokens.map(termFreq);

const df = new Map<string, number>();
for (const tf of docTF) {
  for (const term of tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
}
const N = KB_CHUNKS.length;
function idf(term: string): number {
  const n = df.get(term) ?? 0;
  return Math.log((N + 1) / (n + 1)) + 1;
}

function tfidfVector(tf: Map<string, number>): Map<string, number> {
  const vec = new Map<string, number>();
  for (const [term, freq] of tf) vec.set(term, freq * idf(term));
  return vec;
}

const docVectors = docTF.map(tfidfVector);

function cosineSim(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const v of a.values()) normA += v * v;
  for (const v of b.values()) normB += v * v;
  for (const [term, va] of a) {
    const vb = b.get(term);
    if (vb) dot += va * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function searchKnowledgeBase(query: string, topK = 2): string {
  if (KB_CHUNKS.length === 0) {
    return "Knowledge base is unavailable.";
  }
  const queryVec = tfidfVector(termFreq(tokenize(query)));
  const scored = docVectors.map((vec, i) => ({ score: cosineSim(queryVec, vec), i }));
  scored.sort((a, b) => b.score - a.score);
  const results = scored.filter((s) => s.score > 0).slice(0, topK).map((s) => KB_CHUNKS[s.i]);
  if (results.length === 0) return "No relevant policy found in the knowledge base.";
  return results.join("\n---\n");
}
