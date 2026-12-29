import * as cheerio from "cheerio";

export const ANTHROPIC_CHANGELOG_URL = "https://claude.com/changelog?product=claude";

const LEGACY_URL =
  "https://support.claude.com/en/articles/12138966-release-notes";

const DATE_PATTERN = /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?,\s+\d{4}$/i;

const MONTH_HEADING_PATTERN = /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}$/i;

const MONTHS = {
  january: "01",
  february: "02",
  march: "03",
  april: "04",
  may: "05",
  june: "06",
  july: "07",
  august: "08",
  september: "09",
  october: "10",
  november: "11",
  december: "12"
};

export async function fetchAnthropicChangelog(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  if (typeof fetchImpl !== "function") {
    throw new Error("A fetch implementation is required.");
  }

  const response = await fetchImpl(ANTHROPIC_CHANGELOG_URL, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "en-US,en;q=0.9",
      "User-Agent": "Mini-AI-Encyclopedia/1.1 (+https://vercel.com)"
    }
  });

  if (!response.ok) {
    throw new Error(`Anthropic changelog request failed with HTTP ${response.status}.`);
  }

  return parseAnthropicChangelog(await response.text());
}

export function parseAnthropicChangelog(html) {
  if (typeof html !== "string" || !html.trim()) {
    throw new Error("Anthropic changelog HTML was empty.");
  }

  const $ = cheerio.load(html);
  const posts = parseProductPosts($);
  if (posts.length) return posts;

  const articleRoot = findArticleRoot($);
  const headingNodes = findDateHeadings($, articleRoot);

  if (!headingNodes.length) {
    throw new Error(
      "No dated Claude product posts were found on the official changelog."
    );
  }

  const entriesByDate = new Map();

  headingNodes.each(function () {
    const headingNode = $(this);
    const dateText = cleanText(headingNode.attr("data-text") || headingNode.text());
    const date = normaliseDate(dateText);

    if (!date) {
      return;
    }

    const contentNodes = findReleaseContent($, articleRoot, headingNode);
    const summary = formatReleaseContent($, contentNodes);

    if (!summary) {
      return;
    }

    const title = firstWords(summary, 5);
    const entry = {
      id: `anthropic-${date}`,
      providerId: "anthropic",
      providerName: "Anthropic",
      product: "Claude",
      title,
      date,
      summary,
      tags: classifyAnthropicTags(title, summary),
      sourceUrl: buildSourceUrl(headingNode)
    };

    if (entriesByDate.has(date)) {
      const existing = entriesByDate.get(date);
      existing.summary = `${existing.summary}\n\n${summary}`;
      existing.title = firstWords(existing.summary, 5);
      existing.tags = classifyAnthropicTags(existing.title, existing.summary);
      return;
    }

    entriesByDate.set(date, entry);
  });

  const entries = Array.from(entriesByDate.values()).sort(function (first, second) {
    return second.date.localeCompare(first.date);
  });

  if (!entries.length) {
    throw new Error(
      "Anthropic date headings were found, but their release-note content could not be extracted."
    );
  }

  return entries;
}

// The visible feed only includes the first page. Read the JSON chunks supplied
// for "View more" without executing any script from the source page.
function embeddedPosts($) {
  const chunks = [];
  $("script:not([src])").each((_, script) => {
    const match = $(script).text().trim().match(/^self\.__next_f\.push\((\[1,[\s\S]*\])\);?$/);
    if (!match) return;
    try {
      const [, value] = JSON.parse(match[1]);
      if (typeof value === "string") chunks.push(value);
    } catch { /* Ignore non-JSON chunks. */ }
  });

  const posts = [];
  for (const line of chunks.join("").split("\n")) {
    if (!line.includes('"posts"')) continue;
    try {
      JSON.parse(line.slice(line.indexOf(":") + 1), (key, value) => {
        if (key === "posts" && Array.isArray(value)) {
          for (const post of value) {
            if (Array.isArray(post?.products) && post.products.some(p => p?.slug === "claude")) {
              posts.push(post);
            }
          }
        }
        return value;
      });
    } catch { /* Fall back to the rendered articles if the format changes. */ }
  }
  return posts;
}

