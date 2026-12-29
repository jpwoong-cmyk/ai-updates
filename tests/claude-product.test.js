import test from "node:test";
import assert from "node:assert/strict";
import { fetchAnthropicChangelog, parseAnthropicChangelog } from "../scripts/sources/fetch-anthropic.js";

const card = `<article data-post><div><span>Dec 2, 2026</span>
  <h2><a href="/changelog/example">Example</a></h2><p>A new feature.</p></div></article>`;

test("Claude product cards use article dates and canonical links", async () => {
  const [item] = await fetchAnthropicChangelog({ fetchImpl: async url => {
    assert.equal(url, "https://claude.com/changelog?product=claude");
    return new Response('<script>self.__next_f.push([1,broken])</script>' + card);
  }});
  assert.equal(item.date, "2026-12-02");
  assert.equal(item.sourceUrl, "https://claude.com/changelog/example");
  assert.equal(item.summary, "A new feature.");
});

test("split page data includes older releases, preserves same-day posts and excludes platform-only posts", () => {
  const sample = { slug: "example", title: "Example", publishedDate: "2026-12-02",
    summary: [{children: [{text: "First "}, {text: "part."}]}], products: [{slug:"claude"}] };
  const posts = [sample, {...sample, slug: "second"}, {...sample, slug: "older", publishedDate: "2026-10-31"},
    {...sample, slug: "platform", products: [{slug: "claude-developer-platform"}]},
    {...sample, slug: "bad", publishedDate: "2026-02-31"}];
  const data = "24:" + JSON.stringify(["$", {posts}]) + "\n";
  const chunks = [data.slice(0, 27), data.slice(27)].map(s =>
    `<script>self.__next_f.push(${JSON.stringify([1,s])})</script>`).join("");
  const items = parseAnthropicChangelog(card + chunks);
  assert.deepEqual(items.map(item => item.id), ["anthropic-example", "anthropic-second", "anthropic-older"]);
  assert.equal(items[0].summary, "First part.");
});

test("legacy support articles still work", () => {
  const [item] = parseAnthropicChangelog("<article><h2>May 10, 2026</h2><p>Product update.</p></article>");
  assert.equal(item.date, "2026-05-10");
});

test("unrecognized responses never become a false empty success", () => {
  assert.throws(() => parseAnthropicChangelog("<main>Unavailable</main>"), /No dated Claude/);
});
