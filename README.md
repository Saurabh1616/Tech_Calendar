# Tech Calendar 2027

A static calendar of 2027 tech events in India and around the world: hackathons, conferences, expos and community meetups. There is no build step and no dependencies beyond a Google Fonts stylesheet.

## Features

- Browse view: poster cards with Live/Open badges, prize pools, sign-up counts and time left, sorted by popularity, deadline or date
- Closing-soon list, featured carousel and mini calendar beside the cards
- Calendar with a day panel, plus agenda and full-year views. Submission windows longer than 7 days appear on their last day so they don't fill every week
- Year view opens with a contribution graph: brighter days have more events, and clicking a day opens it in the calendar
- Dark theme by default, with a light one; animations switch off when the system asks for reduced motion
- Dropdown filters for type, status, location, city, topic, host (college or company), minimum cash prize and PPI/PPO, plus search
- **Register now** opens the sign-up form itself. If the organiser's own site takes sign-ups, that site is the main button and Unstop's form is second
- Star events (saved in the browser) and filter to starred only
- Event details with Google Calendar links, a `.ics` download per event, and a `.ics` download of every upcoming event that matches your filters
- A "dates not announced" list for big events that usually happen that month (Google I/O, re:Invent, IMC, Bengaluru Tech Summit and others)
- Shareable links: `/#mar` opens March, `/#e12` opens event `e12`
- Keyboard shortcuts: ← → change month, `/` search, `Esc` closes details

## Project layout

```
index.html          page markup
assets/styles.css   styles (dark by default, light on request)
assets/dates.js     date rules: badges, time left, which day an event sits on
assets/app.js       everything else on the page
data/events.json    hand-checked events
data/auto-events.json  events pulled in daily by the sync script
scripts/sync-events.mjs  the sync script
scripts/*.test.mjs  tests for the sync and the date rules (node --test scripts/)
.github/workflows/  the daily GitHub Action
favicon.svg         the logo, also used in the sidebar
apple-touch-icon.png  the logo for phone home screens
og.png              preview image for shared links
404.html
vercel.json         clean URLs, cache and security headers
```

## Run locally

The page loads `data/events.json` with `fetch`, so open it through a local server, not by double-clicking the file:

```bash
npx serve .
# or
python3 -m http.server 8000
```

## Deploy to Vercel

**Option 1, from GitHub (recommended):**
1. Push this folder to a GitHub repository.
2. On vercel.com, choose **Add New → Project** and import the repository.
3. Framework preset: **Other**. Leave the build command empty and the output directory as the root. Click **Deploy**.

**Option 2, from the command line:**
```bash
npm i -g vercel
vercel          # first deploy (preview)
vercel --prod   # production
```

Every push to the main branch redeploys the site.

## Automatic updates

A GitHub Action (`.github/workflows/sync-events.yml`) runs every day at 06:07 IST. It runs `scripts/sync-events.mjs`, which:

- pulls hackathons from **Unstop**, **Devpost**, **HackerEarth**, **MLH** and **Hack Club**, security contests from **CTFtime**, and conferences from the **dev.events** RSS feed
- finds the direct link: Unstop's sign-up form, or the organiser's page behind a dev.events or MLH listing
- reads each Unstop organiser's website daily: it becomes the main link if it names the event, mentions registering and never links back to Unstop
- works out the host from Unstop's own label and the organiser's name, and leaves it blank when that isn't clear
- converts prizes to rupees at fixed, rough rates (`RATES` in the script) for the prize filter
- lists an event once when two sites have it
- keeps Unstop hackathons whose registration has closed until they are over
- keeps only events that fall in 2027 and skips anything already in `data/events.json`
- writes them to `data/auto-events.json` (it never touches `events.json`)
- keeps the last good data from a source if that source is down

If anything changed, it commits the file and Vercel redeploys. Posters and logos load from Unstop's and Devpost's own servers; if one is missing the card shows the event title instead. Posters and direct links are looked up once per event, so only the first sync is slow. Hack Club asks for a credit link, which is in the footer. Auto events name their source in the details panel, and visitors can hide them with "Hand-checked only" under Type.

**One-time setup:**
1. In the GitHub repo, go to **Settings → Actions → General → Workflow permissions** and choose **Read and write permissions**. Save.
2. Go to the **Actions** tab, open **Sync events** and click **Run workflow** to fill the calendar now instead of waiting for tomorrow.
3. Optional: if Vercel doesn't redeploy after the bot's commit, create a deploy hook (Vercel → Project → Settings → Git → Deploy Hooks), then add it in GitHub as a repository secret named `VERCEL_DEPLOY_HOOK`.

Run the sync locally with `node scripts/sync-events.mjs` (Node 21+).

## Adding or editing events

Edit `data/events.json`. Dated events go in `events`:

```json
{
  "id": "e80",
  "name": "Example Hackathon 2027",
  "city": "Pune",
  "country": "India",
  "region": "in",
  "start": "2027-05-08",
  "end": "2027-05-09",
  "type": "hackathon",
  "tags": ["ai", "web"],
  "note": "24 hours, teams of 2 to 4.",
  "url": "https://example.com",
  "status": "confirmed"
}
```

- `region`: `in` (India), `intl` (outside India) or `online`
- `type`: `hackathon`, `conference`, `expo` or `community`
- `tags`: any of `ai`, `security`, `cloud`, `web`, `data`, `hardware`, `gaming`, `startup`, `research`, `opensource`, `telecom`, `fintech`, `enterprise`, `social`, `health`, `policy`, `testing`, `energy`
- `host` (optional): `college` or `company`
- `status`: `confirmed`, `unconfirmed` (from social posts) or `start` (only the start date is known)
- Keep `id` values unique and never reuse one, because people's stars are saved by id.

Events without dates go in `tba` with a `month` (1 to 12) instead of `start` and `end`. When the organiser announces dates, move the entry to `events`.

Update `updated` at the top of the file whenever you check the data.
