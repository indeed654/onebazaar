# OneBazaar 2.0

## Changed
- Homepage with your headline, 10 category cards and all requested sections; admins can edit the headline, subheading and an announcement.
- Palette aligned to Ivory, Charcoal, Terracotta, Sage and Sand. Instrument Serif and Inter.
- New header (city picker, search, saved, notifications, account, Post an Ad), mobile menu and bottom bar.
- Listing cards, listing page (gallery, full screen view, specifications, seller card, similar listings), seller dashboard, admin.

## New features
Five-step listing form with drafts and upload progress; advanced filters; saved and recent searches; notifications;
compare; recently viewed; public seller profiles; WhatsApp enquiry (seller opts in); share; reporting and moderation;
verification requests; account settings; password reset and email confirmation (need email settings); category pages
(/properties, /vehicles, /electronics, /home-living, /services, /rentals, /businesses); listing expiry after 60 days.

## Security fixes
- Some form values such as `constructor` were accepted as a listing type or unit.
- A crafted `sort` value in search caused a server error.
- Added: Origin check, per-account login limit, spam traps, suspicious-listing hold, daily listing limit.

## Files
- New: src/mail.js, src/query.js, src/kit.js, src/engage.js, src/admin.js, test/features.test.js, test/fixtures/schema-v1.sql, public/art/{electronics,fashion,jobs,icon}.svg
- Rewritten or heavily changed: src/db.js, src/pages.js, src/account.js, src/ui.js, public/app.js, public/style.css, server.js, README.md
- Smaller changes: src/data.js, src/photos.js, package.json, test/e2e.test.js (one assertion now opens the admin Messages tab)

## Database migration (version 1, automatic)
Additive only. New columns: users.email_verified, suspended, last_seen; listings.specs, expires, whatsapp; reviews.hidden.
New tables: tokens, reports, verify_requests, saved_searches, notices, settings. New indexes.
Existing listings get an expiry 60 days from the upgrade.

## New environment variables
SITE_URL was already used; SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM are new. See README.

## External services
An SMTP email account (optional) and a host with a persistent disk. No packages to install.

## Test results
- `npm test`: 9 of 9 pass.
- Browser check: 252 page loads at 360, 390, 430, 768, 1024, 1366 and 1920 px. No horizontal overflow or broken images.
  The only console error was an intentional duplicate-listing test.

## Not done or not tested
- Real photographs: the pictures are original illustrations. Upload your own in Admin > Homepage.
- Email with a real provider. Physical phones, Safari and Firefox (checked in Chromium only).
- No Lighthouse or screen reader audit, and no independent security test.
- No payments, maps or "near me" location. Categories can be hidden or described, not created.
- Drafts stay on the same device and do not keep photos.
- Terms and Privacy are drafts that need legal review.
