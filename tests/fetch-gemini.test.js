import assert from "node:assert/strict";
import test from "node:test";
import { parseGeminiChangelog } from "../scripts/sources/fetch-gemini.js";

test("Gemini product notes group titled releases by numeric date and stop at unrelated sections", () => {
  const entries = parseGeminiChangelog(`
    <main>
      <h2>2026.06.30</h2><h3>New video model</h3><p>Improved rendering.</p>
      <h2>2026-07-06</h2>
      <h3 id="audio">New audio controls</h3><p>Adjust the volume.</p>
      <h3>Privacy settings</h3><p>Check access.</p>
      <h2>Resources</h2><h3>Help</h3><p>Outside the feed.</p>
    </main>`);
  assert.deepEqual(entries.map(({date, title}) => [date, title]), [
    ["2026-07-06", "New audio controls"],
    ["2026-07-06", "Privacy settings"],
    ["2026-06-30", "New video model"]
  ]);
  assert.equal(entries[0].product, "Gemini");
  assert.equal(entries[0].summary, "Adjust the volume.");
  assert.deepEqual(entries[0].tags, ["New feature"]);
  assert.equal(entries[0].sourceUrl, "https://gemini.google/release-notes/#audio");
});

test("Gemini product notes keep the first nested bullet indented at every level", () => {
  const [entry] = parseGeminiChangelog(`
    <main><h2>2026.06.30</h2><h3>Editing</h3>
      <ul><li>Tools<ul><li>Photo<ol><li>Crop</li></ol></li><li>Video</li></ul></li></ul>
    </main>`);
  assert.equal(entry.summary, "• Tools\n  • Photo\n    • Crop\n  • Video");
});