function parseProductPosts($) {
  const entries = new Map();
  function add(slug, date, title, summary) {
    if (typeof slug !== "string" || !/^[a-z0-9_-]+$/i.test(slug) || entries.has(slug)) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
        || new Date(date).toISOString().slice(0, 10) !== date) return;
    if (typeof title !== "string" || !cleanText(title) || !summary) return;
    entries.set(slug, {
      id: `anthropic-${slug}`, providerId: "anthropic", providerName: "Anthropic",
      product: "Claude", date, title: cleanText(title), summary,
      tags: classifyAnthropicTags(title, summary),
      sourceUrl: `https://claude.com/changelog/${slug}`
    });
  }

  for (const post of embeddedPosts($)) {
    const summary = Array.isArray(post.summary)
      ? post.summary.map(block => Array.isArray(block?.children)
          ? cleanText(block.children.map(span => span?.text || "").join("")) : "")
        .filter(Boolean).join("\n\n")
      : cleanText(typeof post.summary === "string" ? post.summary : "");
    add(post.slug, post.publishedDate, post.title, summary);
  }

  // The product-filtered HTML remains useful when embedded data is unavailable.
  $("article").each((_, node) => {
    const article = $(node);
    const link = article.find("h2 a[href], h3 a[href]").first();
    const slug = link.attr("href")?.match(/^(?:https:\/\/claude\.com)?\/changelog\/([\w-]+)\/?$/)?.[1];
    const time = article.find("time").first();
    const label = article.find("span, time").map((_, el) => cleanText($(el).text()))
      .get().find(text => /^[a-z]+ \d{1,2}, \d{4}$/i.test(text));
    const date = time.attr("datetime")?.slice(0, 10) || normaliseDate(label);
    const summary = article.find("p").map((_, el) => cleanText($(el).text())).get().join("\n\n");
    add(slug, date, link.text(), summary);
  });
  return [...entries.values()].sort((a, b) => b.date.localeCompare(a.date));
}

function findArticleRoot($) {
  const selectors = [
    "[data-testid='article-body']",
    ".article__body",
    ".intercom-interblocks",
    "article"
  ];

  for (const selector of selectors) {
    const match = $(selector).first();
    if (match.length && findDateHeadings($, match).length) {
      return match;
    }
  }

  const main = $("main").first();
  return main.length ? main : $.root();
}

function findDateHeadings($, root) {
  return root.find("h2, h3, h4").filter(function () {
    const heading = $(this);
    const candidate = cleanText(heading.attr("data-text") || heading.text());
    return DATE_PATTERN.test(candidate);
  });
}

function findReleaseContent($, articleRoot, headingNode) {
  const nodes = [];
  const selectedNodes = new Set();
  const candidates = articleRoot.find("*").toArray();
  const headingIndex = candidates.indexOf(headingNode.get(0));

  if (headingIndex === -1) {
    return nodes;
  }

  for (let index = headingIndex + 1; index < candidates.length; index += 1) {
    const candidateNode = candidates[index];
    const candidate = $(candidateNode);

    if (isDescendantOf(candidateNode, headingNode.get(0))) {
      continue;
    }

    if (isDateHeading($, candidate)) {
      break;
    }

    if (hasSelectedAncestor(candidateNode, selectedNodes)) {
      continue;
    }

    if (candidate.is("script, style, nav, footer, form, button, svg, noscript")) {
      continue;
    }

    const candidateText = cleanText(candidate.attr("data-text") || candidate.text());

    // Month separators and page furniture are not part of a dated update.
    if (candidate.is("h1, h2, h3")) {
      if (MONTH_HEADING_PATTERN.test(candidateText)) {
        continue;
      }

      if (/^(related articles|table of contents|did this answer your question\??)$/i.test(candidateText)) {
        break;
      }

      continue;
    }

    // Never collect a wrapper that also contains a later date heading.
    const containsDateHeading = candidate.find("h2, h3, h4").filter(function () {
      return DATE_PATTERN.test(cleanText($(this).attr("data-text") || $(this).text()));
    }).length > 0;

    if (containsDateHeading) {
      continue;
    }

    if (candidate.is("ul, ol")) {
      if (!candidate.parents("ul, ol").length) {
        nodes.push(candidateNode);
        selectedNodes.add(candidateNode);
      }
      continue;
    }

    const className = String(candidate.attr("class") || "").toLowerCase();
    const testId = String(candidate.attr("data-testid") || "").toLowerCase();
    const isIntercomTextBlock =
      className.includes("intercom-interblocks-paragraph") ||
      className.includes("intercom-interblocks-heading") ||
      className.includes("article__body") ||
      testId.includes("paragraph") ||
      testId.includes("heading");

    const isSemanticTextBlock = candidate.is("p, h4, h5, h6, blockquote, pre");

    if ((isIntercomTextBlock || isSemanticTextBlock) && candidateText) {
      nodes.push(candidateNode);
      selectedNodes.add(candidateNode);
      continue;
    }

    // Intercom sometimes renders article lines as plain divs with inline children.
    // Capture those text blocks without depending on a provider-specific class name.
    if (candidate.is("div, section")) {
      const directText = cleanText(
        candidate
          .clone()
          .children()
          .remove()
          .end()
          .text()
      );

      const hasBlockChildren = candidate.children("div, section, p, ul, ol, h1, h2, h3, h4, h5, h6, blockquote").length > 0;

      if ((directText || !hasBlockChildren) && candidateText) {
        nodes.push(candidateNode);
        selectedNodes.add(candidateNode);
        continue;
      }
    }

    // Final fallback for title text wrapped only in strong/span elements.
    if (
      candidate.is("strong, b, span") &&
      candidateText &&
      !candidate.parents("p, li, h4, h5, h6, blockquote").length
    ) {
      nodes.push(candidateNode);
      selectedNodes.add(candidateNode);
    }
  }

  return nodes;
}

