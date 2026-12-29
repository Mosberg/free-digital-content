// Node 20+. Run from any directory: node website/src/scripts/fetch-previews.mjs
import { isIP } from "node:net";
import { readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const SITE_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const MAX_PREVIEWS = 24;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const PREVIEW_CONCURRENCY = 4;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function publicHttpsUrl(value, base) {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const url = new URL(value, base);
    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !hostname.includes(".") ||
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      isIP(hostname)
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

async function readJson(name, fallback) {
  try {
    const text = await readFile(path.join(SITE_ROOT, name), "utf8");
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new Error(`${name} contains invalid JSON`, { cause: error });
    }
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

async function writeJson(name, value) {
  const destination = path.join(SITE_ROOT, name);
  const temporary = `${destination}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporary, destination);
}

async function fetchUrl(url, accept) {
  const checkedUrl = publicHttpsUrl(url);
  if (!checkedUrl) throw new Error("URL is not a public HTTPS address");

  const response = await fetch(checkedUrl, {
    signal: AbortSignal.timeout(15000),
    redirect: "follow",
    headers: {
      "user-agent":
        "FreeDigitalContentDirectory/1.0 (+https://mosberg.github.io/free-digital-content/)",
      accept,
    },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (!publicHttpsUrl(response.url))
    throw new Error("Redirected to a non-public URL");

  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
    throw new Error("Response exceeded the size limit");
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("Response had no body");

  const chunks = [];
  let totalBytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error("Response exceeded the size limit");
    }
    chunks.push(value);
  }

  const content = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    content.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { response, text: new TextDecoder().decode(content) };
}

function decodeHtml(value) {
  return value
    .replace(/&#(x?)([0-9a-f]+);/gi, (match, hex, digits) => {
      const codePoint = Number.parseInt(digits, hex ? 16 : 10);
      return Number.isFinite(codePoint) && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : match;
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
}

function attribute(source, name) {
  return source.match(
    new RegExp(`(?:^|\\s)${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, "i"),
  )?.[2];
}

function extractItemUrls(html) {
  const urls = new Set();
  for (const match of html.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li\s*>/gi)) {
    const [, attributes, body] = match;
    const classes = attribute(attributes, "class")?.split(/\s+/) ?? [];
    if (!classes.includes("item")) continue;

    const heading = body.match(/<h3\b[^>]*>([\s\S]*?)<\/h3\s*>/i)?.[1];
    const anchor = heading?.match(/<a\b([^>]*)>/i)?.[1];
    const href = attribute(anchor ?? "", "href");
    const url = publicHttpsUrl(decodeHtml(href ?? ""));
    if (url) urls.add(url.href);
  }
  return [...urls];
}

function meta(html, key) {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    if (
      [attribute(tag, "property"), attribute(tag, "name")].includes(key) &&
      attribute(tag, "content")
    ) {
      return decodeHtml(attribute(tag, "content"));
    }
  }
  return "";
}

const page = await readFile(path.join(SITE_ROOT, "index.html"), "utf8");
const urls = extractItemUrls(page).slice(0, MAX_PREVIEWS);
const previews = await readJson("src/data/previews.json", {});
if (!isRecord(previews))
  throw new Error("src/data/previews.json must contain an object");
for (const existingUrl of Object.keys(previews)) {
  if (!urls.includes(existingUrl)) delete previews[existingUrl];
}

let previewCount = 0;
const queue = [...urls];
await Promise.all(
  Array.from({ length: PREVIEW_CONCURRENCY }, async () => {
    for (let url; (url = queue.shift()); ) {
      try {
        const { response, text } = await fetchUrl(url, "text/html");
        const image = meta(text, "og:image") || meta(text, "twitter:image");
        const title =
          meta(text, "og:title") ||
          decodeHtml(
            text.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] ?? "",
          );
        const description =
          meta(text, "og:description") || meta(text, "description");
        if (/just a moment|access denied|attention required/i.test(title)) {
          throw new Error("Provider requires a browser check");
        }

        const imageUrl = publicHttpsUrl(image, response.url);
        previews[url] = {
          title: title.slice(0, 180),
          text: description.slice(0, 220),
          image: imageUrl?.href ?? "",
          checked: new Date().toISOString(),
        };
        previewCount++;
      } catch (error) {
        console.warn(`Preview skipped for ${url}: ${error.message}`);
      }
    }
  }),
);
await writeJson("src/data/previews.json", previews);
console.log(`Previews refreshed: ${previewCount} of ${urls.length}`);

const existingGiveaways = await readJson("src/data/giveaways.json", {
  checked: null,
  items: [],
});
if (!isRecord(existingGiveaways) || !Array.isArray(existingGiveaways.items)) {
  throw new Error("src/data/giveaways.json must contain an items array");
}

try {
  const { text } = await fetchUrl(
    "https://www.gamerpower.com/api/giveaways",
    "application/json",
  );
  const responseData = JSON.parse(text);
  if (!Array.isArray(responseData)) {
    throw new Error("GamerPower returned an unexpected response");
  }

  const now = Date.now();
  const items = responseData
    .filter((giveaway) => {
      if (
        !isRecord(giveaway) ||
        typeof giveaway.title !== "string" ||
        !giveaway.title.trim() ||
        String(giveaway.status).toLowerCase() !== "active" ||
        !publicHttpsUrl(giveaway.open_giveaway_url)
      ) {
        return false;
      }
      if (typeof giveaway.end_date !== "string" || !giveaway.end_date.trim()) {
        return true;
      }
      const endDate = giveaway.end_date.trim();
      const localApiTimestamp =
        /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(endDate);
      const end = Date.parse(
        localApiTimestamp ? `${endDate.replace(" ", "T")}Z` : endDate,
      );
      return !Number.isFinite(end) || end >= now;
    })
    .slice(0, 50)
    .map((giveaway) => ({
      title: giveaway.title.trim().slice(0, 180),
      image: publicHttpsUrl(giveaway.thumbnail)?.href ?? "",
      url: publicHttpsUrl(giveaway.open_giveaway_url).href,
      type: typeof giveaway.type === "string" ? giveaway.type.slice(0, 80) : "",
      platforms:
        typeof giveaway.platforms === "string"
          ? giveaway.platforms.slice(0, 120)
          : "",
      end: typeof giveaway.end_date === "string" ? giveaway.end_date : "",
      status: "Active",
    }));

  await writeJson("src/data/giveaways.json", {
    checked: new Date().toISOString(),
    items,
  });
  console.log(`Giveaways refreshed: ${items.length}`);
} catch (error) {
  console.warn(`Giveaway refresh failed; keeping saved data: ${error.message}`);
  await writeJson("src/data/giveaways.json", existingGiveaways);
}
