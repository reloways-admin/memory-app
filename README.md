# Memory App (working name)

A private, free, open-source place where a family keeps the memories of someone they love:
photos with a few words each, stories, videos, voices and whole conversations, on a timeline that
opens from years to months to days and to each memory up close. Family and friends come in with a
personal link, add what they have, comment and leave a heart. An optional AI helps: it reads
chats, suggests words, dates and the most beautiful photos, writes voices down and answers
questions about the memories, always one button at a time.

It installs on a phone like an app (add it to the home screen), speaks English, German and
Hebrew (right to left included), and runs on free hosting plans. English is the base language;
each place picks its main language on setup, and each person can switch on every page.

It is meant to be downloaded and used: one copy per person remembered, each with its own
address, invitations and data. The product's own home page is in [`site/`](site/)
(live at [memory-app-site.vercel.app](https://memory-app-site.vercel.app)).

## What it does

### Bringing the memories in

- **A few photos.** Each photo is its own memory, with its own words and date. The date is read
  from the photo itself (the camera's clock) when it holds one. Live Photos keep their moving
  seconds; videos can be kept here or stay where they are (YouTube unlisted, Vimeo, Google Drive).
- **Many at once.** Thousands of photos from a phone or a folder go to **To review**, seen only by
  whoever brought them. Step by step: upload, the AI looks (words, gentle labels, photos to see
  first), addresses, places, then your turn. Nothing is published or deleted until you decide.
  Photos already here are recognised and left out. Up to 500 photos are saved at once, in groups,
  so what was saved stays saved if something fails on the way.
- **A whole chat.** A WhatsApp or Telegram export (Telegram for Mac's HTML too). Its photos and
  videos come in on the day they were sent, with the voice messages. The AI reads the messages
  and suggests moments to keep as a conversation, the date, words and place of photos already
  here, events, places and the family's own days. All of it waits in **To review**.
- **Voices.** Record here or upload a recording; the person's own voice or someone telling
  about them. A voice can be written down (transcribed), and the words corrected.
- **From a shared Google Photos album.** Paste the album's link; its photos come in with their
  dates.
- **Stories and the wall.** A story is words only. The wall holds words without a photo: a note
  to them, a small memory, missing them. Each note also stands on the timeline, on the day it
  was written, and the newest show at the top of the home page among what was added lately.

### Looking at them

- **The timeline.** The years as big photos, then months, days, and each memory **up close**:
  arrows, a swipe or the arrow keys go to the memory before or after, a strip of photos shows
  what is around it. Days that belong together become one group: a trip, a holiday (German and
  Christian, Jewish or Muslim, as the family chooses), a birthday, an anniversary, or a day
  someone named. On a phone a photo opens as in a gallery; one tap opens it full screen to zoom
  and save.
- **On this day** and **Recently added** on the home page.
- **People and places.** Each person has a page with their memories and the people they appear
  with most; the People page draws the family as a tree. The person remembered has a card of
  their own at the top. Each person gets a close-up picture, cut from their straightest, clearest
  face (or a photo chosen by hand, for the dog too); a member without a photo of their own shows
  with it beside what they write. Two cards of one person can be merged into
  one, with everything on both. Each place has its memories and a link to Google Maps.
- **Finding someone in the photos.** "Find photos of …" on each person's page (a pet's too):
  photos are suggested from the same days, from what the AI saw in them and from the family's
  words, and you tap the ones they are in. Optionally **by face** (off until an admin turns it on,
  see Privacy): the site's own server finds the faces on each photo. Tap someone's face on a few
  photos, then answer yes or no to similar faces. Once enough were named by hand, the site can
  name by itself the faces it is very sure of, and checks those names again on every pass.
- **Who's in the photo, and the faces, as one list.** Once every face on a photo is named, names
  without a face leave its "Who's in the photo", a tap from coming back; whoever is named on a
  face joins it. A pet, or someone who asked not to be found, is never taken off for want of a
  face. Every photo with faces has a mark: ✓ confirmed, ✓ checked by the site, or ? needs a look.
- **Faces to confirm.** One place for everything about faces that waits for a yes, in three
  steps: **Who is this?** (unknown faces seen on several photos, named once), **Don't match**
  (photos whose names and faces don't agree, one face at a time) and **Marked by the site**
  (all ticked; untick the unsure ones and confirm the rest at once). A person's page opens it
  with only their photos. A face is named from one menu, the photo's names first; "Don't know
  them – leave it" stops the questions about a stranger, and can be undone. Every change can be
  taken back.
- **Slideshows.** Choose photos and stories, put them in order, change their words for the show
  if you like, and play them full screen. One button makes a slideshow from a year, a month, a
  person or a place; the AI can suggest what to add.
- **Every text in three languages.** Memories, stories, comments, notes, conversations and
  transcripts can be read in Hebrew, German or English. A text in another language is translated
  as soon as it shows, once, and kept for everyone; the original is always a tap away. A text
  its writer wrote in two languages (Hebrew, then the same in German) shows each reader their
  own part, the rest a tap away.
- **Mine.** What I added, gave a heart to or commented on, my notes, and what I hid.
- Light by default, dark on request; Live Photos play once when they open.

### Helping each other

- **Do you know more?** Anyone in the family can add a missing date or place to a memory, even one
  they didn't add. What is already there stays.
- **Help date them.** The memories without a date, one at a time, with a decade in one tap. An
  admin can ask the AI to suggest a year from the photo itself; it only asks, never changes a
  date by itself.
- **Help with the days.** The family is asked about days without a name and about events the AI
  found in chats.
- **Hearts and comments.** A heart shows who left it, never a count. Comments can be edited.
- **A weekly email** with what's new, off until an admin turns it on, with a link straight to each
  new thing. Each member gets only what they can see. Anyone can stop getting it with one link.
- **For admins, an email when something new comes in** (memories, notes, requests to join, a
  suggestion to invite someone): right away, then at most once an hour. Off in My settings.

### The selection

For families who want something modest first. An admin turns on **the selection**: a quiet page
with a few chosen photos for each year and event, everything the family wrote, and a place to
write. The AI suggests the photos (selfies, the two of them, trips; up to 6 per event and 10 per
year) with its reasons, and an admin takes or leaves each one.

While it is on, invited people see only the selection. The whole archive (**Personal**) is for
admins and whoever they let see everything; a switch at the top moves between the two. Every share
asks "For everyone" or "Personal".

### The AI (optional)

The family picks who runs it: Claude (Anthropic) or GPT (OpenAI), each with its own key; voices
are written down by OpenAI. Every call is made by a button, and its cost is shown on **Manage**.

- **Ask:** "When were we at the sea together?" It answers only from the memories, with links to
  them.
- Words for photos without words, gentle labels, an estimated year for undated photos, the
  selection's photos, ideas for a slideshow, what a chat says about its photos.
- It is told never to identify people from their faces, never to guess an illness, and never to
  invent facts.

## Who sees what

- **Nobody without signing in.** No page, photo, video, recording or answer opens for someone who
  is not a member. Files are stored privately and served one by one. Search engines are told to
  stay out.
- **Admins** see everything and run the place on **Manage**.
- **Members** see every memory that isn't hidden or kept for others, unless the selection is on
  (then only the selection, unless an admin lets them see everything).
- **Personal** (with the selection on): seen by whoever shared it, admins and whoever sees
  everything.
- **Only for certain people:** a memory kept for a few members, hidden from everyone else.
- **Hidden from the family:** "Hide from the family" on a memory keeps it without deleting it;
  only whoever added it and the admins see it (under **Mine › Hidden**), to show it again or
  delete it for good.
- **To review:** what someone brought waits there, seen only by them, until they publish it.

The same rule holds everywhere: on every page, for every file by its address, and for every
action, so no one reaches by a direct request what the pages don't show them. A test fails when an
action is added without this check.

## How people get in

There are no passwords. Three ways in, all for people the family knows:

- **A personal link.** An admin types a name (and maybe an email) on **Manage** and gets a link
  (`/join/…`) to send, for example on WhatsApp, or by email. Opening it and pressing
  **Come in** signs that device in for a year. A new link cancels the old one. The invitation
  email, and the site for them, come in the language chosen for the person. The invitation is
  linked to their card on the People page: chosen in the form, or found by any of its names
  ("Miriam" and «מרים» are one card), so nobody gets a second card.
- **A sign-in link by email**, for anyone whose address is on their member (set by an admin or
  on **My settings**): valid once, for 30 minutes.
- **Google**, when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set: a verified address
  that belongs to a member signs in.

Someone without a link can **ask to come in** on the door page (or by signing in with Google
with an unknown address). Admins see the request on **Manage**; once approved, the device
that asked comes in by itself. Blocking someone ends their links and all their devices. Only
hashes of links, tokens and devices are stored.

Members can't invite anyone themselves, but they can **suggest someone to invite** (My
settings or People): a name, an email, the invitation's language and who they are. The
suggestion waits on **Manage → Requests** with who suggested it; only when an admin approves it
does the invitation go out by email.

## See a sample first

**Online:** [memory-app-demo-eight.vercel.app](https://memory-app-demo-eight.vercel.app). Choose
who to be at the door (an admin, family who see everything, or family who see only the
selection) and look around Ruth Adler's place (made up). Nothing can be uploaded there, the AI
gives prepared answers, and every hour it goes back to how it was.

**On your computer:**

```bash
npm install
npm run demo
```

Open http://127.0.0.1:3033: a sample place for a made-up person, Ruth Adler (1938–2021),
with memories, people, places, a wall, recordings and a slideshow, in its own folder
(`data/demo`). The pictures are drawn in code (`demo/make_photos.py`); the content is in
`demo/content.ts`. In demo mode anyone who opens the app comes in without a link, and changes
are saved, so use it on your own computer, not as an open public site.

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
   - for the AI, one or both of: `ANTHROPIC_API_KEY` (Claude; `CLAUDE_MODEL`, default
     `claude-opus-5-5`) and `OPENAI_API_KEY` (GPT; `OPENAI_MODEL`, default `gpt-5.5`). With both,
     admins choose on **Manage**. Writing voices down needs `OPENAI_API_KEY`
     (`OPENAI_TRANSCRIBE_MODEL`, default `gpt-4o-transcribe`);
   - `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` (and `BREVO_SENDER_NAME`) for sign-in links,
     invitations and the weekly email (Brevo's free plan sends 300 a day);
   - `CRON_SECRET` for the weekly email: Vercel sends it with its weekly call (Sunday morning,
     `vercel.json`); an admin still turns the email on;
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` for Google sign-in: a Google Cloud OAuth client
     with the return address `https://YOUR-ADDRESS/auth/google/callback`;
   - `APP_URL`, the app's address, used in links and for Google's return;
   - `GOOGLE_MAPS_API_KEY` for real places from Google: addresses at each photo's point and the
     place search as you type (Google Cloud: enable "Places API (New)" and "Geocoding API", and
     restrict the key to them). Without it, OpenStreetMap is used (free, no key). Either way each
     place opens on Google Maps. `GEO_LOOKUP=off` turns addresses and the place search off.
5. Open the address, go through `/setup`, then invite people from **Manage**. Faces, the
   selection and the weekly email stay off until an admin turns them on.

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
- **Videos, Live Photos and voices** kept in the app take more room. A family with many of them,
  or a whole chat with its videos, needs Vercel Pro ($20 a month, Blob storage about $0.02 per
  GB a month). Videos can also stay on YouTube as links, which take no space here.
- **The AI** is billed by Anthropic or OpenAI per call: a question costs a few cents at most, a
  translation less; reading a long chat or writing down many voices costs more (a chat shows its
  cost before it is read). The admin page shows the total so far.
- **Brevo** (email) is free up to 300 emails a day.

## Privacy

- **The AI** sees only what a button sends it: the memories' words for **Ask**; small photos
  (640 px) for suggestions, dates and the selection; a chat's messages when someone has it read;
  a recording when someone has it written down (OpenAI). Without an AI key nothing leaves your
  hosting.
- **Faces** are found by your own copy of the app, on its own server (YuNet and FaceNet, open
  models in `models/faces`), never by the AI and never sent anywhere. What is kept is a list of
  numbers per face, in your own database, to suggest and recognise similar faces. It is off
  until an admin turns it on (and naming by itself is a second switch), and anyone can choose
  "Don't find me" for their person: their faces are left out and what was learned of them is
  deleted.
- **Chats** are opened in the browser. Their messages go to the AI, part by part, only when
  someone has the chat read (the cost is shown first); what is saved is only the moments, photos,
  videos and voices that person brings in.
- Video links play from their own sites (YouTube in its privacy-enhanced mode).
- To show where a photo was taken, only its camera point is sent to Google Maps (with
  `GOOGLE_MAPS_API_KEY`) or OpenStreetMap to find the address; words typed in the place box go
  there too, to find real places. Never a photo.
- Manage reads this repository's public `updates.json` to know about new versions. Nothing about
  your place is sent with it (`UPDATE_CHECK=off` turns it off).

## Built with

Next.js 16, React 19, Tailwind CSS 4, Drizzle ORM (Postgres: Neon online, PGlite locally),
Vercel Blob, exifr (camera dates), YuNet and FaceNet with `onnxruntime-node` (faces, on the
site's own server), the Anthropic and OpenAI SDKs. Font: Google Sans.

## License

MIT. See [LICENSE](LICENSE). The software is open; the memories you put in it are yours and
never part of this repository.
