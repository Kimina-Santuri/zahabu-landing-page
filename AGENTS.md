# AGENTS.md

Conventions and context for any coding agent working in this repo.

## What this is

Four things that share source files but are **not** deployed the same way. Read "Deployment reality" below before assuming anything runs through a Worker:

- **Landing page** — `index.html`, a single self-contained file (inline CSS/JS) for Zahabu Culture Garden. Uses the Futura font, a fixed watercolor background photo with a white wash overlay (kept light — the photo should stay prominent, not washed out), and a rotating coverflow-style menu carousel (All/Food/Drinks/Brunch tabs, autoplay, swipe, click-to-enlarge lightbox with prev/next) rendered from the menu PDFs. Layout: full-screen hero → centered About + disciplines marquee → Weekly Programming → Menus carousel → Code of conduct (two posters, click-to-enlarge in the shared lightbox) → Community photos (hidden while `COMMUNITY_ENABLED` is false) → Contact form (hidden until its email binding is live) → Visit card → footer. The fixed nav bar stays fully transparent on scroll (no background/blur, by request); its small logo fades in once you scroll past the hero. On phones the nav logo is hidden and links are centered, and "About" drops out below 440px so the links fit. With Stories added (2026-11-26) the links get tighter spacing below 400px and smaller type below 340px; measured in Chrome, they stay on one line at 320, 360, 390 and 430px with no sideways scroll, and wrap (rather than overflow) if ever needed. There is no canvas/animation on this page — it was removed by request; don't reintroduce decorative canvas effects without asking. **Icons are inline SVG** from a `<symbol>` sprite at the top of `<body>` (`<svg class="icon"><use href="#i-…"/></svg>`), never Unicode symbols: iPhones render characters like ✳ and ↗ as colour emoji.
- **Tech crew tracker** — `tracker.html`/`tracker.js`/`tracker.css`, an internal tool for logging who worked which event/date, backed by Cloudflare D1 and served by `worker.mjs` (Worker `zahabu-tech-tracker`, config `wrangler.toml`) at `tracker.zahabu.co.ke`. `viewer.html`/`viewer.js` is the read-only counterpart on `tracker-view.zahabu.co.ke`. See "Tech crew tracker" below.

- **Community photos** — visitors submit photos from `index.html`'s "Moments at Zahabu" section; staff approve them at `photos.zahabu.co.ke/admin`; approved photos show in that section. Backend is `photos-worker.mjs`, a **separate** Worker (`zahabu-photos`, config `wrangler.photos.toml`) that shares the tracker's D1 database and stores images in R2. See "Community photos" below.

- **Enquiries**: the landing page's contact form (`#contact`) and the standalone vendor page `vendors.html` both post to `photos-worker.mjs`, which saves each enquiry in D1 and emails a styled copy to info@zahabu.co.ke. Staff read and tick them off on the Messages page at `photos.zahabu.co.ke/admin/messages`. See "Contact form", "Vendor form", "Staff Messages page" and "Emails to info@" below.

- **Stories** (editorial site + newsletter, replacing Substack): public pages at `zahabu.co.ke/stories` (a Worker route on the photos Worker in front of GitHub Pages), editor for the comms team at `photos.zahabu.co.ke/admin/stories`, newsletter sent through Brevo. Code in `stories.mjs` (server), `stories.html`/`stories.js` (editor). See "Stories" below.

- **Equipment inventory**: `inventory.html`/`inventory.js` + `inventory-worker.mjs`, a **separate** Worker (`zahabu-inventory`, config `wrangler.inventory.toml`) at `inventory.zahabu.co.ke`. It tracks gear with photos, condition, last tested/maintained dates and a per-item history. It shares the tracker's D1 database and keeps photos in its own R2 bucket. See "Equipment inventory" below.

`worker.mjs` serves static assets from an embedded `ASSETS` map (including a copy of the landing page) plus the `/api/work-dates` REST endpoint. The public landing page itself is hosted on **GitHub Pages** (see below), which serves the raw files directly and never runs `worker.mjs`.

## Deployment reality

- **`zahabu.co.ke` is served by GitHub Pages** (repo: `Kimina-Santuri/zahabu-landing-page`), not the Cloudflare Worker. GitHub Pages just serves the raw repo files as static content — it never runs `build.mjs` or `worker.mjs`. This means `index.html`'s relative paths (`assets/...`, `images/...`, `fonts/...`) must resolve directly against files physically present in the repo root; nothing gets bundled/embedded for this path.
- **Three Cloudflare Workers are live**, each deployed with wrangler from this working copy (never through GitHub): `zahabu-tech-tracker` (`wrangler.toml`: tracker, viewer), `zahabu-photos` (`wrangler.photos.toml`) and `zahabu-inventory` (`wrangler.inventory.toml`). All share the `zahabu-tracker` D1 database. Always `npm run build` first; `dist/` is gitignored and plays no part in the GitHub Pages site.
- **Deploying the tracker Worker ships every file in `build.mjs`'s `paths`**, not just the tracker files. Before deploying, check that the live files match what you expect. `tracker-view.zahabu.co.ke` is public, so `curl -s https://tracker-view.zahabu.co.ke/<file> | shasum` can be compared against the local file.
- **Pushing to GitHub doesn't deploy the Workers, and deploying a Worker doesn't need a push.** Commit either way so the repo matches what's live.
- A `CNAME` file at the repo root (containing `zahabu.co.ke`) is what points the custom domain at GitHub Pages — don't delete it.
- **Push through git, not GitHub's web upload UI.** This repo and the GitHub remote once had completely unrelated commit histories because files were being dragged/pasted into GitHub directly instead of pushed from here — that caused the `assets/` folder to go missing from production (never committed locally, so never pushed) and needed a `--allow-unrelated-histories` merge to fix. Always commit and `git push origin main` from this working copy.
- **After a push, give GitHub Pages' CDN a minute or two.** Right after a deploy, some edge nodes may briefly serve stale/incomplete responses for changed assets; a hard refresh (or waiting ~a minute) clears it. Don't assume a broken image right after pushing means the deploy failed — verify with `curl -sI <url>` and check headers/byte size before concluding something's wrong.

## Weekly Programming

- Section `#programming` in `index.html` (heading "Weekly programming", nav: "Programming"), between About and Menus. Transparent over the watercolor (no panel): one single-bordered row per recurring weekly night with day, night name, and that night's logo on the right. No artist names and no "Tonight" highlight, both by request.
- Night logos are in `images/events/` (`textures`, `interlude`, `jirani`, `rnb-live`, `sundowner`). They were cut out of the weekly poster: white logo pixels keyed to alpha and recoloured to ink `#141814` (PIL, per-logo thresholds, since each sat on a different photo background). For a new or changed night, ask for the logo as a PNG/SVG rather than re-keying from a poster; the poster versions are only ~180px wide.
- Tuesday alternates between Textures and Interlude: that row uses `.week-logos` (two logos with a divider; stacked on mobile) and a muted `.week-alt` second name. `interlude.png` was colour-keyed (green text on pink) from its own poster at ~720px, so it's sharper than the others.
- **Updating:** add/remove/reorder `<li class="week-night">` rows. New logo files must also be added to `build.mjs`'s `paths`.

## Code of conduct

- **Landing page:** section `#conduct` in `index.html` (between Menus and Community), with the English and Kiswahili posters side by side. Clicking a poster opens it in the shared lightbox (`posterLightbox` provider), and the arrows switch languages. A button and a footer link go to `code-of-conduct.html`. There's deliberately no nav link: on phones the nav already hides "About" to fit.
- **Full page:** `code-of-conduct.html` is self-contained and duplicates `index.html`'s font, colour tokens and background layers, so restyle both together. Its text comes from the staff `CoC.pdf`, with the "INTERNAL USE ONLY" banner and "Last update" date removed by request. Two layout choices differ from the PDF: the 1519 hotline line is a highlighted box, and the two non-"tolerate" items from that bullet list are plain paragraphs.
- **Updating:** if the wording changes, edit `code-of-conduct.html` by hand. If the posters change, replace `images/conduct/poster-en.jpg`/`poster-sw.jpg` (re-encode around quality 80, ~1131×1600) and keep the `width`/`height` attributes in `index.html` in sync.
- **Known issue:** the English poster image has typos ("communitities", "facilitites", and a missing comma in "transphobia or the like classism"). The fix needs a corrected image from the designer; don't try to patch the JPEG.
- The source `code-of-conduct/` folder (PDF + WhatsApp originals) is deliberately left uncommitted because the PDF is marked internal. Don't `git add` it.

## Tech crew tracker

- **Crew rule:** a work date needs at least one person (a lead tech, supports, or both). Each person may appear only once, and the form drops blank support fields. `worker.mjs` enforces the same rule. One entry per date.
- **List / Calendar:** work history has a toggle, remembered per browser in `localStorage`. The month grid lives in `tracker-calendar.js`, shared by the tracker and the viewer. On the tracker, clicking an entry opens it for editing and clicking an empty day starts a new entry for that date; on the viewer it jumps to the entry in the list. The calendar sizes itself with container queries on the history panel, because that panel is narrow beside the form on desktop; on phones it shows dots plus a list of the month's entries.
- **Look:** `tracker.css` (shared with the viewer) mirrors `index.html`: same colour tokens, watercolor `.bg-photo`/`.bg-overlay` layers and glass panels, so restyle them together.
- **Access:** `tracker.zahabu.co.ke` sits behind Cloudflare Access with Zoho sign-in for any `@zahabu.co.ke` address (see "Staff sign-in"). Everyone who gets in can add, edit and delete; there is no view-only role on the tracker itself.
- **Public read-only copies:** `tracker-view.zahabu.co.ke` and the Worker's `zahabu-tech-tracker.kimina-11d.workers.dev` address have no Access app, so anyone can read work dates and crew names there (never edit: writes are host-locked in `worker.mjs`). Putting the viewer behind Access and setting `workers_dev = false` has been offered but not done.
- **Deploying:** `npm run build && npx wrangler deploy` (uses `wrangler.toml`). This Worker holds the real crew data, so never point it at other code.

## Community photos

