# ADR-071: Progress Photos Return, and Pages for Share Links, Points History and Badges

**Date:** 2026-12-27
**Status:** Accepted (2026-12-27, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #808 (A4, A5, A7), #260, #274, #341, #736, ADR-010, ADR-027, ADR-029, ADR-068, FR-003, FR-011, FR-017

---

## Context

- **Progress photos** lost their page on 30 September 2026 (`5da168f8`). The API still works, so earlier photos can neither be seen nor deleted in the app.
- **Points history and badge catalogue** have a working API but never had a page.
- **Share links** don't work. The app's functions call `/sessions/:id/share`, which doesn't exist. `POST /feed/session/:id/link` only publishes to the feed. There is no table for link tokens. Settings still offers "Link-only" as the default visibility.
- **Blocking** works in the API, but no page uses it, and no route lists the athletes someone has blocked.

## Decision

1. **Progress photos come back where weight is entered:** in the Measurements section (`MeasurementsPanel`), which the Journal (per day) and Settings share.
2. **A "Social" page** holds the athlete's share links and the athletes they have blocked.
3. **Points history and the badge catalogue** go next to the Dashboard, because they are about the athlete's own progress.
4. **Share links are built completely:** create, copy, revoke and open.
5. **Only signed-in athletes can open a share link.** The sign-in rule of ADR-027 and FR-003 stays without an exception. Someone who isn't signed in gets the sign-in page, sees nothing of the workout, and lands on it after signing in.
6. **A share link works until its owner revokes it.** It has no end date.
7. **A link on the Dashboard leads to the Social page**, where followers and followed athletes are shown. The header keeps its six entries: Home, Calendar, Insights, Library, Dashboard and Settings.
8. **Uploading a progress photo needs the consent for daily tracking (ADR-068).** Viewing, exporting and deleting always work, also for photos uploaded before.
9. **Withdrawing that consent deletes all progress photos**, including earlier ones. The dialog says so and offers the data export first.

## Consequences

- **Database:** a new table for link tokens, `session_share_links`, with a tested rollback. Data export and account deletion cover it.
- **Backend:** `GET /feed/blocks` returns the athlete's own list of blocked athletes. The routes under `/share-links` create, list, revoke and open links. Blocking overrides a link (ADR-010). The age rules apply to creating and reading (FR-017, #736). `POST /feed/session/:id/link` is removed.
- **What a link shows:** the planned structure only, as for copies in the Library (ADR-052).
- **The token stays out of every log.** A link reads `/shared#<token>`: browsers never send the part after `#` to a server. The app passes the token on in the header `X-Share-Token`, not in the path.
- **Making a workout private ends its link.** Reopening it pauses the link until the workout is completed again.
- **Frontend:** the Social page, points history and badge catalogue, and photos in the Measurements section, in five languages, with browser tests. "Link-only" is no longer a default visibility, because a workout only becomes link-only by creating a link.
- **Pages:** `/social`, `/shared`, `/points` and `/badges`. The Dashboard links to the first and the last two. The badge page leaves out badges that wait for a feature FitVibe doesn't have (`criteria.requires`), because nobody can earn them. Badge names and descriptions are translated in the app; the catalogue in the database stays English.
- **Return after signing in:** a share link comes back to the workout, also through the two-factor step.
- **Consent:** the text names progress photos and gets a new version. A consent counts only for the current version, so everyone who already agreed is asked again before they can save new Journal entries, fasts, weight imports or photos.
- **Data export:** it must contain the images. Until now it only listed the photos, so the export offered before a withdrawal would not save them.
- **Age:** the consent needs a date of birth showing 13 or older, so uploading does too. The legal review of that age (ADR-068) now also covers body photos.
- **Documentation:** ADR-010 is amended. ADR-068 and US-25.5 are extended to progress photos.

## Alternatives considered

| Option                                          | Why not                                                                          |
| ----------------------------------------------- | -------------------------------------------------------------------------------- |
| All three features on one "Social" page         | Points and badges are about the athlete's own progress, not about others         |
| Share links that open without an account        | Needs an exception to the sign-in rule                                           |
| Share links with an end date                    | The owner can revoke a link at any time                                          |
| A seventh entry in the header                   | The header already has six entries, and followers are on the Dashboard           |
| Photos without consent, like typed measurements | Body photos are at least as sensitive as Journal entries                         |
| Progress photos only in Settings, as before     | Weight is entered in the shared Measurements section, so photos belong there too |
