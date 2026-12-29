# Free Digital Content

![Free Digital Content and Free Digital Content Claimer brand artwork by Mosberg](src/assets/branding/social-card.png)

This static site complements [Free Digital Content Claimer](https://github.com/Mosberg/free-digital-content-claim).
The extension claims only eligible free offers from its supported stores; directory entries
and the live giveaway feed are read-only and do not trigger extension claims.

**Created and maintained by [Mosberg](https://github.com/Mosberg).** Discover more. Keep it free.
The [shared brand guidelines](https://github.com/Mosberg/free-digital-content-claim/blob/main/docs/brand-guidelines.md)
cover the original logo, colors, typography, and asset usage.

## Local preview

From this directory, serve the files over HTTP so the browser can load the JSON data:

```powershell
python -m http.server 8000
```

Open `http://localhost:8000/`. The page works without generated preview metadata; giveaway
and preview data are stored in `src/data/giveaways.json` and `src/data/previews.json`.

## Refresh data

Requires Node.js 20 or newer. The script resolves its paths relative to itself and can be
started from any working directory:

```powershell
node src/scripts/fetch-previews.mjs
```

It reads up to 24 HTTPS listing pages from `index.html`, with at most four requests at a
time and a 2 MiB response limit. A failed preview request keeps its previous saved entry.
It then reads the public GamerPower API, saves active offers with valid HTTPS links, and
keeps the previous feed if that request fails. No credentials or browser session data are
used.

When this folder is the root of the standalone GitHub Pages repository, the workflow in
`.github/workflows/refresh-data.yml` refreshes and commits only the two JSON data files.
This project workspace keeps the site as a `website/` subdirectory, so that workflow is
for the standalone site repository and does not run from the extension repository root.