- **Flow:** browser resizes/re-encodes each photo to JPEG (1800px full + 640px thumb) via canvas, which drops EXIF/GPS → `POST https://photos.zahabu.co.ke/api/photos` (multipart: `full_N`/`thumb_N`, `credit`, `consent=yes`, `cf-turnstile-response`) → Worker verifies Turnstile, origin, sizes, per-IP hourly limit, re-strips JPEG metadata server-side (`sanitizeJpeg`) and reads true dimensions from the SOF header → R2 (`full/<id>.jpg`, `thumb/<id>.jpg`) + D1 row with `status='pending'`.
- **Community gallery:** `gallery.html` is a standalone page (same pattern as `code-of-conduct.html`: duplicated font, tokens and background) showing every approved photo in a masonry grid with its own lightbox. It fetches `/api/photos?limit=500` (the API defaults to 60, capped at 500). The landing section links to it ("View the full gallery", shown once there's at least one photo). Its "Share your photos" button goes to `index.html#share`, which opens the share dialog.
- **Debugging uploads:** run `npx wrangler tail -c wrangler.photos.toml --format pretty --method POST`. Failed spam checks log `Turnstile not attempted` (with `hasSecret`/token length) or `Turnstile rejected` (Cloudflare's error codes). **Don't set secrets with `! npx wrangler secret put …` inside Claude Code**: that shell has no prompt, so wrangler stores an empty value and still reports success. Use the dashboard or a normal terminal.
- **Nothing is public until approved.** `/api/photos` and `/media/...` only return `approved` rows; pending images are only reachable under `/admin/media/...`.
- **Staff area is everything under `/admin`** (page, `/admin/api/...`, `/admin/media/...`) so a single Cloudflare Access application on path `admin` covers it. The Worker also verifies the `Cf-Access-Jwt-Assertion` JWT itself (signature against the team's certs, `aud`, `iss`, `exp`) and **fails closed** when `ACCESS_TEAM_DOMAIN`/`ACCESS_AUD` aren't set. `LOCAL_DEV` (set only by `preview.mjs`) bypasses this.
- **Live and working since 2026-10-12.** Uploads pass the spam check, and moderation happens at **`https://photos.zahabu.co.ke/admin`** (Zoho sign-in). "Waiting for review" lists uploads: Approve publishes to the landing section and `gallery.html` within about a minute (the public list is cached for 60s), Delete removes the photo from R2 and D1 permanently. The "Published" tab can Unpublish, which moves a photo back to pending.
- **`COMMUNITY_ENABLED` in `index.html` must be `true` for the section to show at all.** It's `true` since 2026-10-12. It depends on the `TURNSTILE_SECRET` Worker secret (`npx wrangler secret put TURNSTILE_SECRET -c wrangler.photos.toml`, value from the "Zahabu community photos" Turnstile widget); without it every upload fails the spam check. The secret was first stored empty (set via `!` in Claude Code, see "Debugging uploads") and then fixed in the dashboard under Workers & Pages → zahabu-photos → Settings → Variables and Secrets. If uploads ever fail again, check there first. `photos.zahabu.co.ke/` itself just redirects to `zahabu.co.ke/#community`, and staff review at `/admin`.
- **The landing page section stays hidden until `GET /api/photos` succeeds**, so `index.html` can be pushed to GitHub Pages before the Worker is live without showing a broken feature. The Community nav link is unhidden at the same time.
- **Config in `index.html`:** `PHOTO_API` and `TURNSTILE_SITE_KEY` constants near the community script. The production site key is the "Zahabu community photos" widget (hostname `zahabu.co.ke`, covers subdomains); locally it uses Cloudflare's always-pass test key.
- **Deploying:** `npm run build`, then `npx wrangler deploy -c wrangler.photos.toml`. Never deploy the photos code via `wrangler.toml` — that's the live tracker Worker (`zahabu-tech-tracker`) with real crew data, and it has its own routes.
- **One-time setup** (done in this order): enable R2 in the dashboard → `npx wrangler r2 bucket create zahabu-community-photos` → `npx wrangler d1 migrations apply zahabu-tracker --remote` (adds `community_photos` via `migrations/0003_community_photos.sql`; the live DB tracks applied migrations in `d1_migrations`) → create a Turnstile widget for `zahabu.co.ke` + `www.zahabu.co.ke`, put the site key in `index.html` and the secret in `npx wrangler secret put TURNSTILE_SECRET -c wrangler.photos.toml` → `npx wrangler secret put IP_SALT -c wrangler.photos.toml` (any long random string) → create a Zero Trust Access self-hosted app for `photos.zahabu.co.ke/admin` with a staff-email policy, copy its team domain and AUD tag into `wrangler.photos.toml` `[vars]` → deploy.

## Contact form

- **What:** section `#contact` ("Get in touch") in `index.html`, between Community and Visit, plus a footer link. Added 2026-10-27 at the boss's request. Fields: name, email, phone/WhatsApp (optional), reason (General enquiry / Booking / private event / Artist / performance / Press / media / Other), event date (optional), and the request itself, which **must be 25 to 100 words** (by request: first a 100-word minimum, changed to 25–100 on 2026-10-27; live word counter in the form, enforced again in the Worker as `CONTACT_MIN_WORDS`/`CONTACT_MAX_WORDS`, also in `index.html`).
- **Backend:** `POST https://photos.zahabu.co.ke/api/contact` in `photos-worker.mjs` (same Worker as community photos, so it reuses Turnstile, the origin check and the IP hashing). It validates, checks Turnstile, limits 5 messages per IP per hour, **saves the message to D1 `contact_messages` first** (`migrations/0005_contact_messages.sql`), then emails it to info@zahabu.co.ke with Reply-To set to the visitor, so staff can just hit Reply. A failed email is kept in D1 with `email_error` and the visitor is asked to try again. A hidden honeypot field (`website`) quietly drops bots.
- **The form is the only public contact route** (by request, 2026-10-27): info@zahabu.co.ke is not shown anywhere on the site, in the JSON-LD or in visitor-facing error messages. The Visit card's "Contact" links to `#contact`. Keep it that way when editing.
- **Hidden until ready:** the section and footer link only appear once `GET /api/contact` returns `{ready:true}`, i.e. once the Worker has the `CONTACT_EMAIL` binding and `CONTACT_FROM`. So `index.html` can be pushed before the email setup is done.
- **Email:** Cloudflare's `send_email` binding (`[[send_email]] CONTACT_EMAIL` in `wrangler.photos.toml`, `destination_address = "info@zahabu.co.ke"`), structured `env.CONTACT_EMAIL.send({to, from, replyTo, subject, text, html})` API (see "Emails to info@" for the HTML design). Free because it only sends to a **verified destination address**. The sender `website@mail.zahabu.co.ke` is on the `mail.zahabu.co.ke` subdomain because Email Routing needs Cloudflare MX records on the domain it sends from, and the root `zahabu.co.ke` MX must stay on Zoho. Never enable Email Routing on the root domain: it would take over Zoho's MX and break staff mail.
- **Dashboard state (2026-10-27):** Email Routing for zahabu.co.ke already existed in the account (DNS "not configured"). The subdomain `mail.zahabu.co.ke` was added under Email Routing → Settings → Subdomains (status Enabled; Cloudflare MX + SPF on `mail.`, DKIM at `cf2024-1._domainkey.zahabu.co.ke`). `info@zahabu.co.ke` was added under Destination addresses and was verified the same day. The Settings page shows the root's Zoho MX/SPF records as "Conflicting" with Delete buttons, and the root Cloudflare records as "Missing" with an "Add missing records" button: **never press either.** That's the root domain, and Zoho must keep it.
- **Live since 2026-10-27:** migration 0005 applied, Worker deployed (version `bfa846a4`), and a test from the live form was saved and accepted by Cloudflare's email service (`emailed_at` set, no error). The user confirmed on 2026-11-16 that form emails reach the info@ inbox reliably.
- **One-time setup** (all done; kept for reference): Cloudflare dashboard → zahabu.co.ke → Email → Email Routing: enable it **for the subdomain `mail.zahabu.co.ke` only** and add the records it proposes for that subdomain → Destination addresses: add `info@zahabu.co.ke` and click the link in the verification email it receives → `npx wrangler d1 migrations apply zahabu-tracker --remote` (adds `contact_messages`) → `npm run build && npx wrangler deploy -c wrangler.photos.toml` → send a test message from zahabu.co.ke and check it arrives at info@ (and not in spam).
- **Reading saved messages:** use the staff Messages page (`photos.zahabu.co.ke/admin/messages`). From the terminal: `npx wrangler d1 execute zahabu-tracker --remote --command "SELECT created_at, name, email, reason, emailed_at, email_error FROM contact_messages ORDER BY created_at DESC LIMIT 20"`.
- **Debugging:** `npx wrangler tail -c wrangler.photos.toml --format pretty --method POST` logs `Contact email failed` with Cloudflare's error code (e.g. `E_RECIPIENT_NOT_ALLOWED` = info@ not verified, `E_SENDER_DOMAIN_NOT_AVAILABLE` = Email Routing not on mail.zahabu.co.ke).
- **Preview:** `node preview.mjs` prints contact emails to the terminal instead of sending them.
- **iPhone date field:** iOS Safari draws `<input type="date">` at its own width and ignores `width:100%`, so the event date field stretched past the others on phones. Fixed 2026-10-27 with `appearance:none`, `min-width:0` and left-aligned `::-webkit-date-and-time-value`; the user checked it on their phone. Keep those rules if the form is restyled.
- **Turnstile:** the share dialog and the contact form each get their own widget through `turnstileWidget(selector)` in `index.html`; the script is only fetched when someone opens the share dialog or focuses the contact form.

## Vendor form

- **What:** `vendors.html`, a standalone page (same pattern as `code-of-conduct.html`) for vendors to get in touch. Since 2026-12-03 only two types: **Market stall** (makers, crafts, clothing, records; **Sundays only**) and **Partnership** (sponsorship, activations, collaborations; **no dates**). Food & drink stalls were removed at the user's request. Old enquiries keep their earlier types ("Food & drink stall", "Sponsor / brand partner") and nights. Built 2026-11-16. Linked from the top menu ("Vendors", added 2026-12-03), a "Vendor & partner form" button under the landing page's contact form, and the footer; in `sitemap.xml`. Emails still go to info@ (user, 2026-12-03: "for now").
- **Fields:** vendor type (cards), business/brand name, name, email, phone/WhatsApp (**required** here, unlike the general form), Instagram/TikTok/website (optional), market day (one "Sundays" checkbox, ticked by default, shown for market stalls only; the server drops any days sent with a partnership), "Does your stall need electricity?" (Yes/No/Not sure, market stalls only), description (25 to 100 words, same limits as the contact form; the placeholder changes with the vendor type), and up to 3 photos (optional). The type and night lists live in both `vendors.html` and `VENDOR_TYPES`/`VENDOR_NIGHTS` in `photos-worker.mjs`: change both, e.g. when a weekly night changes.
- **Backend:** `POST https://photos.zahabu.co.ke/api/vendors` in `photos-worker.mjs`, the same checks as the contact form (origin, Turnstile, honeypot `website`, 5 per IP per hour, saved before sending, email failure kept in `email_error`). Saved to D1 `vendor_enquiries` (`migrations/0006_vendor_enquiries.sql`) and emailed to info@ with the subject `Vendor: <type> - <business> (<name>)` and Reply-To the vendor. The page uses `GET /api/contact`'s ready flag to warn if email isn't set up.
- **Photos:** shrunk in the browser to 1600px JPEG ≤1.4 MB (drops EXIF), re-stripped server-side with `sanitizeJpeg`, stored in the community photos R2 bucket under `vendors/<id>/<n>.jpg`. They are **never public**: `/media/...` only serves approved community photos. Staff see them through the link at the bottom of each email, `photos.zahabu.co.ke/admin/vendors/<id>` (behind the existing photos Access app, so Zoho sign-in), a plain server-rendered page with the details and photos (`/admin/vendor-media/<id>/<n>.jpg`). Everything vendors typed is HTML-escaped there, and the page has a no-script CSP.
- **Reading saved enquiries:** `npx wrangler d1 execute zahabu-tracker --remote --command "SELECT created_at, vendor_type, business, name, phone, emailed_at, email_error FROM vendor_enquiries ORDER BY created_at DESC LIMIT 20"`. Easier: the staff Messages page (below).

## Staff Messages page

- **Where:** `photos.zahabu.co.ke/admin/messages` (`messages.html` + `messages.js`, bundled into `PHOTO_ASSETS` by `build.mjs`), behind the same Access app as photo review; the two pages link to each other in the header, and each vendor email's `/admin/vendors/<id>` page links back to it. Built 2026-11-16.
- **What it shows:** contact form messages and vendor enquiries in one list, newest first, from `GET /admin/api/messages?status=open|done` (up to 300 of each). Open/Done tabs with the open count, filter chips (All, Enquiries, All vendors, Food & drink, Market, Sponsors), search, and each message opens to show its details, full text and photos (fetched only when opened). Buttons: Reply by email (mailto with a "Re:" subject), WhatsApp (`wa.me`, Kenyan 07…/01… numbers turned into 2547…/2541…) and Call, plus **Mark done / Reopen** (`POST /admin/api/messages/<contact|vendor>/<id>/<done|reopen>`, same-origin only, records `done_at`/`done_by` from `migrations/0007_message_status.sql`). Messages whose email failed carry an "Email not sent" tag.
- There's no delete on purpose; ask before adding one.
- **Every email to info@ ends with a link to this page** (`messagesLink()` in `photos-worker.mjs`, added 2026-11-16), below the "Reply to this email" line. Vendor emails also keep their own `/admin/vendors/<id>` link.
- **Test emails:** `kimina@zahabu.co.ke` was added as a second verified Email Routing destination on 2026-11-16 (the live Worker's binding still only allows info@). To send example emails there, `contactEmail` and `vendorEmail` are exported from `photos-worker.mjs`: a throwaway Worker in the scratchpad imported them, had its own `send_email` binding to kimina@ and a random token, sent one of each, and was deleted (`zahabu-test-email`, 2026-11-16). Never point the live forms at kimina@.

## Emails to info@

- **Design (live 2026-11-16, approved by the user):** every contact and vendor email is sent as styled HTML plus the plain-text version. `emailHtml()` in `photos-worker.mjs` builds it: ZAHABU logo (`https://zahabu.co.ke/images/logo-wordmark.png`, alt text "ZAHABU" when images are blocked), a "New website enquiry" / "New vendor enquiry" label, the name (or business) in capitals with a type tag (green for enquiries, sand for vendors), buttons (Reply to <first name>, WhatsApp via `whatsappNumber()`, and for vendors "View N photos" → `/admin/vendors/<id>`), a details table, the message in a soft grey box, and "Open all website messages" at the bottom.
- **Rules for editing it:** tables and inline styles only (Gmail, Outlook and Zoho strip `<style>` and most layout CSS); every value a visitor typed goes through `escapeHtml` (tested in `verify.mjs`); keep the plain `text` in step with the HTML. To look at a change, render `contactEmail(...)`/`vendorEmail(...)` `.html` to a file in the scratchpad and open it in Chrome, then send examples to kimina@ (see "Test emails" above).
- **Test enquiries to the team:** see "2026-11-16: team test enquiries" for sending a full test through the real handlers to info@.

## Stories

- **What:** Zahabu's own editorial site and newsletter, built 2026-11-26 to move off Substack (started fresh: no posts or subscribers imported, all free). The comms team writes at **`comms.zahabu.co.ke`** (since 2026-11-26; `photos.zahabu.co.ke/admin/stories` redirects there). It's a second custom domain on the photos Worker and a second destination (whole host) in the same Access app "photos" (same AUD, Zoho sign-in, policy "Zahabu staff (@zahabu.co.ke)"), so any `@zahabu.co.ke` staff member can write, publish and send. On that host `/` serves the editor, `/admin/api/…` the API, and `/admin` or `/admin/messages` redirect to photos.zahabu.co.ke; the editor's Photos/Messages links point there too. `stories.zahabu.co.ke` is **not** the editor: it's Brevo's branded tracking subdomain (with `r.stories`, `img.stories`). Readers see `zahabu.co.ke/stories` (list, 20 per page, first story large) and `zahabu.co.ke/stories/<slug>`; there's also `/stories/feed.xml` (RSS) and `/stories/sitemap.xml` (listed in `robots.txt`). The landing page has a "From the garden" section (since 2026-11-26 the **newest story from each section**, one card each in section order with the section name above the title, via `/stories/api/latest?by=section`; falls back to the newest stories overall while none has a section; hidden until something is published; before Community), a footer link and (since 2026-11-26) a **Stories** nav link after Menus.
- **How it's served:** `zahabu.co.ke` is GitHub Pages behind Cloudflare's proxy, so `wrangler.photos.toml` routes only `zahabu.co.ke/stories*` (and `www.`, which redirects) to the `zahabu-photos` Worker. `photos-worker.mjs` imports `stories.mjs` (`createStories(helpers)`) and hands it `/stories…` and, after the Access check, `/admin/stories…` and `/admin/api/stor…`/`subscribers`. `build.mjs` copies `stories.mjs` next to `dist/photos/index.js`. The staff area answers only on `photos.zahabu.co.ke` (the Worker 404s other zahabu.co.ke paths that aren't `/stories`).
- **Data:** `migrations/0008_stories.sql`: `stories` (title, subtitle, author, cover, `body` JSON, draft/published, slug, newsletter send record), `story_images` (R2 `stories/<id>-1600.jpg` + `-800.jpg` in the community photos bucket, re-encoded in the browser and re-stripped with `sanitizeJpeg`; public by unguessable id at `/stories/media/…`, cached a year) and `subscribers`.
- **Story bodies are JSON blocks, never HTML.** The editor (contenteditable + `execCommand`) converts its content to blocks on save: `p`, `h2`, `h3`, `quote`, `ul`/`ol`, `img`, `embed`, `hr`, with runs of text marked bold/italic/link. `cleanBody()` in `stories.mjs` re-checks every block (http/https/mailto/relative links only, embeds only from YouTube, Vimeo, SoundCloud, Spotify, Mixcloud) and the server builds all HTML with escaping. Pasting from Google Docs/Word/WhatsApp/web goes through the same conversion. Pasting a lone YouTube/SoundCloud/… link on an empty line makes a player.
- **Players load only when tapped** (data saving), with a YouTube thumbnail; public pages have a nonce-based CSP. Story pages use the site's garden background with a **wide card of almost-clear frosted glass** (max 1120px, `rgba(255,255,255,.22)` + `blur(28px)`, by request 2026-11-26). Inside it's magazine style, **full width** since 2026-12-07 (one-column CSS grid; the card's padding is the margin at either end; title, subtitle and byline centred, body text left-aligned; a centred 740px column was tried first the same day): text across the card, while the cover, photos, galleries, photo + text and players span the card. Cards show a **blurb** (`excerpt()`: the story's opening lines from paragraphs, quotes and notes; 26 words, 60 on the big first card, which also gets a "Read the story" button); `/stories/api/latest` returns it as `excerpt`.
- **Editor behaviour:** drafts save themselves 2.5 s after typing stops; a published story only changes when someone presses **Update** (leaving with unsaved changes asks). **Two windows on the same story** (since 2026-11-26): a save from an older copy gets a 409 (with `updatedBy`/`updatedAt`) and the editor opens a dialog instead of losing work: *See their version* saves your copy as a separate draft "… (your copy)" and loads the latest; *Keep mine* resends with `force:true` (replaces theirs); *Decide later* pauses autosave until Save is pressed. Each open editor also checks for a newer save every 30 s and when the tab comes back into view: with no unsaved changes (and no mix uploading) it loads the newer version quietly; with unsaved changes it opens the dialog straight away. The team shares the info@ login, so messages can't say which person. Publish dialog shows the address and can email subscribers at the same time. Preview (`/admin/stories/<id>/preview`) shows the saved version. Delete only for drafts; published stories must be unpublished first. Slug is made from the title on first publish (unique, reserved words avoided); changing it later breaks shared links (the editor warns).
- **Read counter (staff only, since 2026-12-07):** a story page pings `POST /stories/api/read` once the story has been on screen for 10 seconds in total (time with the tab hidden doesn't count; staff previews have no ping). The Worker counts one read per visitor per story per UTC day. The visitor is a salted hash (`hashIp`) of story + day + connection + browser, kept in `story_read_seen` only until the day after; no cookies, no IPs stored. Link-preview bots, crawlers, scripts, empty user agents, other sites (403) and unpublished stories are skipped. Daily totals in `story_reads` (`migrations/0011_story_reads.sql`). In the editor (more prominent since 2026-12-07): each Published row has a big read count with "+N this week"; above the Published list three cards show reads this week, reads all time and the most-read story this week; an open published story has a "Readers" panel at the top of the side column (total and this week); counts never appear on the public site, by request. Newsletter opens are not included (Brevo has those once email is set up).
- **Newsletter (Brevo, free plan: 300 emails/day, Brevo footer):** chosen by the user 2026-11-26 after ZeptoMail was ruled out (its terms allow only transactional mail). Subscribe box on `/stories` and under each story → Turnstile + honeypot + 5 per connection per hour → confirmation email (Brevo transactional API) → `/stories/confirm?t=…` shows a **Confirm button** (a POST, so email link scanners don't confirm people) → subscriber marked confirmed in D1 and added to the Brevo list. The form gives the same answer whether or not someone is already subscribed. **Send** creates a Brevo campaign to the list and sends it now; the story's `newsletter_sent_at` is claimed first so it can never go twice, and a Brevo failure frees it for another try (error shown in the editor). **Test** sends one copy to any address via the transactional API (marked as a test, unsubscribe tag not filled). Unsubscribes, hard bounces and spam complaints come back through the Brevo webhook `https://zahabu.co.ke/stories/api/brevo-webhook`. The address is public (no secret to paste into Brevo), so each event is only a hint: the Worker looks the email up in Brevo with the API key and marks it unsubscribed only if Brevo says it's blocklisted, unsubscribed from or not on the list. Subscribers tab in the editor: counts, list, CSV download.
- **Floating sign-up on the home page** (2026-11-26): `index.html` `#news`, a dark "Newsletter" pill at the bottom right that appears after scrolling past the hero and opens a glass card (email, Turnstile loaded on focus via `turnstileWidget`, honeypot) posting to `/stories/api/subscribe`. Shown only when that endpoint says ready. After signing up it's hidden for good, and the × hides it for 30 days (`localStorage` keys `zahabu-news-done` / `zahabu-news-hidden`, wrapped in try/catch).
- **Hidden until set up:** the subscribe box, Test and Send stay hidden/disabled until `BREVO_API_KEY` (secret), `NEWSLETTER_FROM` and `BREVO_LIST_ID` (vars) are all set. Stories can be published without them.
- **Preview:** `node preview.mjs` serves `/stories` and `/admin/stories` on :5173; Brevo calls are printed and each email's HTML is saved to `/private/tmp/zahabu-brevo-<time>.html`. Tests: the "Stories" block at the end of `verify.mjs`.
- **Live since 2026-11-26** (migration 0008, photos Worker `44e9f0f8`, routes `zahabu.co.ke/stories*` and `www.`). **Email still to set up:** a Brevo account (the user creates it), Senders & Domains → authenticate `zahabu.co.ke` (adds a `brevo-code` TXT and DKIM records in Cloudflare DNS; **never touch the root MX/SPF, Zoho owns them**; DMARC is `p=quarantine`, so DKIM must pass) → add sender `stories@zahabu.co.ke` (or another address) → Contacts → Lists → new list "Zahabu Stories" (put its id in `BREVO_LIST_ID`) → SMTP & API → API key into the `BREVO_API_KEY` secret via the Cloudflare dashboard → set `BREVO_WEBHOOK_KEY` and add a marketing webhook in Brevo (events: unsubscribed, hard bounce, spam) to `https://zahabu.co.ke/stories/api/brevo-webhook/<key>` → set `NEWSLETTER_FROM`, deploy. New Brevo accounts may need Brevo to approve them before campaigns send.

## Mixes

- **What:** DJ mixes uploaded from the Stories editor and played inside stories (built 2026-11-26; the user's choices: a Mix block in stories, 128 kbps, stream only, DJ/artist, artwork, recorded date/night). Insert with **+ Insert… → Mix (audio)**; the editor's **Mixes** tab lists every uploaded mix with storage use (out of R2's free 10 GB) and deletes mixes no story uses.
- **Compression in the browser:** `mix-encoder-src.js` runs in a Web Worker. WAV (PCM 8/16/24/32-bit, float, extensible) and AIFF/AIFC (twos/sowt/fl32) are parsed in-house and read 4 MB at a time; FLAC and MP3 are decoded with `@wasm-audio-decoders/flac` 0.2.11 and `mpg123-decoder` 1.0.3; encoded with `@breezystack/lamejs` 1.2.7 (LGPL-3.0, bundled unminified) to **128 kbps MP3**. Other rates are converted: 88.2/96/176.4/192 kHz → 44.1/48 kHz by averaging, anything else → 44.1 kHz by linear interpolation. An MP3 already at ≤170 kbps uploads untouched (no second generation). Speed measured in Node: 26–75× real time; in Chrome a 10-minute, 101 MB WAV became a 9.2 MB MP3 and uploaded in about 23 s. Phones may be slow: the editor recommends a laptop.
- **Upload:** `POST /admin/api/mixes` (creates an R2 multipart upload, max 300 MB) → `PUT /admin/api/mixes/<id>/parts/<n>` (8 MB pieces, each retried up to 5 times by the editor) → `POST …/complete`. `PUT /admin/api/mixes/<id>` syncs title/artist/recorded/artwork; `DELETE` refuses while any story's body mentions the mix. Table `mixes` (`migrations/0010_mixes.sql`, applied 2026-11-26). Files: R2 bucket **`zahabu-mixes`** (binding `MIXES`, created 2026-11-26) at `mixes/<id>.mp3`.
- **Playing:** `GET/HEAD /stories/mixes/<id>.mp3` (finished uploads only; Range requests → 206, so seeking works). **The Worker parses the Range header itself** (`parseRange`: `a-b`, `a-`, `-n`; past the end → 416; multi-range → whole file) and asks R2 for `{offset, length}`; never pass `request.headers` to R2 as the range and build Content-Range from what R2 returns: in production that gave `bytes NaN-NaN/…` and nothing played (2026-11-27). The player's address carries `?v=2` so browsers don't reuse those broken replies. The Mix block renders a player with `preload="none"` (nothing downloads until play) and `controlsList="nodownload"`; page script swaps the browser controls for a site-styled play/pause + seek bar, one mix at a time. Email and RSS show a "Listen" link to `/stories/<slug>#mix-<id>`. Stream only is a UI choice: a determined listener could still save the stream.

## Equipment inventory

- **Access model:** one Cloudflare Access app covers the whole `inventory.zahabu.co.ke` host, and its policy should let in everyone who may *view*. The Worker re-verifies the JWT (it reuses `accessEmail` exported from `photos-worker.mjs`) and fails closed without `ACCESS_TEAM_DOMAIN`/`ACCESS_AUD`. Editing is allowed only for emails in the `EDITOR_EMAILS` **secret** (comma-separated; `@domain` entries allow a whole domain). It's a secret rather than a `[vars]` entry because this repo is public. Writes also need same-origin.
- **Data:** `inventory_items` (one row per item; `quantity` covers identical units like 6× SM58), `inventory_photos` (R2 `full/<id>.jpg` + `thumb/<id>.jpg`, re-encoded in the browser and metadata-stripped server-side with `sanitizeJpeg`, same as community photos), and `inventory_log`. Logging a test/maintenance/repair moves `last_tested`/`last_maintained` forward (never back) and can change the condition, which writes its own `condition` log row. Removing a log entry doesn't roll those dates back; editors fix them in the item form.
- **"Check due":** computed in the browser. An item is due when `check_every_days` is set and the newer of its last tested/maintained dates is older than that interval. Retired items are never due.
- **Build:** `build.mjs` writes the page files to `dist/inventory-assets.js`, which `inventory-worker.mjs` imports. Wrangler's `main` is `inventory-worker.mjs` itself (unlike the other two Workers), so always `npm run build` before deploying.
- **Preview:** `node preview.mjs` also serves the inventory on `http://localhost:5174/` as an editor; `INVENTORY_ROLE=viewer node preview.mjs` previews the read-only view.
- **Live setup (done 2026-10-12):** Access app `inventory` uses the reusable "Zahabu staff (@zahabu.co.ke)" policy, and `EDITOR_EMAILS` is `@zahabu.co.ke`, so every staff address can view *and* edit. To make someone view-only later, replace the secret with an explicit list of editor emails.
- **One-time setup** (already done; kept for reference): `npx wrangler r2 bucket create zahabu-inventory` → `npx wrangler d1 migrations apply zahabu-tracker --remote` (adds `migrations/0004_inventory.sql`) → create a Zero Trust Access self-hosted app for `inventory.zahabu.co.ke` with a policy for crew + viewers, then put its AUD tag in `wrangler.inventory.toml` → `npx wrangler secret put EDITOR_EMAILS -c wrangler.inventory.toml` → `npm run build && npx wrangler deploy -c wrangler.inventory.toml`.

## Staff sign-in (Cloudflare Access)

- **Team domain:** `muddy-fire-042e.cloudflareaccess.com`. Apps: `tracker` (`tracker.zahabu.co.ke`), `inventory` (`inventory.zahabu.co.ke`), `photos` (`photos.zahabu.co.ke/admin`). All three use the reusable policy "Zahabu staff (@zahabu.co.ke)". The older "Zahabu crew" policy (only `kimina@santuri.org`) is no longer attached to anything.
- **All three apps use "Sign in with Zoho" only, with instant authentication** (switched 2026-10-12). `zahabu.co.ke` mail is on Zoho, which held back Cloudflare's one-time-PIN emails, so the first code often never arrived. The login method "Zoho" is a generic OpenID Connect provider: Zoho API Console client "Zahabu Staff Login", owned by kimina@zahabu.co.ke, `.com` data-centre endpoints (`accounts.zoho.com/oauth/v2/auth`, `/token`, `/keys`), PKCE on, scopes `openid email profile`. Its client secret lives only in Cloudflare and Zoho, never in this repo.
- The one-time PIN login method still exists in the account but isn't enabled on any app. Re-enable it per app (Login methods) if someone without a Zoho account needs in.
- **Access sees each person's primary Zoho address**, which may differ from the alias they think of as theirs: kimina@zahabu.co.ke signs in as `superadmin@zahabu.co.ke`. That primary address is what shows in the inventory's history and "Updated by".
- Each Worker re-verifies the Access JWT itself and fails closed if `ACCESS_TEAM_DOMAIN`/`ACCESS_AUD` are missing (photos and inventory; the tracker relies on Access in front of it plus its host lock).

## File map

- `index.html` — landing page (markup + styles + scripts inline)
- `gallery.html` — standalone community gallery of approved photos (see "Community photos")
- `vendors.html`: standalone vendor enquiry page (see "Vendor form")
- `code-of-conduct.html` — standalone page with the full Code of Conduct text (transcribed from the staff `CoC.pdf`; edit the HTML directly when the wording changes). Linked from the landing page's conduct section and footer.
- `images/conduct/poster-en.jpg`, `poster-sw.jpg` — English/Kiswahili "Respect. Consent. Care." posters shown on the landing page (re-encoded from the designer's WhatsApp JPEGs). The source `code-of-conduct/` folder is not committed — the PDF is marked internal.
- `tracker.html`, `tracker.js`, `tracker.css` — crew tracker UI (editable, same-origin only)
- `tracker-calendar.js`: List/Calendar toggle and month grid, used by both `tracker.html` and `viewer.html`
- `viewer.html`, `viewer.js` — read-only tracker view
- `photos-worker.mjs` — community photos Worker (public submit/list/media API + contact form `/api/contact` + Access-gated `/admin`); built into `dist/photos/index.js` with `PHOTO_ASSETS` (admin page files) prepended
- `messages.html`, `messages.js`: staff Messages page, served at `photos.zahabu.co.ke/admin/messages`
- `stories.mjs`: Stories server module (public pages, feed, subscribe, Brevo, editor API), imported by `photos-worker.mjs`
- `stories.html`, `stories.js`: Stories editor, served at `comms.zahabu.co.ke`
- `mix-encoder-src.js`: the editor's in-browser mix compressor (Web Worker), bundled by `build.mjs` into `/admin/mix-encoder.js`; tested by `verify-mix.mjs`
- `admin.html`, `admin.js` — staff photo review page, served at `photos.zahabu.co.ke/admin`
- `inventory.html`, `inventory.js`: equipment inventory page (list, filters, detail, edit/log/photo forms, CSV export)
- `inventory-worker.mjs`: equipment inventory Worker (Access-gated API + media + page); `wrangler.inventory.toml` is its config
- `wrangler.photos.toml` — config for the `zahabu-photos` Worker (custom domain, D1, R2 bucket, Access vars; secrets listed in comments)
- `local-bindings.mjs` — local stand-ins for D1 (`node:sqlite`) and R2 (files in `/private/tmp/zahabu-photos-preview` and `/private/tmp/zahabu-inventory-preview`) used by `preview.mjs`/`verify.mjs`
- `worker.mjs` — Cloudflare Worker: serves static assets from an embedded `ASSETS` map and handles `/api/work-dates` (GET/PUT/DELETE) against D1
- `build.mjs` — bundles every file listed in its `paths` array as base64 into `dist/server/index.js` (prepended with `worker.mjs`'s source), plus copies `.openai/hosting.json` and `drizzle/` into `dist/.openai/`
- `db/schema.ts` — Drizzle ORM schema (single `work_dates` table)
- `drizzle.config.ts` / `drizzle/` — output of `drizzle-kit generate`; copied into the build for hosted deploys
- `migrations/`: the actual D1 migration sequence (all applied to the live database; `0009_story_sections.sql` on 2026-11-26) (`0001_initial.sql`, `0002_entry_details.sql`, `0003_community_photos.sql`, `0004_inventory.sql`; `0005_contact_messages.sql`, applied 2026-10-27; `0006_vendor_enquiries.sql`, applied 2026-11-16; `0007_message_status.sql`, applied 2026-11-16; it's ALTER TABLE, so `preview.mjs` applies it once and records it in `_local_migrations`; `0008_stories.sql`, applied 2026-11-26). Separate from `drizzle/`, which is a stale snapshot
- `verify.mjs` — sanity checks for persistence/validation logic
- `preview.mjs` — local dev servers (`http://localhost:5173` for site/tracker/photos admin, `:5174` for the inventory) using a throwaway SQLite DB in `/private/tmp/zahabu-tracker-preview.sqlite` (delete it for a fresh start); applies `drizzle/` then the `migrations/` files it needs; never touches hosted records
- `wrangler.toml` — config for the live `zahabu-tech-tracker` Worker (tracker + viewer) and its D1 binding
- `assets/` — `garden-background.jpg` (site background), `menu-food.pdf`/`menu-drinks.pdf`/`menu-brunch.pdf` (source menus), `menu-pages/*.jpg` (each PDF page pre-rendered to an image for the on-page gallery)
- `images/events/*.png` — transparent ink-coloured logos for each weekly night (Weekly Programming section)
- `images/logo-wordmark.png` — high-res (721×140) transparent ZAHABU wordmark used by `index.html`, the tracker, viewer, inventory and photos admin, tightly cropped (no padding). Extracted from the soft-masked logo image embedded in `assets/menu-food.pdf` page 2; if a sharper logo is ever needed, get an SVG from the designer rather than upscaling.
- `images/logo.png` — older low-res (180×180, padded) logo, no longer used by any page but still bundled by `build.mjs`; `images/favicon.ico`
- `favicon.ico` (repo root) and `images/favicon.ico`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`: square icon of the "Z" cut from `logo-wordmark.png`, ink on white. Google Search needs a square icon of at least 48px and looks for `/favicon.ico`; the full wordmark is unreadable at that size.
- `robots.txt`, `sitemap.xml`: for search engines. Add any new public page to the sitemap. `index.html` also has Open Graph tags and `EventVenue` JSON-LD in its `<head>`; keep the address there in sync with the Visit card. It deliberately has no `email` (contact goes through the form).
- `fonts/Futura-Regular.ttf` — the only font used site-wide
- `CNAME` — GitHub Pages custom domain config (`zahabu.co.ke`); required for the domain to keep resolving, don't delete

## Commands

```
npm install
npm run db:generate   # regenerates drizzle/ from db/schema.ts
npm run build         # runs build.mjs -> dist/server/index.js
node verify.mjs        # checks tracker, photos, contact form, vendor form, inventory and stories logic (run after npm run build)
node verify-mix.mjs    # checks the mix compressor (WAV/AIFF/FLAC/MP3 → 128 kbps MP3); FLAC_SAMPLE=path.flac adds a FLAC case
node preview.mjs        # local preview server, http://localhost:5173 (site, /tracker.html, /admin photo review) + :5174 (inventory)
```

Opening any HTML file directly (`file://`) does not provide database access — the tracker needs the Worker. Deploy commands are in each Worker's section above.

## Gotchas learned the hard way

- **Headless Chrome screenshots of `index.html` come out blank on this Mac.** The fixed background layers don't render, and the full-viewport hero fills any tall window. To check visuals, use a real browser (Claude in Chrome against `python3 -m http.server`, which serves files exactly as GitHub Pages does). `code-of-conduct.html` screenshots fine headless.
- **Headless Brave hangs on this Mac** (seen 2026-11-16 with `--screenshot`, with or without `--virtual-time-budget`; there's no Google Chrome app here). If the Claude in Chrome extension is disconnected, ask the user to reconnect it rather than fighting headless browsers.
- **A newly deployed workers.dev Worker answers "error code: 1042" for a short while.** Poll it until it returns your own response before sending anything through it.
- **`preview.mjs` caches the build in memory.** It imports `dist/server/index.js`, `dist/photos/index.js` and (via `inventory-worker.mjs`) `dist/inventory-assets.js` once at startup. Running `node build.mjs` again does *not* hot-reload it — you must kill and restart `node preview.mjs` after every rebuild, or you'll be testing stale code.
- **`drizzle/` is stale and not regenerated.** Its snapshot only has the original 4-column `work_dates`; running `npm run db:generate` would emit a migration re-adding columns that already exist live. Treat `migrations/` as the source of truth; `db/schema.ts` is kept in sync by hand for reference.
- **Every static asset must be registered in `build.mjs`.** Adding a file to `assets/` or `images/` on disk does nothing by itself — it has to be added to the `paths` array in `build.mjs` (and its extension added to the `types` MIME map if it's a new file type), or the Worker will 404 on it.
- **Don't mix `align-items:center` with unpredictable content height on a fixed-height flex container.** `.hero` used to do this; once content grew taller than the box, flexbox centered it and pushed roughly half the content above the viewport into an area that isn't reachable by scrolling. Prefer `align-items:flex-start` with `min-height` when content length can vary.
- **Background layering**: `.bg-photo` (the photo) and `.bg-overlay` (white wash, currently kept fairly light — ~0.22 to 0.6 opacity top-to-bottom — so the photo stays prominent) are both `position:fixed; inset:0`, `z-index:-2`/`-1`, so they always cover the full viewport regardless of scroll or page height — this is intentional and shouldn't need "fixing" for coverage; if it ever looks like it doesn't fit, check `background-size`/`background-position`, not the positioning scheme. If asked to make the background "more prominent," lower the overlay's opacity values rather than touching the positioning.
- **Menu PDFs are duplicated as images.** If a menu PDF (`assets/menu-*.pdf`) changes, regenerate its page images into `assets/menu-pages/` (rendered via `pypdfium2`, ~1400px wide JPEGs) and update the corresponding `<button class="slide">` entries in `index.html`'s `#carousel` to match (each has `data-menu`/`data-page`/`data-pages`/`data-pdf`, and its `<img>` needs `style="--ar:<width/height>"` — the carousel sizes slides from that aspect ratio, e.g. `1.414` landscape A4, `.71` portrait) — the PDF and the on-page gallery are not linked automatically. If a menu update arrives as an image instead of a PDF (the food menu did on 2026-10-14: a 1280×905 WhatsApp JPEG), re-encode it into `assets/menu-pages/` and also rebuild the matching PDF from it (PIL, A4 page), because the lightbox's "PDF" link opens `data-pdf` and would otherwise show the old menu. Ask for the designer's PDF when possible, since it's sharper.
- **Editing access to the tracker API is locked to specific hosts** (`tracker.zahabu.co.ke`, `localhost`, `127.0.0.1`) with same-origin + `sec-fetch-site` checks in `worker.mjs`. `viewer.html` is served instead of `index.html` at `/` when the request hostname is `tracker-view.zahabu.co.ke`; on `tracker.zahabu.co.ke` the tracker is at `/tracker.html` (`/` serves the Worker's copy of the landing page).

## 2026-11-16: vendor form

- Changed: new `vendors.html`, `POST /api/vendors` and staff page `/admin/vendors/<id>` in `photos-worker.mjs`, `migrations/0006_vendor_enquiries.sql`, links from `index.html` (contact intro + footer), `build.mjs`, `sitemap.xml`, `preview.mjs`, vendor tests in `verify.mjs`. The user confirmed the contact form's emails reach info@ reliably.
- Verified: `node verify.mjs` passes (validation, photo limits and metadata stripping, photos not public, staff page needs Access and escapes input, email failure, rate limit). In Chrome against `node preview.mjs`: a market-stall enquiry with a photo went through, the email text and the staff page with the photo looked right, and at 390px the layout stacks with no sideways scroll.
- Live 2026-11-16: migration 0006 applied to the live D1, photos Worker deployed (version `b4f01d96`), pushed (f9d261f) and zahabu.co.ke/vendors.html serves. Live checks: a POST from another origin gets 403, and the staff page redirects to Access sign-in. The user tested it from their phone on 2026-11-16: works.

## 2026-11-16: staff Messages page

- Changed: new `messages.html`/`messages.js`, messages API and routes in `photos-worker.mjs`, `migrations/0007_message_status.sql`, Photos/Messages header links in `admin.html`, `build.mjs`, `preview.mjs`, Messages tests in `verify.mjs`.
- Verified: `node verify.mjs` passes (staff-only, both forms listed newest first, photos and failed emails flagged, mark done/reopen, cross-site blocked). Served by `node preview.mjs` with sample messages; the API returned the right list.
- Looks: the user checked it in the local preview and approved it ("looks perfect"); no screenshot from here (Chrome extension disconnected, headless Brave hung).
- Live 2026-11-16: migration 0007 applied, photos Worker deployed (version `218eb691`), pushed. Unsigned requests to the page redirect to Access sign-in.

## 2026-11-16: styled emails

- Changed: `contactEmail` and `vendorEmail` in `photos-worker.mjs` now also send an `html` version (the plain `text` stays) built by `emailHtml()`: ZAHABU logo (loaded from zahabu.co.ke, alt text "ZAHABU" if images are blocked), title and type tag, buttons (Reply to <first name>, WhatsApp via `whatsappNumber()`, and for vendors "View N photos"), a details table, the message in a soft box, and "Open all website messages" at the bottom. Tables and inline styles only, because email apps strip most CSS; every visitor value goes through `escapeHtml`. Tests added in `verify.mjs` (HTML present, links, WhatsApp number, escaping).
- Verified: `node verify.mjs` passes; both examples checked in Chrome on desktop and at 375px; styled examples sent to kimina@zahabu.co.ke through a throwaway Worker (deleted afterwards).
- The user checked the examples in their inbox and approved them ("perfect"). Live 2026-11-16: photos Worker deployed (version `d40405ed`), pushed (75e26b6). Every new contact and vendor email to info@ is now styled.

## 2026-11-16: team test enquiries

- At the user's request, one test contact enquiry ("Kimina (TEST)") and one test vendor enquiry ("Kimina Test Kitchen (TEST)", 2 generated photos) were sent to info@ so the team can see the styled emails and the Messages page. Both use kimina@zahabu.co.ke as the reply address and +254 700 000000 as a placeholder phone. They went through the real handlers in `photos-worker.mjs` via a throwaway Worker (`zahabu-team-test`, deleted) using Cloudflare's always-pass Turnstile test secret, so they are saved in the live D1/R2 like real enquiries. The team can mark them done.
- How to repeat: a Worker that imports `photos-worker.mjs`'s default export, has the same DB/PHOTOS/send_email bindings plus `TURNSTILE_SECRET = 1x0000000000000000000000000000000AA`, and forwards a token-protected POST to `https://photos.zahabu.co.ke/api/contact` or `/api/vendors` with `origin: https://zahabu.co.ke`. Wait for the new workers.dev URL to answer before posting (error 1042 means it isn't ready yet), and delete the Worker afterwards.

## 2026-11-26: test enquiries closed, Stories built

- The two TEST enquiries from 2026-11-16 were marked done in the live D1 (`done_by` superadmin@zahabu.co.ke) at the user's request. 15 real contact messages remain open.
- Built Stories (see "Stories"): `stories.mjs`, `stories.html`, `stories.js`, `migrations/0008_stories.sql`; changes to `photos-worker.mjs` (import + routing), `build.mjs`, `preview.mjs`, `verify.mjs`, `wrangler.photos.toml` (routes, vars), `admin.html`/`messages.html` (Stories nav link), `index.html` (stories section, footer link), `robots.txt`.
- Verified: `node verify.mjs` passes (new Stories block: staff-only API, cross-site writes blocked, body checks and escaping, conflicts, slugs, publish/unpublish/delete rules, public pages and CSP, feed, sitemap, photo stripping, subscribe with Turnstile, double opt-in by button, rate limit, send once, Brevo failure, webhook). `wrangler deploy --dry-run` builds. In the preview, a story with a cover photo was created, published and test-emailed through the API; the page and the email HTML were rendered with Quick Look (layout fine; Quick Look doesn't load images).
- Not verified: the editor in a real browser (Chrome extension was disconnected), real Brevo sending, phones.
- Same day, at the user's request: story pages got the site's garden background and glass panels. The editor needed no new sign-in setup: it's under `photos.zahabu.co.ke/admin`, already covered by the photos Access app ("Zahabu staff (@zahabu.co.ke)", Zoho) plus the Worker's own JWT check.
- Live 2026-11-26: migration 0008 applied, photos Worker deployed (version `44e9f0f8`, with the `/stories*` routes), pushed. Live checks: `/stories`, feed, sitemap and `/stories/api/latest` answer 200 (empty list, subscribe box hidden since Brevo isn't set up); unknown story 404; `www.` redirects; `/admin/stories` and `/admin/api/stories` redirect to the Access (Zoho) sign-in; `zahabu.co.ke/admin/stories` 404; landing page, code of conduct, `/api/contact` (ready) and `/api/photos` unchanged. The user is making the Brevo account.

## 2026-11-26 (later): Brevo set up

- DNS: the user added Brevo's records in Cloudflare. Authentication records (brevo-code TXT, `brevo1`/`brevo2._domainkey` CNAMEs, existing DMARC) matched at once; the optional branding records (`stories`, `r.stories`, `img.stories` CNAMEs → `*.brand.brevosend.com`) failed because they were **Proxied**. Switched to **DNS only** (by the user), Brevo now shows zahabu.co.ke **Authenticated** and **Branded** (tracking links use `stories.zahabu.co.ke`). Brevo CNAMEs must stay DNS only. Zoho MX and SPF untouched.
- In Brevo (via Chrome): list **"Zahabu Stories" (ID 3)** created; sender **Zahabu <stories@zahabu.co.ke>** added (auto-verified because the domain is authenticated). An older sender "Zahabu Culture Garden <superadmin@zahabu.co.ke>" also exists.
- Webhook changed to a public address checked back with Brevo (no `BREVO_WEBHOOK_KEY` any more); tests updated and passing. `NEWSLETTER_FROM = stories@zahabu.co.ke` and `BREVO_LIST_ID = 3` set in `wrangler.photos.toml`; photos Worker deployed (version `3bd56f83`). Email stays off until the user puts `BREVO_API_KEY` in the dashboard.
- Same day: the user added `BREVO_API_KEY` (first as a plain variable, which the next `wrangler deploy` would have wiped; changed to a **Secret** at our request, confirmed with `wrangler secret list`). Replies now go to **comms@zahabu.co.ke** (`NEWSLETTER_REPLY_TO`, user confirmed the mailbox works); deployed (version `fa5ea904`), key survived the deploy, `/stories/api/subscribe` says ready.
- Brevo outbound webhook **"Zahabu Stories unsubscribes"** created and active (Plugins & Integrations → Webhooks → Outbound, category Marketing email): URL `https://zahabu.co.ke/stories/api/brevo-webhook`, no authentication, events Unsubscribed, Deleted, Complaint, Hard Bounced only (the rest switched off).
- Still to do: a real subscribe + confirm + test send by the user (Turnstile needs a real browser); first real newsletter. Mail typed straight to stories@ has no Zoho mailbox (suggested an alias to comms@ in Zoho).

## 2026-11-26 (later): editor moved to comms.zahabu.co.ke

- At the user's request the editor got its own address. `stories.zahabu.co.ke` was already Brevo's branded tracking subdomain, so the user chose `comms.zahabu.co.ke` instead (public stories stay at zahabu.co.ke/stories).
- Access: added `comms.zahabu.co.ke` (no path) as a second public hostname in the existing "photos" app (via Chrome) before deploying. Code: `photos-worker.mjs` (comms host routing, photos `/admin/stories` → comms), `stories.js` (nav links on comms), `wrangler.photos.toml` (custom domain), `verify.mjs` (comms tests). Tests pass. Deployed (version `cd0dfa45`); `BREVO_API_KEY` still a secret after deploy.
- Live checks: `comms.zahabu.co.ke/` and its API redirect to the Access sign-in for comms.zahabu.co.ke; `photos.zahabu.co.ke/admin*` still behind sign-in; signed in via Chrome, the editor loads at comms.zahabu.co.ke showing 1 subscriber (the user, who subscribed, confirmed and tested the steps). `/stories` and subscribe readiness unchanged.
- First real newsletter test (user chose a full send): a test story written and published in the editor at comms.zahabu.co.ke in Chrome (autosave worked), "Also email it" ticked. Brevo refused: **"You are not allowed to avail tag option for your campaign"** (the free plan doesn't allow campaign tags). The send-once claim was released as designed and nothing went out. Fixed by dropping `tag` from the campaign (test added). Resent with "Email to 1 subscriber": Brevo → Campaigns shows "Story: Test newsletter from the new Stories editor", **Sent** 26 Nov 2:48 PM (version `b1c98bbc`).
- Two editor bugs found in the browser and fixed: dialogs opened in the top-left corner (the `* {margin:0}` reset removed `<dialog>` centring; now `margin:auto`), and opening a story straight from its link showed "Email isn't connected yet" because the newsletter settings weren't loaded (now `openEditor` loads the list first). Deployed (version `340b50a0`), both checked in Chrome.
- The test story is still published at /stories/test-newsletter-from-the-new-stories-editor until the user confirms it arrived; then unpublish and delete it.

## 2026-11-26 (later): sections, layout blocks, email font

- User feedback after the test email: body looked bold, wanted sections and layout blocks, asked to hide "Sent with Brevo".
- **Bold email text:** emails named the font "Futura"; Apple devices only have Futura Medium/Bold built in, so Apple Mail showed Medium. Story emails and the info@ emails now use `'Zahabu Futura'`, loaded by `@font-face` from `https://zahabu.co.ke/fonts/Futura-Regular.ttf` (GitHub Pages sends `Access-Control-Allow-Origin: *`), falling back to Century Gothic/Trebuchet/Arial. Deployed (version `0fabbc81`) and pushed (6706c98). Not yet seen on the user's phone.
- **"Sent with Brevo":** declined to hide it with styling: it's a condition of Brevo's free plan, hiding it breaks their terms and risks suspension. The proper way is Brevo's paid logo removal.
- **Sections** (`migrations/0009_story_sections.sql`: `story_sections` + `stories.section_id`, seeded News, Features, Interviews, Mixes & music): editor sidebar "Section" picker, list tags, a **Sections** tab (rename, describe, reorder, add, delete only when empty; the slug is kept on rename). Public: section tabs on /stories (only sections with published stories), `/stories/section/<slug>` pages (paginated), section name on cards, story eyebrow (links to the section), JSON-LD `articleSection`, RSS `<category>`, sitemap, `/stories/api/latest` (`section`, shown on the landing page cards) and the email eyebrow ("Zahabu Stories · Features"). `section` is a reserved story slug.
- **Layout blocks** (editor "+ Insert…" menu; JSON blocks checked in `cleanBody`): `gallery` (up to 24 photos, one alt text, caption; 2 columns on phones, 3 on wider screens; 2-column table in email), `split` (photo + plain text, photo left or right; stacked on phones and in email), `callout` (highlighted note, plain text, links made clickable after escaping), `event` (name, date, time, place, optional http(s) tickets/RSVP link + button text; date badge; impossible dates and non-http links dropped). Editor shows each as a card with Up/Down/Remove; typing in their fields saves like the rest.
- Verified: `node verify.mjs` passes (new tests for sections CRUD/pages/labels and every block: escaping, dropped bad ids/links/dates, web, email and feed output, email font). In Chrome against the preview: a story with every block looked right on desktop and at the narrowest window (500px, no sideways scroll); the Insert menu added a note at the cursor, the section picker saved, autosave stored both; the Sections tab rendered.
- First held for the user's go-ahead (a safety check stopped the deploy). Then, at the user's request, a **Stories link in the landing page nav** was added (see "Weekly Programming"/landing notes) and everything went live: migration 0009 applied, photos Worker deployed (version `cf9e37d1`, `BREVO_API_KEY` still a secret), pushed. Live checks: /stories, /stories/section/news, feed 200; subscribe ready; comms.zahabu.co.ke behind sign-in. The user had already unpublished the test story themselves (it's a draft); a new untitled draft by info@zahabu.co.ke exists (the comms team's first newsletter), left untouched.

## 2026-11-26 (later): test story deleted, home page shows every section

- At the user's request the test story ("Test newsletter from the new Stories editor", a draft) was deleted from the live D1. Left: the comms team's draft "ZAHABU CULTURE GARDEN | 2026 NEWSLETTER" (info@zahabu.co.ke), untouched. The Brevo campaign record of the test send stays in Brevo.
- Home page "From the garden" now shows the newest story per section (`?by=section`, SQL window function `ROW_NUMBER() OVER (PARTITION BY section_id …)`), with a green section label on each card; the card grid minimum went from 280 to 250px so four fit side by side. Test added; `node verify.mjs` passes. Checked in Chrome against the preview with one story per section (four cards, correct newest-in-section). Deployed (version `4640a989`), pushed. Live it's still hidden because nothing is published yet.

## 2026-11-26 (later): mixes paused; blurbs and wide glass story page

- **Mix uploads paused** at the user's request, mid-build. The work so far (migration `0010_mixes.sql`, R2 multipart upload + range streaming + Mix block in `stories.mjs`, local R2 multipart/range in `local-bindings.mjs`, preview/config bindings) is committed on the **local branch `mixes-wip`** only (not pushed, not deployed). Still to do there: editor UI (Mix block card, Mixes tab with storage use), the in-browser compressor (128 kbps; WAV/AIFF parsed in-house, FLAC/MP3 via `@wasm-audio-decoders/flac` and `mpg123-decoder`, encoding via `@breezystack/lamejs`, LGPL), tests, creating the `zahabu-mixes` R2 bucket before deploying (the branch's `wrangler.photos.toml` already binds it). Installing those npm packages was blocked by the session's safety check and needs the user's OK. User's choices: Mix block in stories, 128 kbps, stream only, artist/DJ, artwork, recorded date/night.
- The comms team published "ZAHABU CULTURE GARDEN | 2026 NEWSLETTER" (no section; uses headings, a divider and a gallery). Issues the user raised: cards showed only the title; the article was narrow in a near-white box.
- Changes: card blurbs (stories list, More stories, home page), the big first card on /stories gets a longer blurb and a Read button; home page cards are capped at 340px wide (a lone story no longer stretches across the row); story page as a wide glass card with a magazine body; galleries of 4 sit in one row on wider screens. Fixed while checking: the area under the article (subscribe box + More stories) made phone pages 1073px wide once More stories had cards (`.after` grid now `minmax(0,1fr)`).
- Verified: `node verify.mjs` passes (blurb tests added). In Chrome against the preview with the real newsletter text loaded (local photos in place of its images): story page on desktop and at the narrowest window (500px), /stories and the home page; no sideways scroll on any. Deployed (version `94a2b92c`; `BREVO_API_KEY` still a secret); live `/stories/api/latest` returns the newsletter's opening lines.

## 2026-11-26 (later): left-aligned clear-glass story page, floating newsletter sign-up

- Story page: title and text left-aligned in the card (wide media still full width), card glass almost clear (`.22` white, 28px blur), body text a touch darker (`#1d2621`) for contrast.
- Home page: floating newsletter sign-up (see "Floating sign-up" under Stories).
- Verified: tests pass. In Chrome against the preview: the story page reads well over the clearer glass; the pill is hidden on the hero, appears after scrolling, opens, takes an email, passes the test Turnstile and shows "Almost done…" (the preview's fake Brevo logged the confirmation to the test address, reply-to comms@); at the narrowest window (500px) the card fits with 16px gutters and nothing scrolls sideways. Deployed (version noted in git log) and pushed.

## 2026-11-26 (later): landscape clear-glass cards

- Story cards on /stories (also "More stories" under an article) and the home page "From the garden" cards now use the story page's almost-clear frosted glass (`rgba(255,255,255,.22)`, `blur(28px)`) and are **landscape** from 600px up (photo 42% on the left, text on the right; the big first card on /stories keeps its larger 56% photo). Below 600px they stack, photo on top. Card grids: /stories `minmax(min(100%,460px),1fr)`; home page is a centred flex row of cards up to 560px wide, so an odd last card (or a lone story) sits centred. Card blurb and meta text slightly darker for contrast on the clearer glass.
- Verified: tests pass; checked in Chrome against the preview (desktop: two per row, third centred on the home page; narrowest window 500px: stacked, no sideways scroll on either page). Deployed and pushed.

## 2026-11-26 (later): mixes finished and live

- Picked up from `mixes-wip` (rebased onto main; two small overlaps resolved). With the user's OK: installed the three audio libraries (exact versions, devDependencies) and created the R2 bucket `zahabu-mixes`. Built the compressor (`mix-encoder-src.js`, bundled by `build.mjs`), the editor's Mix block and Mixes tab, and tests (`verify-mix.mjs` for the compressor incl. a FLAC made with macOS `afconvert`; mix upload/stream/block/library/delete tests in `verify.mjs`). See "Mixes".
- Verified: both test suites pass. In Chrome against the preview: a generated 10-minute WAV went through the Mix block (compressed, uploaded in two parts, saved with the story), the published story played it and seeking to 5:00 worked, and the Mixes tab showed it with storage use. Migration 0010 applied, photos Worker deployed (version `957765e6`, `MIXES` bound, `BREVO_API_KEY` still a secret), merged to main and pushed. Live: compressor and mixes API behind the Zoho sign-in; unknown mixes 404.
- Not verified: a real upload on the live site, artwork on the player, compression on a phone, very long (2 h+) files in a browser.
- Noticed: info@zahabu.co.ke unpublished the 2026 newsletter story at 16:01 (back to draft); left as it is.

## 2026-11-26 (later): conflicting edits

- The user hit a conflict (most likely two people on the shared info@ login, or one person with two windows, on the test story). Before, the editor only said "Reload to see their changes", and reloading discarded the unsaved work.
- Built (user chose options 1 and 3 of 3; no "also open elsewhere" banner): the conflict dialog and the 30-second / tab-focus check for newer saves (see "Editor behaviour" under Stories). Server: `force:true` skips the check; the 409 includes who/when. Test added for both.
- Verified: tests pass. In Chrome with two windows on one story in the preview: an idle window picked up the other's save; with both editing, the dialog opened on autosave; "See their version" loaded the latest and kept the other text as "Conflict test (your copy)"; "Keep mine" replaced it and the other window then loaded it. Deployed and pushed.

## 2026-11-27: mixes didn't play (fixed)

- The comms team uploaded two test mixes (MP3s at 128 kbps, uploaded untouched: "The Mist Show", 1:40:30, 96 MB; "NTS WAYA FYAM", 1:00:00, 58 MB); both were stored fine but wouldn't play. Cause: every Range reply said `Content-Range: bytes NaN-NaN/<size>`, because the Worker passed the browser's Range header to R2 and built the reply from `object.range`, which production R2 doesn't fill the way the local stand-in did; browsers refuse such replies.
- Fix: `parseRange()` in `stories.mjs` (see "Mixes"); `local-bindings.mjs` `localR2.get` now only accepts R2-style `{offset, length}`/`{suffix}` ranges (throws on Headers), so tests can't pass on the old mistake; new tests for `bytes=0-`, mid-file seeks, past-the-end 416, multi-range and "never NaN". Player URLs got `?v=2`.
- Verified: tests pass; live curl replies correct for `0-`, `0-1023`, mid-file and `-100`; in Chrome on the live story "Waya fyam w/prieste$$ telzzzzzz", pressing play (a real click) loaded the 1:40:30 mix and played it from 50:15. Deployed and pushed.


## 2026-12-03: smaller story and newsletter images (local)

- Reduced displayed cover, standalone photo, gallery photo and split-block photo widths by half on article pages and in future newsletter emails, preserving proportions. Story listing thumbnails stay as before. Delivered emails cannot have their layout changed retrospectively.
- Verified: `node verify.mjs` and `npm run build` pass. No visual browser or inbox check performed. Local only: not deployed, committed or pushed.

## 2026-12-03: publication attempted

- User authorised publishing the smaller images. Rebuilt successfully; deployment failed because Cloudflare authentication could not refresh (auth server unreachable). Direct website check also failed DNS resolution. No live deployment occurred.
- Publish when connectivity returns: `npm run build` then `npx wrangler deploy -c wrangler.photos.toml`; verify live article sizing and push the commit.

## 2026-12-03: revised image layout in progress

- User requested original sizes for other images, with only venue photos in portrait boxes. Restored pre-reduction sizing in `stories.mjs` locally. Awaiting identification of venue photo group and crop-versus-stretch preference before applying portrait styling. Live article unavailable (DNS resolution failed). Not deployed or committed; final verification pending.

## 2026-12-03: newsletter landscape layout published

- User clarified: venue photos should fill landscape boxes across the article; food/drink photos should be 50% larger than the live reduced layout. The newsletter at `/stories/zahabu-culture-garden-2026-newsletter-2` now gets the `newsletter-2026` article class: cover and standalone photos use full-width 16:9 crops (`object-fit:cover`); food/drink galleries use 75% article width instead of 50%. These overrides apply only to this newsletter. Other story/email images retain their restored original sizes.
- `npm run build`, `node verify.mjs` and the photos Worker deployment dry run passed. Deployed photos Worker version `fa429e78-5adb-48e7-a583-b0bb4f1effce`; fetched live HTML and confirmed the class and CSS. Automated Brave visual preview did not complete; no completed desktop/mobile screenshot verification.

## 2026-12-03: shorter featured Stories tile

- User requested half-height article tile on `/stories`. Featured `.card.lead` is now 400px high on desktop (about half the newsletter portrait cover's former intrinsic height), with tighter typography/padding and a three-line preview. Its cover image is positioned inside its frame so the portrait source cannot force the card taller. On phones the cover uses a shallower 16:5 frame. Article-page images are unchanged.
- `npm run build`, `node verify.mjs` and `git diff --check` pass.

## 2026-12-03: wider landing-page Stories tiles

- User requested 50% wider Stories tiles on the landing page. `.story-card` in `index.html` now uses an 840px flex basis (previously 560px), stays centred and shrinks to fit smaller screens. At the current section width, multiple tiles wrap onto separate rows. Published through GitHub Pages; no Worker deployment needed.
- Follow-up: keep the previous height while retaining the wider tile. At 600px and up, the image now has a 312px cropped height and the card a 314px minimum height (the previous 560px card's portrait cover was about 314px high including borders). Text can expand the tile if necessary. Removed the date's auto top margin so the text group stays vertically centred instead of leaving a large gap above the date. Mobile images still use their existing aspect ratio.

## 2026-12-03: open items closed by the user

- The user confirmed all six open items are fine: newsletter story and /stories layouts on desktop and phone, the Brevo newsletter, the Stories editor, real mix uploads and phone compression, the English poster typos, and the 2026 newsletter story's draft status. Nothing is left open for this project. No code changed.

## 2026-12-03: vendor form trimmed to market stalls and partnerships (local)

- At the user's request: Food & drink stall removed; Market stall offers only "Sundays"; "Sponsor / brand partner" became **Partnership** with no dates (the day section is hidden and the server stores none). The email/staff label "Nights" is now "Days". Messages page chips: Market and Partnerships (Partnerships also matches old "Sponsor / brand partner" enquiries); the Food & drink chip was removed (old ones still show under All vendors). Enquiries still go to info@zahabu.co.ke.
- Home page: "Vendors" added to the top menu (between Community and Visit); phone menu spacing tightened so six links fit on one line at 440, 390 and 360px. The vendor line above the contact form was replaced by a "Vendor & partner form" button below it.
- Verified: `npm run build`, `node verify.mjs` (new tests: Sundays only, Food & drink and the old partner name refused, partnerships store no days) and `git diff --check` pass. WebKit screenshots (local preview) of the vendor form on desktop and phone (both types), the phone menu at three widths and the contact button on desktop and phone. Published with the user's OK: photos Worker version `df515c1a`, pushed (3101c9b). Live checks: zahabu.co.ke/vendors.html has Partnership and no Food & drink option; the home page has the Vendors menu link and the button; a cross-origin POST to /api/vendors still gets 403. No real submission sent.

## 2026-12-03: Market stall enquiries also to moov@jnsnhospitality.com (local)

- User request. `vendorEmail` in `photos-worker.mjs` sends Market stall enquiries to info@zahabu.co.ke and moov@jnsnhospitality.com (Partnerships still only info@). `wrangler.photos.toml`: `destination_address` → `allowed_destination_addresses` with both.
- Verified: `node verify.mjs` and `npm run build` pass. NOT deployed or committed. Before deploying, moov@jnsnhospitality.com must be added and verified as an Email Routing destination address in Cloudflare (Moov clicks the verification link). Then `npx wrangler deploy -c wrangler.photos.toml`, send one test Market stall enquiry, commit and push.
- 2026-12-07: user confirmed the address is Verified; deployed (photos Worker `19dcdaf9`, with the Stories read counter). A Market stall test enquiry sent by the user reached Moov (user confirmed). Done.
- 2026-12-05: the user added moov@jnsnhospitality.com in Cloudflare (Compute → Email Service → Email Routing → Destination addresses); waiting for the owner to click the verification link. Deploy only once it shows Verified.

## 2026-12-07: staff-only read counter for Stories (local, deploys together with the Moov change)

- User request: count article reads, numbers for staff only (see "Read counter" under Stories). New `migrations/0011_story_reads.sql`; `stories.mjs` (route `/stories/api/read`, `recordRead`, ping in `pageScript`, `data-read` on live story pages, reads + readsWeek in `GET /admin/api/stories`); `stories.js` (list line and story details); `preview.mjs`/`verify.mjs` load 0011.
- Verified: `npm run build` and `node verify.mjs` pass (new tests: ping only on live pages, no public count, same visitor once a day, second visitor counted, WhatsApp/Googlebot/empty agents skipped, cross-site 403, bad id 400, GET 405, week vs total, old hashes deleted, no IPs stored, unpublished stories stop counting). The page ping's timing (fires once after 10 s visible, pauses while hidden) was checked by simulating it in Node; not yet tried in a real browser or on a phone.
- **Deployed 2026-12-07** together with the Moov change (user confirmed Moov verified): migration 0011 applied remotely, photos Worker version `19dcdaf9`. Live checks: story pages carry `data-read` and the ping, GET `/stories/api/read` → 405, cross-site POST → 403, both tables exist (empty), vendors page 200. Moov test enquiry received (user, 2026-12-07). Real phone check (user, 2026-12-07): the live D1 showed 2 reads for the 2026 newsletter that day, the user's phone being one of them. Counter verified end to end.
- (Original plan, kept for reference.) By the user's choice it went out with the Moov change above. When Moov shows Verified: `npx wrangler d1 migrations apply zahabu-tracker --remote` (adds 0011) **before** `npm run build && npx wrangler deploy -c wrangler.photos.toml`, then open a live story for 10+ seconds and check the count in the editor, send the Moov test enquiry, commit and push.

## 2026-12-07: Stories centred, tighter spacing

- Request from the team: centre the article, cut the extra space around dividers and images, centre the editor too. Story page: the reading column sits in the middle of the card, with title, subtitle, byline and share buttons centred. Body text stays left-aligned; I read "justified centre" as a centred column, so ask if they meant centred or justified body text. Spacing: the body is a CSS grid, where the space above and below blocks adds up instead of overlapping (a divider + heading left ~84px, two photos in a row ~60px). Each block now sets only the space above it: 18px between paragraphs, 26px around photos/players/quotes, 30px on each side of a divider, 40px before a heading, 14px after it. Cover → text 40 → 32px. The 2026 newsletter's 75% galleries are centred. Editor (`stories.html`): title, subtitle and byline centred, writing column max 740px centred; divider/photo margins matched.
- Verified: build and `node verify.mjs` pass. WebKit screenshots of the live 2026 newsletter with the new styles (desktop 1280 and phone 390) and of the editor in the local preview. Deployed with the user's OK: photos Worker `17f47564`; live story page carries the new grid and spacing rules and still has the read ping. Editor checked only locally (behind sign-in). The newsletter email is unchanged (its own inline styles).

## 2026-12-07: Stories text full width

- After seeing a mockup, the user chose full-width text over the centred 740px column: story header and body now span the card (its padding, up to 64px, is the margin), share row full width and centred, and the 2026 newsletter's food/drink galleries go from 75% to full width so they line up with the text. Editor writing column no longer capped at 740px. Lines run ~130 characters on a laptop (user aware).
- Verified: build and `node verify.mjs` pass; WebKit screenshot of the live newsletter with the new CSS at 1280px. Deployed with the user's OK: photos Worker `4624682d`; live page has the one-column grid, no 75% gallery rule, read ping intact.

## 2026-12-07: read counts more prominent in the editor

- User request. `stories.html`/`stories.js`: read-count badge on each Published row (number, "reads", "+N this week"; on phones the number sits beside the title and the weekly line is hidden), a three-card summary above the Published list (`#readsSummary`: reads this week, all time, most read this week, falling back to "Most read" when nothing this week), and a "Readers" panel first in the story side column (`#readersPanel`, published stories only). The small text in the row line and in "About this story" was removed. No server change: uses the `reads`/`readsWeek` already in `GET /admin/api/stories`.
- Verified: `node --check stories.js`, build and `node verify.mjs` pass; WebKit screenshots of the Published list (1280 and 390) and the story panel in the local preview with sample reads (sample rows deleted afterwards). Deployed with the user's OK: photos Worker `883787db` (the deployed bundle contains the new editor files; the live editor is behind sign-in; the user checked it live and confirmed it works, 2026-12-07).

## 2026-12-09: Overview page, site counter (0012) and admin.zahabu.co.ke

- **Overview** (`overview.html`/`overview.js`, API `GET /admin/api/overview?days=N|all` in `photos-worker.mjs`): visitors today / 7 days (week-on-week), story reads 7 days, confirmed subscribers, enquiries 30 days, visitors per day (30), most visited pages, referrers, phone vs computer, what people tap, most-read stories, enquiries by type, community photos and mixes. **Download report (PDF)**: printable page (at a glance, month by month, most-read stories, referrers, pages, taps, enquiries by type, method note). **Download numbers (CSV)**: one file, every daily number from every source.
- **Counter**: `zahabu-stats.js` (GitHub Pages root; loaded by index, vendors, gallery, code-of-conduct, and by every `/stories` page through the layout with the CSP nonce) posts `[{k, v}]` to `zahabu.co.ke/stories/api/hit` (same origin, `recordHit` in `stories.mjs`): view per page; once a day per browser (localStorage `zahabu.seen`) visit, device, referrer; taps on menus (PDF), WhatsApp, directions, socials, phone, email, other sites; mixes started. Bots skipped (`NOT_A_READER`), unknown kinds dropped, markup stripped, D1 `batch`. Table `site_stats` (`migrations/0012_site_stats.sql`, Nairobi dates). Applied remotely and live 2026-12-09; a live test hit was counted and deleted.
- `local-bindings.mjs` gained `batch()`. `node_modules` was reinstalled with `npm ci` (it had been binned in a housekeeping pass; `esbuild` comes from the lockfile).
- **admin.zahabu.co.ke** (user's choice: full move): custom domain on the photos Worker. `/` Overview, `/stories`, `/photos`, `/messages` (served through `handleAdmin` with the old `/admin/...` paths, so page scripts and APIs are unchanged), `/tracker/` and `/inventory/` passed to the tracker and inventory Workers through service bindings `TRACKER`/`INVENTORY` with the prefix removed (URL host stays admin.zahabu.co.ke). Everything there needs the Access JWT (photos app AUD), checked by the photos Worker; the tracker allows edits on `admin.zahabu.co.ke` (only reachable through that check); the inventory accepts its own AUD and the photos AUD (`ACCESS_AUD` is now a comma list in `accessEmail`). Tracker uses a relative `api/work-dates`; the inventory page uses relative assets and a `BASE` prefix for API and media. One staff menu on every tool (Overview, Stories, Photos, Messages, Tracker, Inventory). `tracker-view.zahabu.co.ke` (public read-only) is unchanged.
- **Old addresses forward only when `ADMIN_LIVE = "1"`** (vars in all three wrangler configs, now "0"): photos `/admin`→`/photos`, `/admin/messages`→`/messages`, `/admin/overview`→`/`, `/admin/stories` and comms `/`→`/stories`, `/admin/vendors/<id>` keeps its path (links in old emails), tracker `/` and `/tracker.html`→`/tracker/`, inventory `/`→`/inventory/`. APIs on old hosts keep answering.
- Deployed 2026-12-09: tracker `12dd61de`, inventory `b945d1fd`, photos `94cf0a20`. Live: all old addresses unchanged (Access sign-in), tracker-view 200, zahabu.co.ke and /stories 200, admin.zahabu.co.ke 403 (fail closed: no Access app on it yet). Tests: verify.mjs all sections incl. new site numbers, Overview, admin host (pages, tracker edit via prefix, inventory API, signed-out 403s, forwarding on/off); verify-mix passes.
- **Next (user, dashboard):** Zero Trust → Access → Applications → "photos" → add destination `admin.zahabu.co.ke` (whole host). Then set `ADMIN_LIVE = "1"` in the three configs and deploy all three.

## 2026-12-09 (later): forwarding on, one look, old addresses retired

- `ADMIN_LIVE = "1"` in all three configs (photos `a824c511`, tracker `b401cc2a`, inventory `ebdbcb9b` → `4a8c7ee3` with no route). User checked every tab at admin.zahabu.co.ke after adding it to the "photos" Access app.
- Tracker and Inventory now have the same header/menu and plain white panels as Overview/Messages (inline `#staff-skin` style in `tracker.html` and `inventory.html`; `tracker.css` untouched because `viewer.html` shares it).
- **Public forms and photos moved off photos.zahabu.co.ke**: routes `zahabu.co.ke/api/*` and `/media/*` (and www) on the photos Worker; `index.html`, `gallery.html`, `vendors.html` call same-origin (`PHOTO_API`/`API` = ""). On the site host the Worker answers only `/api/*` and `/media/*`. Live check: `/api/contact` ready, `/api/photos` returns zahabu.co.ke/media URLs, media 200 image/jpeg, gallery shows 11 photos.
- Staff links in emails now go to `https://admin.zahabu.co.ke/messages` and `/admin/vendors/<id>` (`STAFF_ORIGIN`).
- Routes for photos., comms. and inventory. removed from the configs. **Wrangler does not detach custom domains**, so they (and tracker.zahabu.co.ke, set up in the dashboard) are removed in the dashboard, along with the "tracker" and "inventory" Access apps and the photos/comms destinations of the "photos" app (keep admin.zahabu.co.ke). Old-host code paths stay as harmless fallbacks. `tracker-view.zahabu.co.ke` (public, read-only) kept unless the user says otherwise.
- **Done 2026-12-09:** custom domains photos., comms., tracker. and inventory.zahabu.co.ke deleted through the Cloudflare API (`DELETE /accounts/<id>/workers/domains/<id>` with wrangler's login, `npx wrangler auth token` piped, never printed); all four now fail to resolve. Remaining custom domains: admin.zahabu.co.ke (photos) and **tracker-view.zahabu.co.ke (tracker; user: keep it)**. Checked after: admin (all paths → Access), tracker-view 200, zahabu.co.ke, /stories, /api/contact, /api/photos 200. Wrangler's login can't read Access apps, so the old "tracker" and "inventory" Access apps (and the photos./comms. destinations in "photos") are left over: harmless without the hosts; the user can delete them in Zero Trust whenever.

## 2026-12-09 (evening): Overview range filter and Cloudflare numbers

- **Range filter** on the Overview: 7 / 30 / 90 days, 12 months, All time, Choose dates. Every section follows it; tiles compare with the previous period of the same length; chart bars are days (≤ 62 days), weeks (≤ 210) or months. CSV and PDF report cover the chosen period (file names carry the dates). `/admin/api/overview` accepts `from=YYYY-MM-DD`.
- **Cloudflare numbers** (`/admin/api/cloudflare?from&to`, photos Worker): zone analytics GraphQL `httpRequests1dGroups` for zone `2618ce8e46c1052c45fc5a508026b58a` (var `CF_ZONE_ID`): unique visitors (per day, summed), page views, requests, % cached, data served, threats, countries (by requests). Free plan answers only ~364 days back (the code clamps). Data exists from 4 Aug 2026.
- **Copy for funding reports:** every answer and a nightly cron (`15 21 * * *` = 00:15 Nairobi; first run fills the whole year when the table is nearly empty) upsert into D1 `cf_daily` (migration 0013, applied remotely 2026-12-09). If Cloudflare fails, the saved copy is shown with a note.
- **Cloudflare numbers: needs the secret `CF_ANALYTICS_TOKEN`** on zahabu-photos (API token, Zone → Analytics → Read, zahabu.co.ke only), created and set by the user (never through Claude Code). Without it the section says "not connected yet".
- Local preview: `CF_ANALYTICS_TOKEN=... node preview.mjs` shows real numbers (tested with wrangler's login token, piped, never printed). Tests: verify.mjs covers unconfigured, fetch + copy, failure fallback, range on the copy, nightly fill, sign-in, `from=` filter, range UI. Deployed photos `78c7a191`.
- 2026-12-09 (later): token set by the user and working (128 days saved in cf_daily, 4 Aug to 9 Dec). Overview layout: Zahabu's own count and Cloudflare side by side (stacked under 860 px), Cloudflare countries beside "where visitors come from".

## 2026-12-12: count limits for the site numbers (0014)

- From the all-projects security check: anyone could post `/stories/api/hit` over and over and inflate the Overview and report numbers. Now each connection (`cf-connecting-ip`) gets 500 counts and 50 visits per Nairobi day (`withinAllowance` in `stories.mjs`); extra counts are skipped quietly. Generous on purpose (mobile carrier address sharing). Only SHA-256(address | day | salt from `hit_salt`) is stored in `hit_allowance`; earlier days are deleted. No address or no 0014 table: counted as before.
- Verified: `node verify.mjs` passes with a new block (50 visits, 500 counts, another connection unaffected, only 64-hex codes kept, old days cleared).
- **Live 2026-12-12 (user OK):** `d1 migrations apply --remote` recorded 0013 (cf_daily kept, 130 days) and applied 0014; Worker `56a8841b` deployed (`-c wrangler.photos.toml`); 97304e6 pushed. Live check: one test POST made one `hit_allowance` row (64-hex code, no address) and its `site_stats` row was then deleted. Not yet seen: the limit actually biting on live traffic.

## 2026-12-22: staff Calendar (admin.zahabu.co.ke/calendar)

Asked for: a customizable calendar in the admin for both venue events and the staff schedule (who works each
event); weekly nights + Tracker crew dates filled in automatically (not enquiries); own categories + colours,
month/week/list views, phone calendar feed; staff only.

- `migrations/0015_calendar.sql`: `cal_categories` (seeded: Weekly night, Special event, Private hire, Market, Staff
  shift, Maintenance), `cal_events` (one row per event; repeat none/weekly/fortnightly/monthly + until; crew JSON
  [{name, role}]; times are Nairobi "HH:MM", end may be after midnight), `cal_changes` ("this date only" edits or
  skips of a repeating event), `cal_settings` (feed_token). Seeds the weekly programme from index.html (Tue Textures /
  Interlude, Wed Jirani, Thu RnB Live, Fri Zahabu Sundowner, Sun Sunday market) as all-day weekly events from
  2026-12-22: staff add times. Seed rows: run once (preview.mjs guards it).
- `calendar.mjs` (`createCalendar({json})`, wired in photos-worker.mjs like stories): `/admin/api/calendar?from&to`
  (≤ 400 days; events expanded + Tracker `work_dates` read-only), events CRUD, `/events/<id>/dates/<date>` PUT/DELETE,
  categories (delete refused while used), `/feed` + `/feed/renew`. Writes need same origin. Public feed:
  `zahabu.co.ke/api/calendar/<64-hex key>.ics` (key = password; renewing kills the old link; 60 days back, 1 year
  ahead; titles, times, places, crew, no notes; crew dates as "Crew: …").
- `calendar.html` / `calendar.js` at `/calendar` (`ADMIN_PAGES`), Calendar added to the staff menu on all six
  tools. View and hidden categories remembered per browser; phones open in List, month shows dots.
- Verified: `node verify.mjs` (new calendar section: repeat rules, date changes/skips, CRUD, sign-in and origin
  checks, categories, feed format/time zone/folding/privacy/renew) all pass; local preview screenshots at 1400 px and
  390 px (true phone emulation via CDP: headless Brave won't go below 500 px), new event saved through the form.
- Not verified: anything live (migration not applied, Worker not deployed, not committed); subscribing on a real
  iPhone/Google Calendar; the categories dialog and week view by hand.
- To go live: `npx wrangler d1 migrations apply zahabu-tracker --remote`, then `npm run build && npx wrangler deploy -c
  wrangler.photos.toml` (CLOUDFLARE_ACCOUNT_ID set). The tracker/inventory Workers serve their own copies of the
  menu: deploy them too for the Calendar link to show there.
- **Live 2026-12-22 (user: "go live, deploy all three and push"):** 0015 applied remotely (6 categories, 5 weekly
  events), photos Worker `9687a127`, tracker `92709aa8`, inventory `fefa0ad1` (tracker files checked against
  tracker-view first: only tracker.html differed). Checked from outside: /calendar and its API ask for Zoho sign-in
  (302), a wrong feed key gives 404, Tracker still has its 71 crew records and the Calendar link. Not yet seen signed in
  or on a phone by the user.
- **2026-12-22 (later), user: remove everything from Jan 2027 until the team meeting:** the five weekly series now
  end on 2026-12-31 (`repeat_until`, live D1, 5 rows). Nothing else was scheduled in 2027 (no one-offs, no Tracker
  crew dates). Staff had already skipped some early-January dates; those `cal_changes` rows were left as they are.
  To bring a night back: open it → Every date → clear or change "Until".
- **2026-12-22 (later), user: fill past dates with crew and event names automatically:** `mergeTracker` in
  `calendar.mjs` joins each Tracker work date to the calendar event on the same date with a matching name
  (`sameName`: case/spacing/plural-insensitive, split on / + & x, e.g. RNB LIVE ↔ RnB Live, Interludes ↔ Textures /
  Interlude, Jirani + Munyu ↔ Jirani): the crew shows on that event (`tracker`, roles Lead tech / Support). Otherwise
  it's its own entry named after the Tracker's event (was "Crew · …"), coloured like any calendar event with the same
  name on any date (past weekly nights → Weekly night), else ink. "N/A" etc. aren't names. Feed: same (SUMMARY = event
  name, crew in DESCRIPTION). Filter chip renamed "From the Tracker". Nothing copied: always follows the Tracker.
  Verified: tests pass (new: join, colour by name, N/A, sameName cases, feed); preview with the 71 live Tracker records
  copied locally, November screenshot right. Live (user OK): photos Worker `ebe3b404`; calendar API still behind Zoho sign-in (302).
- **2026-12-22 (later), day pop-up:** clicking a date (month cell, or a date heading in week/list/day views, or a Tracker
  entry) opens `#dayDialog`: the date's events (category, time, place, repeat, notes, who's working, Edit), then
  **Tech tracker** (event, type · status, lead tech, support, notes, approved by) or "No crew logged…"; buttons Add
  event / Open the Tracker / Close. Clicking an event pill still opens its editor. API now also returns `tracker` (every
  Tracker record in the range, with notes and approvedBy). Verified: tests pass (new: full record); preview screenshots
  desktop + 390 px phone with sample notes. Live (user OK): photos Worker `7ab46b22`; /calendar still behind sign-in.
- 2026-12-22: user checked the calendar with the day pop-up live: "its perfect".

## 2026-12-22 (later): Google Calendar → staff calendar (one way)

- User: "the google calendar updating the zahabu one". The photos Worker reads the old Google calendar's **Secret
  address in iCal format** (Worker secret `GOOGLE_CALENDAR_ICS`, set by the user in the dashboard; several addresses
  separated by spaces; `webcal://` accepted). No Google Cloud project or sign-in. Nothing is ever written to Google.
- `google-ics.mjs` (new, no dependencies): reads .ics (folded lines, TZID/UTC/floating times, zones with summer time,
  all-day and multi-day, DURATION, RRULE DAILY/WEEKLY/MONTHLY/YEARLY with INTERVAL/COUNT/UNTIL/BYDAY incl. 1FR/-1SU/
  BYMONTHDAY/BYMONTH/BYSETPOS, EXDATE, RDATE, RECURRENCE-ID changes, cancelled events, HTML in descriptions).
  Speed matters: the account is on the **free Workers plan (10 ms CPU)**. Fixed-offset zones are cached, unwanted lines
  skipped, repeats jump to the window. Measured in Node: Google's Kenya holidays file (79 KB, 219 events) 11 ms cold;
  600 events ≈ 10 ms warm; 3,000 events (1.5 MB) ≈ 35 ms (would likely be cut off on the free plan).
- `calendar.mjs`: `googleSync(env)` fetches, fingerprints (SHA-256 of today + file): unchanged → only `google_checked_at`;
  changed → keeps dates from 90 days back to 400 ahead (max 4,000) as one JSON value in `cal_settings.google_data`
  (D1 values stop at 2 MB; notes dropped if needed). Errors (404/403 = reset address, not a calendar, unreachable) go to
  `google_error` and the last good copy stays. Google dates join `eventsIn` read-only (`google: true`, eventId `g-…`,
  category from `google_category`), so they're in every view, the day pop-up, the Tracker join and the phone feed.
  Staff can't file events under the Google category; it can be renamed/recoloured/hidden but not deleted.
  `POST /admin/api/calendar/google/sync` (same origin) = Sync now; `GET /admin/api/calendar` returns `google` status.
- `photos-worker.mjs`: cron `*/15 * * * *` (`GOOGLE_CRON`) runs the sync; the nightly cron still does Cloudflare's numbers.
  `wrangler.photos.toml`: second cron. Free plan allows 5 crons per account.
- Page: "Google Calendar" button → status (dates, last change, last check), Sync now, set-up steps; a red line under the
  chips if Google fails or hasn't been checked for 2 h. Clicking a Google date opens the day pop-up ("From Google
  Calendar", no Edit).
- `migrations/0016_calendar_google.sql`: adds the "Google Calendar" category (#0e7c7b teal; was #1a73e8 until 2026-12-22, changed in the live D1 at the user's request) and `google_category`; safe to
  run twice. `build.mjs` copies `google-ics.mjs`; `preview.mjs` runs 0016 and passes `GOOGLE_CALENDAR_ICS` through.
- Verified: `node verify.mjs` passes (new Google block: reader cases, sync, unchanged check, moved/added/removed,
  errors keep the last copy, read-only, category kept, Tracker join, feed, cron). Preview with Google's public Kenya
  holidays calendar as the source: 28 dates synced, screenshots of month view, dialog and day pop-up.
- Not done: migration not applied remotely, Worker not deployed, not committed; secret not set; the real old Zahabu
  Google calendar not yet read (size unknown: if it's thousands of events it may hit the free CPU limit).
- If the old Google calendar holds the same weekly nights, they'll show twice (staff can hide the Google chip).
- **Live 2026-12-22 (user: "yes deploy it and push"):** 0016 applied remotely (Google Calendar category added), photos
  Worker `46f0751b` with crons `15 21 * * *` and `*/15 * * * *`. Waiting for the user to add the secret
  `GOOGLE_CALENDAR_ICS` in the dashboard and press Sync now; until then the dialog says "Not connected yet".

## 2026-12-22 (later): Google-style week view, now the default (local)

- User: make week the default and closer to Google Calendar; then: the date at the top of the week opens that day's
  events and Tech tracker. `calendar.js` `drawWeek`: time grid (44 px an hour, scrolls inside the panel, opens at the
  week's first event or about 11:00), day headings (weekday + big number, today in a filled circle; click → day
  pop-up), an "All day" row (all-day and multi-day events, Tracker-only dates; click empty → new all-day event),
  timed events as filled blocks sized by their times (overnight ones carry on into the next morning, no end time =
  3 h, clashing events side by side), red line at the current Nairobi time (moves every minute), click an empty hour →
  new event at that time. Week loads the day before too (for overnight events). Title: "December 2026" style.
  Default view is week for everyone once (saved views from before are ignored, `v: 2` in localStorage); phones get
  seven narrow columns like Google's app.
- Verified: build and `node verify.mjs` pass; preview screenshots desktop 1400 and phone 390 with demo timed events
  (deleted afterwards), heading click opens the day pop-up. Not deployed or committed.
- **Live 2026-12-22 (user: "yes deploy it and push"):** photos Worker `4a8c0a13`; /calendar still behind sign-in (302).

## 2026-12-22 (later): weekly nights timed; bigger, more detailed month view (local)

- User: give the weekly nights times so they show in the week grid. Taken from the old Google calendar and written to
  the live D1 (`cal_events`, updated_by "Claude (for Kimina)"): Textures / Interlude 16:00–22:00, Jirani 15:00–22:00,
  RnB Live 16:00–00:00, Zahabu Sundowner 16:00–00:00. Sunday market stays all-day (no time in Google). Staff's
  skipped dates (23 Dec – 10 Jan) left as they were.
- Month view: page up to 1480 px wide, cells 158 px tall; Google-style entries: all-day/Tracker dates as filled bars,
  timed ones as dot + time + name, "N crew" on each, sorted all-day → Tracker → by time, up to 5 then a "+N more"
  button that opens the day; hover shows days are clickable (click = day pop-up, unchanged). Hover title gives time,
  place, number working.
- Verified: build + `node verify.mjs` pass; preview screenshots of month and week at 1500 px (preview seeds given the
  same times). Not deployed or committed.
- **Live 2026-12-22 (user: "yes deploy it and push"):** photos Worker `f80a3596`; /calendar behind sign-in (302).

## 2026-12-22 (later): outside people — sign-up, approval, tabs with view/edit (LIVE; email codes not yet on)

- User: sign-up for non-Zahabu emails, a Users tab where they approve people and assign views. Choices: email code
  (Cloudflare Access one-time PIN) for outsiders, staff keep Zoho; only Kimina approves (admins = Zahabu addresses on
  the Users tab); per tab None / View / Edit; @zahabu.co.ke staff unchanged (everything, not listed).
- `migrations/0017_access_users.sql`: `access_users` (email, name, organisation, reason, status pending/approved/
  declined, tabs JSON, is_admin, requested/decided/last seen); seeds superadmin@zahabu.co.ke as admin. Safe to re-run.
- `access.mjs`: `tabFor(path)` maps every admin.zahabu.co.ke page/API to overview, calendar, stories, photos, messages,
  tracker, inventory, users, shared (logo, font, menu script, /admin/api/me, access request) or null (anything not
  listed: staff only, so new endpoints are closed to outsiders by default). The phone-calendar link API is staff only
  (one shared private link). `who()`: staff = @zahabu.co.ke (preview@localhost in LOCAL_DEV, also admin). Pages for
  outsiders: Request access form → Waiting for approval → (approved) their tabs; Declined; "Not available" with links to
  their tabs; "/" redirects to their first tab. View = only GET/HEAD; anything else 403.
- `photos-worker.mjs` `adminHost`: the gate runs before everything (incl. tracker/inventory pass-through). It sets
  `x-zahabu-access` (view/edit) on requests to the Tracker and Inventory, always overwriting what the browser sent;
  `inventory-worker.mjs` `canEdit` trusts it (that Worker has no public address: workers_dev false, no routes). Tracker
  writes for view-only people are refused by the gate. `accessEmail` honours `PREVIEW_EMAIL` in LOCAL_DEV (tests,
  preview). `handleAdmin` also answers the access APIs (for the preview on localhost).
- `staff-access.js` (all eight staff pages): hides menu tabs the person can't use, adds **Users** (red count of people
  waiting) for admins, marks view-only tabs (`html.viewonly` + note) and outsiders (`html.outsider`). CSS hides edit
  controls when view-only on calendar, tracker (form), photos (actions), messages (Mark done); inventory uses its own
  view-only mode. Stories/Overview: note only (server refuses changes).
- `users.html`/`users.js` at /users (admins): waiting (reason, tab levels, Approve/Decline), people with access (change
  levels, Save, Remove access), add someone directly, declined (Forget = may ask again), admins (add/remove Zahabu
  addresses, not yourself), how outsiders sign in.
- `preview.mjs`: runs 0017; `PREVIEW_EMAIL=someone@gmail.com node preview.mjs` then http://admin.localhost:5173/ plays
  admin.zahabu.co.ke as that person.
- Verified: `node verify.mjs` passes (new block: tab map, staff unchanged, only admins on Users, request flow and
  escaping, cross-site blocked, approve with levels, view = look only, tracker edit, inventory view/edit and header can't
  be faked, taken-away tabs apply at once, declined/forget, add directly, admins, feed staff-only, menu script on every
  page). Preview screenshots: Users page, request form (phone), outsider's calendar view-only, "Not available".
- Also: Google sync fingerprint now ignores DTSTAMP lines. The 11:00 run saved a "new" copy although nothing had changed, most likely because Google stamps every download with the time (not proven).
  The 11:00 cron run was confirmed in the live D1 (google_checked_at 11:00:21).
- **Go-live order matters:** apply 0017 and deploy all three Workers (tracker.html, inventory.html, inventory-worker
  changed) FIRST; only then add the one-time PIN policy in Zero Trust. The other way round, outsiders would get in
  before the gate exists. Zero Trust free plan: 50 seats (each person who signs in uses one).
- First-sign-in page for outsiders is now a welcome/landing page (what the tools are, request form, "On the Zahabu
  team? sign in with Zoho"). Anyone opening admin.zahabu.co.ke signed out sees Cloudflare's sign-in page first (our
  code can't run before it): its wording/logo are set in Zero Trust → login page settings (logo
  https://zahabu.co.ke/images/logo-wordmark.png).
- **Live 2026-12-22:** 0017 applied (superadmin@zahabu.co.ke admin row checked); Workers deployed: inventory
  81a2713a, photos a99a36c8, tracker 1c59175c (only tracker.html differed from tracker-view before deploy, by the
  staff-access line). admin.zahabu.co.ke still Zoho-only (302 to sign-in). Not yet seen signed in by the user;
  One-time PIN + policy not yet added (user's step).
- **Zero Trust done 2026-12-22 (Claude through the browser extension, user asked):** app "photos" login methods = Zoho +
  One-time PIN (instant auth now off); new policy "Outside people (email code)" (Allow, Include Login Methods = One-time
  PIN), second after "Zahabu staff". Access login page customised: name ZAHABU, logo zahabu.co.ke/images/logo-wordmark.png,
  header + message explaining Zoho for staff / email code for others. Checked with curl: live sign-in page shows the
  wording, the email box and Zoho. Not yet tried end to end with a real outside email.

## 2026-12-22 (evening): public landing page at admin.zahabu.co.ke/

- User tested the email-code sign-up with their Santuri address: "worked like charm". Cloudflare's own login page only
  takes name/logo/text/background colour on the free plan (full custom HTML needs a paid plan), so we made our own.
- `access.mjs` `landingPage()`: public front page (Zahabu look; "Behind the scenes at Zahabu", Staff sign-in (Zoho) and
  Get access (email code) cards, the tools listed). No data, no sign-in state; only GET/HEAD; public cache 5 min; fonts
  and logo from zahabu.co.ke. Both buttons go to **/start** (behind sign-in): staff/approved → first tab (staff:
  /overview), others → welcome/waiting page. **Overview moved from / to /overview** (all menus, HOME, old
  /admin/overview forward); someone without Overview hitting /overview is sent to their first tab.
- Zero Trust: photos app → Public path overrides → `/` only (exact; "Matching requests skip Access").
- Deployed: inventory 1464c9b4, photos fa164b1a, tracker 49b5e1eb (only tracker.html differed beforehand: menu link).
- Verified: tests pass (landing public/same for all/no data, POST refused, /start); live curl: / 200 with the page;
  /start, /overview, /calendar, /users, /tracker/, /inventory/, /admin/api/*, /index.html, /%2e/calendar, /?x=1 all 302
  to sign-in. In the user's browser: landing shows, Staff sign-in → Overview (already signed in). Phone layout checked
  in the preview (sign-in cards before the tool tiles). Not checked: real phone, email-code path from the landing page.
