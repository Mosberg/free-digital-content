const query = document.getElementById("q");
const noAccount = document.getElementById("na");
const noPaidMembership = document.getElementById("np");
const count = document.getElementById("count");
const previewStatus = document.getElementById("preview-status");
const liveList = document.querySelector("#live ul");
const liveStatus = document.getElementById("stamp");

function filter() {
  const term = query.value.trim().toLocaleLowerCase();
  const active = Boolean(term || noAccount.checked || noPaidMembership.checked);
  let visibleCount = 0;

  document.querySelectorAll(".item").forEach((item) => {
    const matches =
      item.textContent.toLocaleLowerCase().includes(term) &&
      (!noAccount.checked || item.dataset.noacc === "1") &&
      (!noPaidMembership.checked || item.dataset.paid === "0");
    item.hidden = !matches;
    if (matches) visibleCount++;
  });

  document.querySelectorAll("main section").forEach((section) => {
    section.querySelectorAll(":scope > :not(h2, .cards)").forEach((element) => {
      element.hidden = active;
    });
    section.hidden = active && !section.querySelector(".item:not([hidden])");
  });

  count.textContent = active
    ? visibleCount
      ? `${visibleCount} ${visibleCount === 1 ? "listing" : "listings"}`
      : "No matches. Try a shorter search or clear a filter."
    : "";
}

query.addEventListener("input", filter);
noAccount.addEventListener("change", filter);
noPaidMembership.addEventListener("change", filter);

function element(tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function safeHttpsUrl(value, base) {
  if (typeof value !== "string" || !value.trim()) return "";

  try {
    const url = new URL(value, base);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !url.hostname ||
      url.hostname === "localhost" ||
      url.hostname.endsWith(".localhost") ||
      url.hostname.includes(":") ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(url.hostname)
    ) {
      return "";
    }
    return url.href;
  } catch {
    return "";
  }
}

function imageElement(value) {
  const src = safeHttpsUrl(value);
  if (!src) return null;

  const image = element("img");
  image.src = src;
  image.alt = "";
  image.loading = "lazy";
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", () => image.remove(), { once: true });
  return image;
}

async function readJson(path) {
  const response = await fetch(path, {
    cache: "no-cache",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return response.json();
}

function formatDate(value, options = { dateStyle: "medium" }) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(undefined, options).format(timestamp)
    : "";
}

async function loadPreviews() {
  try {
    const previews = await readJson("src/data/previews.json");
    if (!previews || typeof previews !== "object" || Array.isArray(previews)) {
      throw new Error("src/data/previews.json must contain an object");
    }

    document.querySelectorAll(".item").forEach((card) => {
      const sourceLink = card.querySelector("h3 a");
      const preview = sourceLink && previews[sourceLink.getAttribute("href")];
      if (!preview || typeof preview !== "object") return;

      const box = element("div");
      box.className = "about";
      if (typeof preview.title === "string" && preview.title.trim()) {
        box.append(element("strong", preview.title.trim()));
      }
      if (typeof preview.text === "string" && preview.text.trim()) {
        box.append(element("p", preview.text.trim()));
      }
      const checked = formatDate(preview.checked);
      if (checked) box.append(element("small", `Fetched ${checked}`));
      if (box.childElementCount) card.append(box);

      const image = imageElement(preview.image);
      if (image) card.prepend(image);
    });

    previewStatus.hidden = true;
  } catch (error) {
    previewStatus.textContent =
      "Optional site previews are unavailable; the curated directory still works.";
    previewStatus.hidden = false;
    console.warn("Could not load directory previews:", error);
  }
  filter();
}

function parseEndDate(value) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    /^n\/?a$/i.test(value.trim())
  ) {
    return null;
  }

  const raw = value.trim();
  const localApiTimestamp = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(
    raw,
  );
  const timestamp = Date.parse(
    localApiTimestamp ? `${raw.replace(" ", "T")}Z` : raw,
  );
  return Number.isFinite(timestamp) ? timestamp : null;
}

function formatEndDate(value) {
  const timestamp = parseEndDate(value);
  return timestamp === null
    ? ""
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(timestamp);
}

function makeGiveawayCard(giveaway) {
  const item = element("li");
  item.className = "item item-live";
  item.dataset.noacc = "unknown";
  item.dataset.paid = "unknown";

  const heading = element("h3");
  const link = element("a", giveaway.title.trim());
  link.href = safeHttpsUrl(giveaway.url);
  link.rel = "noopener noreferrer";
  heading.append(link);

  const image = imageElement(giveaway.image);
  if (image) item.append(image);
  item.append(heading);

  const details = [giveaway.type, giveaway.platforms]
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => value.trim());
  if (details.length) item.append(element("p", details.join(", ")));

  const endDate = formatEndDate(giveaway.end);
  item.append(element("p", endDate ? `Ends ${endDate}` : "No end date given"));
  return item;
}

async function loadGiveaways() {
  try {
    const data = await readJson("src/data/giveaways.json");
    if (!data || !Array.isArray(data.items)) {
      throw new Error("src/data/giveaways.json must contain an items array");
    }

    const now = Date.now();
    const activeGiveaways = data.items.filter((giveaway) => {
      if (
        !giveaway ||
        typeof giveaway.title !== "string" ||
        !giveaway.title.trim() ||
        !safeHttpsUrl(giveaway.url) ||
        (typeof giveaway.status === "string" &&
          giveaway.status.toLocaleLowerCase() !== "active")
      ) {
        return false;
      }
      const endDate = parseEndDate(giveaway.end);
      return endDate === null || endDate >= now;
    });

    liveList.replaceChildren(...activeGiveaways.map(makeGiveawayCard));
    const checked = formatDate(data.checked, {
      dateStyle: "medium",
      timeStyle: "short",
    });
    liveStatus.textContent = activeGiveaways.length
      ? `Last checked ${checked || "date unavailable"}. Offers can expire or vary by region, account, or membership.`
      : `No active offers in the latest saved data${checked ? ` (checked ${checked})` : ""}.`;
  } catch (error) {
    liveStatus.textContent =
      "The live giveaway feed is unavailable; the curated directory below is still available.";
    console.warn("Could not load the live giveaway feed:", error);
  }
  filter();
}

void Promise.all([loadPreviews(), loadGiveaways()]);
