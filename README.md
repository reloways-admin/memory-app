# Memory App (working name)

A private, free, open-source place where a family keeps the memories of someone they love:
photos with a few words each, stories and videos, on a timeline that opens from years to months
to days. Family and friends come in with a personal link, write, comment and leave a heart. An
optional AI (Claude) answers questions about the memories and suggests words for photos.

It installs on a phone like an app (add it to the home screen), speaks English, German and
Hebrew (right to left included), and runs on free hosting plans. English is the base language;
each place picks its main language on setup, and each person can switch on **My settings**.

It is meant to be downloaded and used: one copy per person remembered, each with its own
address, invitations and data. The product's own home page is in [`site/`](site/).

## What it does

- **Timeline.** Every photo is its own memory with its own date. The date is read from the
  photo itself (the camera's clock) when it holds one. A date can be a day, a month, a year or
  "around" a year, or unknown. The home page shows the years as big photos; a year shows its
  months; a month shows its days.
- **A few words for each photo.** When you add many photos at once, each one gets its own words
  and date; who is in them and where can be set once for all.
- **People and places.** Tag people by hand (never by face recognition). Each person has a page
  with their memories and the people they appear with most. Each place has its memories and a
  map link.
- **Stories and videos.** A story is words only. A video stays where it is (YouTube unlisted,
  Vimeo or Google Drive) and plays here.
- **The wall.** Words without a photo: a note to them, a small memory, missing them. Kept
  apart from the timeline.
- **Every text in three languages.** Each memory's words, story, comment and note has a
  *Translate* link (Hebrew ⇄ German ⇄ English), and timeline pages have one button for the
  whole page. A translation is made once and kept for everyone.
- **From a shared Google Photos album.** Paste the album's link; its photos come in with their
  dates, a few at a time. (Videos: put them on YouTube unlisted and add the link.)
- **Slideshows.** Choose photos and stories, put them in order, change their words for the
  show if you like, and play them full screen (a title card, a slow zoom, a closing card).
  One button makes a slideshow from a year, a month, a person or a place.
- **On this day.** Memories from this date in earlier years.
- **Hearts and comments.** A heart shows who left it, never a count.
- **Ask (optional).** "When were we at the sea together?" The AI answers only from the memories,
  with links to them. The family picks who runs it: Claude (Anthropic) or GPT (OpenAI), each
  with its own key. Photo suggestions: words for photos without words, an estimated year for
  scanned photos without a date. Every AI call is made by a button and its cost is shown on the
  admin page.
- **Private by default.** No page, photo or API answers without a signed-in member. Photos are
  stored as private files and served only to members. Search engines are told to stay out.

## How people get in

There are no passwords. Three ways in, all for people the family knows:

- **A personal link.** An admin types a name (and maybe an email) on **Manage** and gets a link
  (`/join/…`) to send, for example on WhatsApp, or by email. Opening it and pressing
  **Come in** signs that device in for a year. A new link cancels the old one.
- **A sign-in link by email**, for anyone whose address is on their member (set by an admin or
  on **My settings**): valid once, for 30 minutes.
- **Google**, when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set: a verified address
  that belongs to a member signs in.

Someone without a link can **ask to come in** on the door page (or by signing in with Google
with an unknown address). Admins see the request on **Manage**; once approved, the device
that asked comes in by itself. Blocking someone ends their links and all their devices. Only
hashes of links, tokens and devices are stored.

## See a sample first

```bash
npm install
npm run demo
```

Open http://127.0.0.1:3033: a sample place for a made-up person, Ruth Adler (1938–2021),
with memories, people, places, a wall and a slideshow, in its own folder (`data/demo`). The
pictures are drawn in code (`demo/make_photos.py`); the content is in `demo/content.ts`.
In demo mode anyone who opens the app comes in without a link, and changes are saved, so
use it on your own computer, not as an open public site.

## Run it on your computer

Needs Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3031. Without any settings the app keeps everything in `./data`
(a local Postgres in `data/pglite`, photos in `data/media`). The first visit opens `/setup`.

Checks: `npm run check` (types, lint, tests) and `npm run build`.

## Put it online for free (GitHub + Vercel)

Each place runs its own copy of the code: a **fork** on GitHub, deployed by Vercel. A fork takes
new versions with one button ("Sync fork"), so set it up this way. (Vercel's "Deploy" button makes
a copy with no link back here, which can't take updates.)

1. **Fork** this repository (the **Fork** button at the top). The fork holds only code: the
   memories live in your database and photo store, never on GitHub.
2. In Vercel: **Add New → Project**, import the fork. Under **Environment Variables** add
   `SETUP_SECRET`: a long random text (`openssl rand -base64 32`). It opens `/setup` once, to
   create the owner. Press **Deploy**. The first build stops because there is no database yet.
3. In the project's **Storage** tab add:
   - a **Neon** Postgres database (it sets `DATABASE_URL`);
   - a **Blob** store, with **private** access (it sets `BLOB_READ_WRITE_TOKEN`).

   Then **Deployments → ⋯ → Redeploy**.
4. Optional:
   - for Ask, photo suggestions and translations, one or both of: `ANTHROPIC_API_KEY`
     (Claude; `CLAUDE_MODEL`, default `claude-opus-5-5`) and `OPENAI_API_KEY` (GPT;
     `OPENAI_MODEL`, default `gpt-5.5`). With both, admins choose on **Manage**;
   - `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` (and `BREVO_SENDER_NAME`) for sign-in links and
     invitations by email (Brevo's free plan sends 300 a day);
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` for Google sign-in: a Google Cloud OAuth client
     with the return address `https://YOUR-ADDRESS/auth/google/callback`;
   - `APP_URL`, the app's address, used in links and for Google's return.
   - `GOOGLE_MAPS_API_KEY` for real places from Google: addresses at each photo's point and the
     place search as you type (Google Cloud: enable "Places API (New)" and "Geocoding API", and
     restrict the key to them). Without it, OpenStreetMap is used (free, no key). Either way each
     place opens on Google Maps. `GEO_LOOKUP=off` turns addresses and the place search off.
5. Open the address, go through `/setup`, then invite people from **Manage**.

The build applies the database migrations itself (`scripts/migrate.ts`).

### Updates

When a new version is out, **Manage** says so, lists what changed and links to your fork. There,
press **Sync fork → Update branch**. Vercel builds the new version and applies its migrations; if
the build fails, the current version stays up. If you changed the code yourself, GitHub may ask
you to settle the differences first.

Manage learns about new versions by reading this repository's public `updates.json` (every few
hours; nothing is sent). `UPDATE_CHECK=off` turns that off; `UPDATES_FROM=owner/repo` follows
another copy instead of this one.

For maintainers: a push that changes the app raises `version` in `package.json` and adds the same
version at the top of `updates.json`, with a few lines in he, de and en. A test checks they match.

### What the free plans hold

- **Vercel Blob (Hobby):** about 1 GB. Photos are shrunk in the browser before upload (2048 px,
  plus a 640 px thumbnail, about 350 KB together), so roughly 2,500–3,000 photos. The original
  files stay with you. Above the limit Vercel blocks the store for 30 days; it doesn't charge.
- **Neon (Free):** 0.5 GB of Postgres, far more than the text of a family's memories.
- **Videos and Live Photos** kept in the app take more room. A family with many of them needs
  Vercel Pro ($20 a month, Blob storage about $0.02 per GB a month). Videos can also stay on
  YouTube as links, which take no space here.
- **Claude** is billed by Anthropic per call; a question costs a few cents at most, and a
  translation less. The admin page shows the total so far.
- **Brevo** (email) is free up to 300 emails a day.

## Privacy

- Questions and the memories' words are sent to Anthropic when someone uses **Ask**; photos
  are sent (small, 640 px) only when someone presses an AI suggestion button. Without
  `ANTHROPIC_API_KEY` nothing leaves your hosting.
- The AI is told never to identify people from their faces and never to invent facts.
- Video links play from their own sites (YouTube in its privacy-enhanced mode).
- To show where a photo was taken, only its camera point is sent to Google Maps (with
  `GOOGLE_MAPS_API_KEY`) or OpenStreetMap to find the address; words typed in the place box go
  there too, to find real places. Never a photo.
- Manage reads this repository's public `updates.json` to know about new versions. Nothing about
  your place is sent with it (`UPDATE_CHECK=off` turns it off).

## Built with

Next.js 16, React 19, Tailwind CSS 4, Drizzle ORM (Postgres: Neon online, PGlite locally),
Vercel Blob, exifr (camera dates), the Anthropic SDK. Font: Google Sans.

## License

MIT. See [LICENSE](LICENSE). The software is open; the memories you put in it are yours and
never part of this repository.
