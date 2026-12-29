import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  fetchGeminiDeveloperChangelog,
  parseGeminiDeveloperChangelog
} from "../scripts/sources/fetch-gemini-developer.js";

const fixture = new URL("./fixtures/gemini-changelog.html", import.meta.url);

test("Gemini API HTML maps each top-level item to a developer entry", async () => {
  const entries = parseGeminiDeveloperChangelog(await readFile(fixture, "utf8"));
  assert.deepEqual(entries.map(entry => entry.date), ["2026-07-06", "2026-06-30", "2026-06-30"]);
  const [first, preview, image] = entries;
  assert.equal(first.audience, "developer");
  assert.equal(first.title, "Developer logs support for the Interactions API is now");
  assert.equal(first.summary, "• Developer logs support for the Interactions API is now available.");
  assert.deepEqual(first.tags, ["API", "New feature"]);
  assert.equal(new URL(first.sourceUrl).hash, "#july-6-2026");
  assert.equal(preview.summary, "• Gemini Omni Flash entered public preview.");
  assert.equal(image.summary, "• Released a new image model.\n  • Optimized for low latency.\n  • Supports editing workflows.");
});

test("AI Studio Markdown keeps date anchors, categories, continuation lines and nested bullets", async () => {
  const markdown = `> ## Context
# Release notes
## July 6, 2026 {#07-06-2026}
**API updates:**
*   Added [examples](/docs/examples)
    for testing.
    *   First step
    *   Second step
*   Updated the endpoint.
## June 30 2026 {#06-30-26}
*   New model
## Resources
*   Ignore this
`;
  const calls = [];
  const items = await fetchGeminiDeveloperChangelog({ fetchImpl: async url => {
    calls.push(url);
    return new Response(markdown);
  }});
  assert.deepEqual(calls, ["https://aistudio.google.com/docs/changelog.md"]);
  assert.equal(items.length, 3);
  assert.equal(items[0].sourceUrl, "https://aistudio.google.com/docs/changelog#07-06-2026");
  assert.equal(items[0].summary, "• Added examples for testing.\n  • First step\n  • Second step");
  assert.match(items[1].title, /^API: /);
  assert.equal(items[2].date, "2026-06-30");
  assert.equal(new URL(items[2].sourceUrl).hash, "#06-30-26");
});

test("Gemini developer fallback handles older Markdown anchors after an empty app shell", async () => {
  let attempts = 0;
  const entries = await fetchGeminiDeveloperChangelog({fetchImpl: async () =>
    new Response(++attempts === 1 ? "<html></html>" : '## May 1, 2026 {% id="may-1" %}\n- New feature')
  });
  assert.equal(attempts, 2);
  assert.equal(entries[0].date, "2026-05-01");
  assert.equal(new URL(entries[0].sourceUrl).hash, "#may-1");
});

test("Gemini reports unavailable sources instead of a successful empty feed", async () => {
  await assert.rejects(
    fetchGeminiDeveloperChangelog({fetchImpl: async () => new Response("Unavailable", {status: 503})}),
    /Google: HTTP 503.*fallback mirror: HTTP 503/
  );
});
