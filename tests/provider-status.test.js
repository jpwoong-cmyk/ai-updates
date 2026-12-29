import test from "node:test";
import assert from "node:assert/strict";
import { checkCopilot, checkGrok } from "../lib/provider-status.js";

// Test the public checks against deterministic responses, including probe fallback.
function mockFetch(routes) {
  const calls = [];
  const fetch = async url => {
    calls.push(url);
    if (!routes[url]) throw new Error("Unexpected URL: " + url);
    return routes[url]();
  };
  return { fetch, calls };
}

const microsoft = "https://portal.office.com/api/servicestatus/index";
const rss = "https://status.x.ai/feed.xml";
const models = "https://api.x.ai/v1/models";

test("Copilot uses its direct health status without probing the website", async () => {
  const { fetch, calls } = mockFetch({
    [microsoft]: () => Response.json({ services: [{ name: "Microsoft Copilot", status: "Operational" }] })
  });
  const result = await checkCopilot(fetch, 1000);
  assert.equal(result.state, "operational");
  assert.equal(result.statusLabel, "Operational");
  assert.equal(result.sourceType, "microsoft-service-status-json");
  assert.deepEqual(calls, [microsoft]);
});

test("a Microsoft rollup alone cannot confirm Copilot health", async () => {
  const { fetch, calls } = mockFetch({
    [microsoft]: () => Response.json({ name: "Microsoft consumer products", status: "Operational" }),
    "https://copilot.microsoft.com/": () => new Response("OK"),
    "https://copilot.microsoft.com/c/api/user": () => new Response(null, {status: 401})
  });
  const result = await checkCopilot(fetch, 1000);
  assert.equal(result.state, "reachable");
  assert.equal(result.sourceType, "service-probe");
  assert.equal(calls.length, 3);
});

test("Copilot reports the worst affected component even when others are operational", async () => {
  const { fetch } = mockFetch({
    [microsoft]: () => Response.json({services: [
      {name: "Copilot", status: "Operational"},
      {name: "Microsoft 365 Copilot Chat", status: "Service degradation"}
    ]})
  });
  const result = await checkCopilot(fetch, 1000);
  assert.equal(result.state, "degraded");
  assert.equal(result.healthy, false);
});

test("Grok combines a clear incident feed with an authenticated API challenge", async () => {
  const { fetch, calls } = mockFetch({
    [rss]: () => new Response("<rss><channel></channel></rss>"),
    [models]: () => new Response(null, {status: 401})
  });
  const result = await checkGrok(fetch, 1000);
  assert.deepEqual(calls, [rss, models]);
  assert.equal(result.state, "operational");
  assert.equal(result.sourceType, "xai-rss+api-probe");
  assert.deepEqual(result.components.map(item => item.status), ["no-active-incident", "HTTP 401"]);
});

test("an active xAI regional disruption takes priority over API reachability", async () => {
  const { fetch, calls } = mockFetch({
    [rss]: () => new Response(`<rss><channel><item>
      <title>API disruption in us-east-1</title><description>Investigating</description>
      <link>https://status.x.ai/incidents/regional</link>
    </item></channel></rss>`)
  });
  const result = await checkGrok(fetch, 1000);
  assert.equal(result.state, "degraded");
  assert.equal(result.healthy, false);
  assert.match(result.message, /us-east-1/);
  assert.equal(result.statusUrl, "https://status.x.ai/incidents/regional");
  assert.deepEqual(calls, [rss]);
});

test("a successful HTML error page cannot be mistaken for a clear xAI feed", async () => {
  const { fetch } = mockFetch({
    [rss]: () => new Response("<html>Temporarily unavailable</html>"),
    [models]: () => new Response(null, {status: 401})
  });
  const result = await checkGrok(fetch, 1000);
  assert.equal(result.state, "reachable");
  assert.equal(result.sourceType, "service-probe");
});