function isDescendantOf(node, ancestor) {
  let parent = node && node.parent;

  while (parent) {
    if (parent === ancestor) {
      return true;
    }
    parent = parent.parent;
  }

  return false;
}

function hasSelectedAncestor(node, selectedNodes) {
  let parent = node && node.parent;

  while (parent) {
    if (selectedNodes.has(parent)) {
      return true;
    }
    parent = parent.parent;
  }

  return false;
}

function isDateHeading($, node) {
  if (!node.is("h2, h3, h4")) {
    return false;
  }

  return DATE_PATTERN.test(cleanText(node.attr("data-text") || node.text()));
}

function formatReleaseContent($, nodes) {
  const lines = [];

  nodes.forEach(function (node) {
    const element = $(node);

    if (element.is("ul, ol")) {
      const listText = formatListAsText($, element);
      if (listText) {
        lines.push(listText);
      }
      return;
    }

    const text = cleanText(element.text());
    if (text) {
      lines.push(text);
    }
  });

  return removeConsecutiveDuplicates(lines).join("\n\n").trim();
}

function formatListAsText($, list, depth = 0) {
  const lines = [];

  list.children("li").each(function () {
    const item = $(this);
    const copy = item.clone();
    copy.children("ul, ol").remove();

    const mainText = cleanText(copy.text());
    if (mainText) {
      lines.push(`${"  ".repeat(depth)}• ${mainText}`);
    }

    item.children("ul, ol").each(function () {
      const nestedText = formatListAsText($, $(this), depth + 1);
      if (nestedText) {
        lines.push(nestedText);
      }
    });
  });

  return lines.join("\n").trim();
}

function classifyAnthropicTags(title, summary) {
  const text = `${title} ${summary}`.toLowerCase();
  const tags = [];

  if (containsAny(text, [
    "deprecated", "deprecation", "sunset", "retired", "retirement",
    "removed", "discontinued", "end of support"
  ])) {
    tags.push("Deprecated");
  }

  if (containsAny(text, [
    "pricing", "price", "billing", "cost", "plan", "subscription", "seat"
  ])) {
    tags.push("Pricing");
  }

  if (containsAny(text, [
    "fixed", "fix", "bug", "resolved", "issue", "reliability"
  ])) {
    tags.push("Fixed");
  }

  if (containsAny(text, [
    "model", "opus", "sonnet", "haiku", "context window"
  ])) {
    tags.push("Model update");
  }

  if (containsAny(text, [
    "api", "sdk", "developer", "console", "endpoint", "tool use",
    "prompt caching", "token"
  ])) {
    tags.push("API");
  }

  if (containsAny(text, [
    "launch", "launched", "introducing", "introduced", "new ",
    "now available", "available to", "added", "support for"
  ])) {
    tags.push("New feature");
  }

  if (containsAny(text, [
    "improved", "improvement", "enhanced", "expanded", "faster",
    "updated", "upgrade", "upgraded"
  ])) {
    tags.push("Improvement");
  }

  if (containsAny(text, [
    "safety", "security", "responsible", "compliance", "hipaa",
    "privacy", "protected health information"
  ])) {
    tags.push("Safety");
  }

  return tags.length ? Array.from(new Set(tags)) : ["New feature"];
}

function containsAny(text, terms) {
  return terms.some(function (term) {
    return text.includes(term);
  });
}

function firstWords(value, count) {
  return value
    .replace(/^[\s•–—-]+/gm, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, count)
    .join(" ");
}

function normaliseDate(value) {
  const match = String(value || "").match(
    /^(\w+)\s+(\d{1,2})(?:st|nd|rd|th)?,\s+(\d{4})$/i
  );

  const name = match?.[1].toLowerCase();
  const month = name?.length === 3
    ? MONTHS[Object.keys(MONTHS).find(key => key.startsWith(name))]
    : MONTHS[name];
  if (!match || !month) {
    return "";
  }

  return `${match[3]}-${month}-${String(match[2]).padStart(2, "0")}`;
}

function buildSourceUrl(headingNode) {
  const headingId = headingNode.attr("id");
  return headingId
    ? `${LEGACY_URL}#${encodeURIComponent(headingId)}`
    : LEGACY_URL;
}

function removeConsecutiveDuplicates(lines) {
  return lines.filter(function (line, index) {
    return index === 0 || line !== lines[index - 1];
  });
}

function cleanText(value) {
  return String(value || "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
