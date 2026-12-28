import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { searchKnowledgeBase } from "../lib/knowledge.ts";
import { searchFlights, searchHotels } from "../lib/tools.ts";

test("mock flights are repeatable and labelled", () => {
  const first = searchFlights("London", "Paris", "2027-05-01");
  assert.equal(first, searchFlights("London", "Paris", "2027-05-01"));
  assert.match(first, /^MOCK flights/);
});

test("hotel price ceiling removes every expensive hotel", () => {
  assert.match(searchHotels("Paris", "2027-05-01", "2027-05-03", 1), /^No MOCK hotels/);
});

test("knowledge search finds the policy or says there is none", () => {
  assert.match(searchKnowledgeBase("baggage carry-on allowance", 1), /^Baggage:/);
  assert.match(searchKnowledgeBase("zzzz"), /^No relevant policy/);
});

test("web knowledge base matches the CLI's Markdown copy", () => {
  const markdown = readFileSync(new URL("../../knowledge_base/aviana-travel-policy.md", import.meta.url), "utf8");
  const expected = markdown
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim().replace(/\s+/g, " "))
    .filter((block) => block && !block.startsWith("#"));
  // A chunk always matches itself, so asking for every chunk returns the whole web copy.
  const actual = searchKnowledgeBase(expected.join(" "), 100).split("\n---\n");
  assert.deepEqual(actual.sort(), expected.sort());
});
