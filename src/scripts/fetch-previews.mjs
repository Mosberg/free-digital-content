// Node 20+. Run next to index.html: node fetch-previews.mjs
import { readFile, writeFile } from "node:fs/promises";
const page = await readFile("index.html", "utf8");
const urls = [
  ...new Set(
    [...page.matchAll(/class="item"[^>]*><h3><a href="([^"]+)"/g)].map((m) =>
      m[1].replaceAll("&amp;", "&"),
    ),
  ),
];
const load = async (f) => {
  try {
    return JSON.parse(await readFile(f, "utf8"));
  } catch {
    return {};
  }
};
const get = async (url) => {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: {
      "user-agent": "DirectoryPreviewBot/1.0",
      accept: "text/html,application/json",
    },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r;
};
const decode = (s) =>
  s
    .replace(/&#(x?)([0-9a-f]+);/gi, (m, x, n) => {
      try {
        return String.fromCodePoint(parseInt(n, x ? 16 : 10));
      } catch {
        return m;
      }
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
function meta(doc, key) {
  for (const [tag] of doc.matchAll(/<meta\s[^>]*>/gi)) {
    const attr = (n) =>
      tag.match(new RegExp(`\\s${n}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, "i"))?.[2];
    if ([attr("property"), attr("name")].includes(key) && attr("content"))
      return decode(attr("content"));
  }
}
const previews = await load("previews.json");
let ok = 0;
const queue = [...urls];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let url; (url = queue.shift()); ) {
      try {
        const r = await get(url),
          doc = await r.text();
        const image = meta(doc, "og:image") ?? meta(doc, "twitter:image");
        const title =
          meta(doc, "og:title") ??
          decode(doc.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
        const text =
          meta(doc, "og:description") ?? meta(doc, "description") ?? "";
        if (/just a moment|access denied|attention required/i.test(title))
          throw new Error("bot check");
        previews[url] = {
          title,
          text: text.slice(0, 220),
          image: image ? new URL(image, r.url).href : "",
          checked: new Date().toISOString(),
        };
        ok++;
      } catch (e) {
        console.warn("skipped", url, e.message);
      }
    }
  }),
);
await writeFile("previews.json", JSON.stringify(previews, null, 1));
console.log(`previews: ${ok} of ${urls.length}`);
try {
  const list = await (
    await get("https://www.gamerpower.com/api/giveaways")
  ).json();
  if (!Array.isArray(list)) throw new Error("unexpected response");
  const items = list.map((g) => ({
    title: g.title,
    image: g.thumbnail,
    url: g.open_giveaway_url,
    type: g.type,
    platforms: g.platforms,
    end: g.end_date,
  }));
  await writeFile(
    "giveaways.json",
    JSON.stringify({ checked: new Date().toISOString(), items }),
  );
  console.log(`giveaways: ${items.length}`);
} catch (e) {
  console.warn("giveaways kept as before:", e.message);
}
