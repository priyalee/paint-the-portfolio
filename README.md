# Priyalee's Studio

**A black-and-white portfolio that visitors colour in.**

Every page starts out as a line drawing in ink. Visitors pick a pigment, use the paint bucket to flood shapes with colour, brush over the hero scenery to reveal it, or roll paint across the whole screen. Small celebrations mark each finished piece. Visitors can also leave their mark on a shared community wall and take home a postcard of what they painted.

Built with **Angular 21**: standalone components, signals, zoneless change detection, and no UI framework.

---

## Contents

- [Highlights](#highlights)
- [Quick start](#quick-start)
- [Pages](#pages)
- [Editing your content (no code)](#editing-your-content-no-code)
- [Controls and shortcuts](#controls-and-shortcuts)
- [Project structure](#project-structure)
- [Backend](#backend)
- [Building and deploying](#building-and-deploying)
- [Tech stack](#tech-stack)

---

## Highlights

| | |
|---|---|
| **Paint bucket** | Click any outlined shape and it floods with colour from the point you clicked, with an ink-bleed edge. |
| **Brush reveal** | Brush over the monochrome hero scene to uncover the colour painting underneath. |
| **Whole-screen roller** | Paint the entire page background in light or dark mode. Text automatically switches between light and dark to stay readable. |
| **Mono / Colour switch** | Flip the whole site between the ink drawing and a fully coloured version with a circular sweep. |
| **Palette moods** | Six hand-picked palettes. Shuffling the palette recolours everything already painted, because fills remember a palette slot rather than a fixed colour. |
| **Paper and chalk themes** | A cream-paper light theme and a chalkboard dark theme. |
| **Paint-chip projects** | Each project is a paint-store colour chip that you can flip over. |
| **Brush-stroke timeline** | The career journey is drawn as one long brush stroke while you scroll. |
| **Celebrations** | Finishing a block shows a paint burst and a toast. Finishing the whole site triggers a bigger celebration. |
| **Postcards** | Turns what you painted into a two-sided postcard that flips over: the painting on the front; the visitor's note (up to 140 characters on 6 lines), a stamp in a colour they pick and your address on the back, on light or dark paper. They can download both sides, share them, or send the card to you. Approved postcards hang on a rack on the Contact page, where each one opens full size and turns over. |
| **Community wall** | Visitors paint one shape of a shared city mural, or throw one splash of paint, sign it, and can edit it later. Everyone sees the same wall. |
| **Colouring studio** | Free colouring pages that you can save as images. |
| **Undo / redo and saving** | Every fill can be undone and redone, and progress is kept in the visitor's browser. |
| **Works offline** | Painting keeps working without a connection. A small "You're offline" note appears under the top bar, checks again on its own and says "Back online" when the connection returns. A page change that failed while offline finishes by itself once the site can be reached. |
| **Always the latest version** | A tab opened before a new deploy reloads once to the page the visitor wanted, so it never gets stuck asking for code that no longer exists. |

---

## Quick start

Requires **Node.js 20.19+** (or 22.12+) and npm.

```bash
npm install
npx ng serve --port 4300 -o
```

Then open <http://localhost:4300>. The page reloads automatically when you save a file.

Without the backend running, the walls save to your own browser and postcards can only be downloaded. To run the backend too, see [Backend → Running it locally](#running-it-locally).

> `npm start` also works, but it uses Angular's default port 4200. Use `--port` to pick another one if 4200 is taken.

| Command | What it does |
|---|---|
| `npx ng serve --port 4300` | Development server with live reload |
| `npm run build` | Production build into `dist/port/browser` |
| `npm run watch` | Rebuilds on every change (development configuration) |
| `npm run api` | Local backend + production build on <http://localhost:8788> (run `npm run build` first) |
| `npm run check:server` | Type-check the backend code |

---

## Pages

Every navbar link is its own lazy-loaded page, so the browser only downloads a page's code when someone visits it.

| Route | Page | What visitors do there |
|---|---|---|
| `/` | Home | Brush the hero scenery into colour and browse the chapter cards |
| `/about` | About | Paint the portrait and the quick facts |
| `/skills` | Skills | A shelf of paint jars, each filled to its skill level |
| `/work` | Work | Projects as flip-able paint chips |
| `/journey` | Journey | A timeline drawn as a brush stroke |
| `/wall` | Wall | The community mural (`?view=splash` opens the splash wall) |
| `/contact` | Contact | Paint the envelope, find the links and make a postcard |
| `/studio` | Studio | Free colouring pages |

The **Previous / Next** links at the bottom of every page step through them in order.

---

## Editing your content (no code)

All personal content lives in **`public/content.json`**. The site loads it at runtime, so changing it never needs a rebuild.

### With the built-in editor

Open the hidden editor in any of three ways:

- press **Ctrl + Alt + E**
- click the faint **edit icon** at the end of the footer
- add **`?edit`** to the URL, e.g. `http://localhost:4300/?edit`

It has a tab for each part of the site: Basics, About, Skills, Projects, Journey and Links. Changes preview live and are saved as a **draft in that browser only**.

### Everything at once

1. In the editor's **Import & export** tab, click **Copy template**. This copies a short field guide plus your current content as JSON.
2. Fill in your details in any text editor.
3. Paste the result back into the tab and press **Apply**. You can also load a `.json` file instead.

The editor validates whatever it imports: missing fields fall back to defaults, and unsafe links such as `javascript:` are dropped.

### Publishing changes

On the live site, open **`/admin`**, sign in with your username and password and press **Publish to the live site** on the **Content** tab. Every visitor sees the new content straight away, with no rebuild.

Without the backend you can still click **Download content.json** and replace `public/content.json` with it. Published content from the backend always wins over that file.

---

## Controls and shortcuts

| Key | Action |
|---|---|
| `1` – `6` | Choose a pigment from the palette |
| `B` | Paint bucket |
| `R` | Roller (paint the whole screen) |
| `E` | Eraser |
| `M` | Shuffle to a new palette mood |
| `Ctrl + Z` / `Ctrl + Shift + Z` (or `Ctrl + Y`) | Undo / redo |
| `Enter` / `Space` on a focused shape | Fill it (or erase it with the eraser) |
| `Ctrl + Alt + E` | Open the content editor |
| `Esc` | Close the menu, the editor, the postcard or the postcard viewer |
| `←` / `→` | Previous / next card in the postcard viewer |

Paint shortcuts are paused while you type in a box, or while the postcard, the postcard viewer or the content editor is open.

All of these tools are also in the **paint dock** at the bottom of the screen, along with the postcard button. The theme and Mono / Colour toggles are in the navbar.

---

## Project structure

```
src/app/
├── core/        app-wide services and logic, no UI
│                paint-state, content-store, celebration, postcard,
│                chapters, palettes, mural-store, splash-store, title-strategy,
│                api (backend status + fetch helper), connection (online / offline),
│                postcard-alerts, edit-tokens, wall-limits
├── data/        content types and the built-in placeholder content
├── shared/      building blocks reused across pages
│   ├── art/         line-art definitions (scenes, portrait, mural city, splats)
│   ├── paint/       paintable and paint-block directives, flood animation, art canvas
│   ├── directives/  reveal-on-scroll, postcard source
│   └── ui/          icon, section header
├── layout/      the app shell
│                navbar, paint-dock, footer, page-nav, celebration-layer,
│                postcard-dialog, postcard-bell, connection-banner,
│                content-editor (one component per tab)
└── features/    one folder per page, each with its own components
    ├── home/      hero, brush-reveal, chapter-card
    ├── about/     portrait-card, fact-list
    ├── skills/    skill-shelf, paint-jar
    ├── work/      project-chip
    ├── journey/   brush-spine, timeline-entry
    ├── wall/      mural-board, mural-canvas, splash-board, splash-canvas,
    │              sign-form, recent-artists
    ├── contact/   envelope-art, social-links, postcard-cta, postcard-rack
    ├── studio/    artwork-picker, easel
    └── admin/     the owner's back office at /admin (postcards, walls, content)

server/          the backend: router, walls, postcards, admin (Cloudflare Pages Functions)
functions/api/   the one function file that sends every /api request to server/
migrations/      database tables and indexes (Cloudflare D1)
public/_headers  security headers Cloudflare Pages adds to every response
```

- **Import aliases:** `@core/…`, `@shared/…`, `@layout/…`, `@features/…` and `@data/…`, defined in `tsconfig.json`.
- **Icons:** [Font Awesome](https://fontawesome.com) free solid, regular and brand sets, mapped by name in `shared/ui/icon.ts`. Use them like `<app-icon name="bucket" />`. Social links pick the matching brand logo automatically.
- **Saved state:** a visitor's painting progress is kept in their own browser's `localStorage` under keys starting with `ink-pigment:`. Wall marks, postcards and published content live in the backend.

---

## Backend

The backend runs on **Cloudflare**: the site is served by **Cloudflare Pages**, the `/api` routes are **Pages Functions** (`functions/` → `server/`), and data lives in a **D1** database (SQLite). Everything fits in Cloudflare's free plan and nothing goes to sleep when traffic is low.

| What | Where it lives | Notes |
|---|---|---|
| Mural shapes | `mural_claims` table | The database allows **one painter per shape** |
| Splashes | `splashes` table | One per visitor (remembered in their browser) |
| Postcards | `postcards` table (both sides' images included) | Stay **pending** until you approve them in `/admin` |
| Site content | `content` table | Set from `/admin → Content` |

**Safety built in**

- Each mark gets a secret **edit token** that only the painter's browser keeps (the database stores a hash), so only they can edit it.
- **Rate limits** per visitor: 12 wall writes and 3 postcards per hour. Visitor IPs are only stored as salted hashes. IPv6 visitors are grouped by their /64 network, because one home or phone can switch between many addresses inside it.
- **One mark per visitor:** each browser can paint one mural shape and throw one splash. The server also caps each wall at 3 marks per network, so clearing the browser doesn't allow more, while people sharing one Wi-Fi can still each leave theirs. If you remove a mark in `/admin` (it goes to the Bin), that visitor can paint again.
- Every limit is checked in the same database statement that saves the mark, so a burst of requests sent at the same moment can't slip past it.
- **Size caps,** so spam can't fill the database: at most **200 postcards** wait for review at once (new ones are refused until you approve, reject or delete some), and the splash wall keeps at most **1,500 splashes**.
- **Admin sign-in:** `/admin` always opens on the sign-in screen; you sign in with your own username and password. The password is stored only as a salted PBKDF2 hash. Signing in gives the browser a session token kept in that tab's `sessionStorage`: reloading the page keeps you signed in, while closing the tab forgets it and leaving the admin page or choosing Sign out ends it on the server too (an unused sign-in ends after 2 hours). A new tab starts at the sign-in screen. Changing the password signs out every other device.
- **Admin lockout:**
  - After 10 wrong sign-in tries from one network, `/admin` refuses that network until its oldest wrong try is an hour old. The sign-in form shows the exact wait as a countdown and greys out the button.
  - From 5 tries left, each wrong try says how many remain. A correct sign-in clears that network's count, so earlier typos stop counting.
  - Across the whole site, 50 wrong tries an hour from all networks together pauses password sign-in for everyone (guessing from many networks gets nowhere). A password reset with the recovery key still works during that pause (and signs you in), so nobody can lock you out.
  - Every lockout is reported on the admin page's **Security** tab (a badge and a banner while unread), and the corner bell shows a shield until you open it. Networks appear only as a short tag from their salted hash, never as an address.
- Approved postcard images are cached for an hour at most, so a card you take down disappears for visitors soon after.
- Other sites can't show this site inside a frame (clickjacking protection), set in `public/_headers`.
- Every name, city and message is cleaned and length-limited on the server, using the same limits as the site (`src/app/core/wall-limits.ts`).
- Postcard images are checked to be real JPEG/PNG/WebP files and capped at 800 KB per side.
- Writes are only accepted from the site's own origin. Admin routes need a signed-in session.

### API

| Method & path | Purpose |
|---|---|
| `GET /api/health` | Lets the site know the backend is up |
| `GET /api/content` | Published content, or `204 No Content` when nothing is published yet (the site then uses `public/content.json`) |
| `GET` / `POST /api/mural`, `PATCH /api/mural/:id` | List, paint and edit mural shapes |
| `GET` / `POST /api/splashes`, `PATCH /api/splashes/:id` | List, throw and edit splashes |
| `GET` / `POST /api/postcards`, `GET /api/postcards/:id/image` and `/back` | The rack, sending a postcard, the front and back of approved cards |
| `GET /api/alerts` | Count and previews of waiting postcards, plus unread security alerts, for the owner's bell (needs the alert key) |
| `GET /api/admin/status` | Whether a login exists yet (`{ setUp }`) |
| `POST /api/admin/login` | Sign in with `{ username, password }`; returns a session token |
| `POST /api/admin/recover` | First set-up or forgotten password: `{ key, username, password }` with the recovery key; saves the new login, signs out every device and returns a session token |
| `/api/admin/…` | Account settings, postcard review, removing wall marks, publishing content (needs a session token) |

### Running it locally

```bash
cp .dev.vars.example .dev.vars   # then set your own ADMIN_KEY and IP_SALT
npm run db:migrate:local         # creates the tables in a local database
npm run build
npm run api                      # site + backend on http://localhost:8788
```

`npx ng serve --port 4300` forwards `/api` to that local backend (`proxy.conf.json`), so live reload and the backend work together. Restart `ng serve` once after adding the proxy for the first time.

### The postcard bell (owner only)

Signing in to `/admin` sets that device up for a small **bell** in the top-right corner of the site. The bell **appears when new postcards arrive** and shows how many are new. It **stays until you click it**, even across reloads. Clicking it opens `/admin` on the postcards waiting for approval, and the bell goes away until the next new postcard arrives. The site checks every minute while a tab is open, and again when you come back to the tab.

- Visitors never see it: it needs a read-only **alert key** that only `/admin` hands out. The device stores this key, never your password or sign-in.
- The alert key can only read the waiting count and previews (`GET /api/alerts`). It can't approve, delete or publish anything.
- It also rings, with a shield icon, for new **security alerts** (sign-in lockouts), and then opens `/admin` on the Security tab.
- Turn it off on a device with the **Bell on this device** switch on the admin page's **Account** tab. Changing your password (or `ADMIN_KEY`) switches it off on every device.

### The admin page

`/admin` has its own look, separate from the hand-drawn site: none of the navbar, footer or paint tools, a purple sidebar (a tab bar at the bottom on phones) and bright tiles. When the device is in dark mode it switches to a dark "Midnight" palette (navy-black, with pastel tiles). A live clock sits in the header, and everything refreshes on its own every 30 seconds and whenever you come back to the tab (or press **Updated …** to refresh now). Its tabs:

- **Overview:** counts of waiting postcards, approved postcards, wall marks and unread security alerts, plus the waiting postcards to approve straight away.
- **Postcards:** the cards waiting for review, with Approve, Reject and Delete. Rejected and deleted cards go to the Bin. Click a card's picture to see it full size and turn it over.
- **Approved:** the record of every approved card, newest approval first, with when you approved it and whether the Contact page shows it right now (the rack shows the newest 24, so older approved cards stay in the record but not on the page). Cards approved before the record existed say "date not recorded". Take down or Delete from here (both go to the Bin; a card restored from the Bin keeps its approval date). (Column: `postcards.approved_at`, from `migrations/0008_postcard_approved_at.sql`.)
- **Walls:** every mural shape and splash (filter by wall), with Remove (it goes to the Bin).
- **Bin:** rejected postcards and everything deleted from Postcards and Walls (filter: All / Postcards / Wall marks). **Restore** puts an item back where it was: a rejected card returns to Waiting, a deleted card to the list it was on, a wall mark to its wall. A mural shape can't come back if someone has painted that shape since; the Bin says so. **Delete forever** and **Empty bin** ask first. Deleted items are cleared for good after 30 days; rejected postcards stay until you restore or delete them. (Table: `bin`, from `migrations/0007_bin.sql`.)
- **Content:** publish what you edited in the site editor.
- **Security:** sign-in lockout alerts.
- **Account:** your login details (username, when the password last changed, other signed-in devices with *Sign them out*), one **Change username or password** form (needs your current password; leave the new password empty to keep it; the eye button in each password box shows what you typed), how to recover a forgotten password, and the bell switch for this device.

### Signing in to /admin

- **Everyday:** opening `/admin` shows the sign-in screen; sign in with your username and password (the eye button in each password box shows what you typed). Reloading keeps you signed in; leaving the page, choosing Sign out or closing the tab signs you out.
- **First time:** with no login yet, the sign-in screen shows **Create your login**: enter the **recovery key** (the `ADMIN_KEY` secret) and choose a username and password.
- **Forgot the password:** on the sign-in screen, choose **Forgot password?**, enter the recovery key and a new password. Every device is signed out, then you're signed in with the new password.
- **Changing them:** on the **Account** tab, with your current password. A new password signs out every other device.

The recovery key never signs you in by itself; it only lets you set a new login. Keep it somewhere safe, such as a password manager.

### Optional: email me new postcards

Create a free [Resend](https://resend.com) account and set two more secrets: `RESEND_API_KEY` and `NOTIFY_EMAIL` (your address). Each new postcard then sends you a short email. Without them, check `/admin` instead.

---

## Building and deploying

One-time setup (needs a free Cloudflare account):

```bash
npx wrangler login
# The Cloudflare project and database are named ink-pigment (the site's original name).
npx wrangler d1 create ink-pigment        # copy the printed database_id into wrangler.toml
npm run db:migrate                        # creates the tables in the live database
npx wrangler pages project create ink-pigment --production-branch main
npx wrangler pages secret put ADMIN_KEY --project-name ink-pigment   # recovery key for /admin (see below)
openssl rand -hex 32 | npx wrangler pages secret put IP_SALT --project-name ink-pigment
```

After that, **every push deploys itself** through GitHub Actions (`.github/workflows/deploy.yml`):

- a push to `main` updates the live site, and applies any new files in `migrations/` first
- pushes to other branches are **not** deployed: a preview would share the live database, so anyone could write to the real walls through the preview address
- to redeploy `main` without a new push, open **Actions → Deploy → Run workflow** on GitHub

The workflow needs one repository secret, under **Settings → Secrets and variables → Actions**: `CLOUDFLARE_API_TOKEN`, made in Cloudflare → My Profile → API Tokens → Create Token, with **Cloudflare Pages: Edit** and **D1: Edit**. The Cloudflare account id is written in the workflow itself (it isn't private); if you fork this, put yours there (`npx wrangler whoami` shows it).

You can still deploy by hand from your own machine:

```bash
npm run deploy                            # builds and uploads the site + backend
```

Cloudflare gives the site a `*.pages.dev` address; you can add your own domain in the Pages dashboard. Unknown paths fall back to `index.html` automatically, so every page route works on refresh.

Once the site is on a real domain, postcards print that address. On `localhost` they leave it out.

---

## Tech stack

- **Framework:** Angular 21 with standalone components, signals, zoneless change detection, the new control flow and lazy feature routes.
- **Rendering:** SVG line art and Canvas 2D, with no extra libraries. It covers the brush reveal, coverage checks, postcards and image export.
- **Page transitions:** the View Transitions API, used for the theme, mode and page-change transitions.
- **Styles:** SCSS with CSS custom properties. Colours are chosen with WCAG contrast checks so painted backgrounds and accents stay readable.
- **Fonts:** Fraunces, DM Sans and Caveat, from Google Fonts.
- **Icons:** Font Awesome 7 via `@fortawesome/angular-fontawesome`.
