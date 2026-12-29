const q = document.getElementById("q"),
  na = document.getElementById("na"),
  np = document.getElementById("np");
function filter() {
  const t = q.value.trim().toLowerCase(),
    on = t || na.checked || np.checked;
  let n = 0;
  document.querySelectorAll(".item").forEach((e) => {
    const ok =
      e.textContent.toLowerCase().includes(t) &&
      (!na.checked || e.dataset.noacc == "1") &&
      (!np.checked || e.dataset.paid == "0");
    e.hidden = !ok;
    if (ok) n++;
  });
  document.querySelectorAll("main section").forEach((s) => {
    s.querySelectorAll(":scope>:not(h2,.cards)").forEach(
      (e) => (e.hidden = !!on),
    );
    s.hidden = !!on && !s.querySelector(".item:not([hidden])");
  });
  document.getElementById("count").textContent = on
    ? n
      ? n + " listings"
      : "No matches. Try a shorter word or clear a filter."
    : "";
}
[q, na, np].forEach((e) => e.addEventListener("input", filter));

const el = (tag, text, props) =>
  Object.assign(
    document.createElement(tag),
    { textContent: text || "" },
    props,
  );
const safe = (u) => /^https?:\/\//.test(u || "");
const img = (src) =>
  el("img", "", {
    src,
    alt: "",
    loading: "lazy",
    referrerPolicy: "no-referrer",
    onerror() {
      this.remove();
    },
  });
const json = (f) =>
  fetch(f, { cache: "no-cache" }).then((r) => {
    if (!r.ok) throw 0;
    return r.json();
  });
json("previews.json")
  .then((d) => {
    document.querySelectorAll(".item").forEach((card) => {
      const v = d[card.querySelector("h3 a").getAttribute("href")];
      if (!v) return;
      const box = el("div", "", { className: "about" });
      box.append(
        el("strong", v.title),
        el("p", v.text),
        el("small", "Fetched " + new Date(v.checked).toLocaleDateString()),
      );
      card.append(box);
      if (safe(v.image)) card.prepend(img(v.image));
    });
    filter();
  })
  .catch(() => {});
json("giveaways.json")
  .then((d) => {
    const now = Date.now();
    d.items
      .filter(
        (g) =>
          safe(g.url) &&
          !(Date.parse((g.end || "").replace(" ", "T") + "Z") < now),
      )
      .forEach((g) => {
        const li = el("li", "", { className: "item-live item" }),
          h = el("h3");
        li.dataset.noacc = 0;
        li.dataset.paid = 0;
        h.append(el("a", g.title, { href: g.url, rel: "noopener" }));
        if (safe(g.image)) li.append(img(g.image));
        li.append(
          h,
          el("p", g.type + ", " + g.platforms),
          el(
            "p",
            g.end && g.end != "N/A" ? "Ends " + g.end : "No end date given",
          ),
        );
        document.querySelector("#live ul").append(li);
      });
    document.getElementById("stamp").textContent =
      "Last checked " + new Date(d.checked).toLocaleString();
    document.getElementById("live").hidden = false;
  })
  .catch(() => {});
