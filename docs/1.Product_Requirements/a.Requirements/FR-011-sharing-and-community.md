# FR-011 — Sharing & Community

---

**Requirement ID**: FR-011  
**Type**: Functional Requirement  
**Title**: Sharing & Community  
**Status**: Progressing  
**Priority**: Medium  
**Gate**: SILVER  
**Owner**: ENG/QA  
**Created**: 2025-01-20  
**Updated**: 2026-12-30

> **Status corrected 2026-11-29: Done → Progressing.** The `/api/v1/feed` backend exists (feed, clone, publish, bookmarks, comments, reports, follows, blocks, leaderboard), and the feed lives on Home (News feed and Billboard in the Figma Home; `/feed` is a retired route that redirects to Home). Home's feed cards open a dialog to copy, bookmark, comment and report (PR #714). US-3.1–US-3.8 acceptance criteria are still Proposed in the AC index, and nods replace likes for the MVP. Execution: #366, #273, #361, #383.

> **MVP scope 2026-12-03 ([ADR-048](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-048-mvp-scope-share-and-clone.md)):** all of Share and clone stays in the MVP, so none of it is deferred: workout templates (#383), nods and the monthly Billboard (#361, #273), the follow UI, leaderboards (opt-in, below), the creator's name on copies, and E2E evidence.

> **Status corrected 2026-12-28: Progressing → Done.** Every criterion of US-3.1 to US-3.11 is Verified; each one names its tests and CI run.

> **Reopened 2026-12-30: Done → Progressing.** The nod replaces the bookmark ([ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md), US-3.12), and reports cover exercises, workouts and programs (US-2.8). US-3.1 to US-3.11 stay as verified.

---

## Executive Summary

This functional requirement specifies social sharing and community engagement capabilities that the system must provide.

Enable users to share their training sessions, discover content from others, and engage with the community through nods, bookmarks, comments, and following features.

## Business Context

- **Business Objective**: Foster community engagement and knowledge sharing while maintaining robust privacy controls and content moderation capabilities.
- **Success Criteria**: Users can share sessions, discover content, engage with others, and administrators can moderate community content effectively.
- **Target Users**: All authenticated users (sharing and engagement), Administrators (moderation)

## Traceability

- **PRD Reference**: PRD §4.7 (FR-7 Sharing & Community)
- **TDD Reference**: TDD §Feed Module, §Social Module

## Functional Requirements

### Public Feed

#### Authenticated Feed

- **Access**: Only authenticated users can access the public feed
- **Content**: Feed displays public sessions from all users
- **Search & Sort**: Users can search and sort feed content
- **Pagination**: Feed supports pagination (default 20 items per page, max 100)

#### Session Sharing

- **Visibility Control**: Sessions default to private; users can make sessions public
- **Privacy Policy**: Default privacy is private; community guidelines apply
- **No Data Leakage**: Switching session visibility never leaks past private data
- **Adults Only**: Only adult accounts can share beyond private, publish, create share links or comment; restricted accounts (minors and accounts without a date of birth) keep the read and appreciation features, and what they shared earlier is hidden until they are adults ([FR-017](./FR-017-age-based-access.md), ADR-054)

#### Share Links

Added 2026-12-27 ([ADR-071](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-071-progress-photos-and-social-pages.md)).

- **One Link per Workout**: The owner can create, copy and revoke a link to a completed workout; it works until it is revoked or the workout is made private
- **Signed-in Only**: Someone who isn't signed in sees nothing of the workout and lands on it after signing in
- **Planned Structure Only**: The link shows the workout as planned, never the owner's results or notes
- **Same Answer**: A link that can't be opened always gives the same "not found", whatever the reason

### Social Engagement

#### Nods

Changed from likes 2026-12-03 ([ADR-053](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-053-nods-reward-performances.md)). A nod rewards the athlete's performance, not the workout.

- **Nod a Performance**: Users can nod a completed session another athlete shared to the feed; the athlete who did it collects the nod
- **One per Performance**: At most one nod per user per shared session; nodding again changes nothing, and a nod can be taken back
- **No Self-Nods**: Users cannot nod their own sessions (422)
- **Visible Only**: Users can only nod performances they can currently see in the feed
- **Nod Count**: Display the nod count on shared sessions, updated at once; the feed and Billboard reload straight after the server's answer
- **History Kept**: Nods are never reset; monthly views read the retained history

#### Monthly Billboard

- **Placement**: Home's centre column, replacing "Trending workouts"
- **Period**: Nods given in the current calendar month (UTC)
- **Top Performances**: Publicly shared performances ranked by nods received this month
- **Athlete of the Month**: The athlete whose public performances received the most nods this month
- **Eligibility**: Only performances currently shared publicly, by active accounts, not blocked between viewer and owner

#### One Nod That Also Bookmarks

Added 2026-12-30 ([ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md), [US-3.12](../d.User_stories/US-3.12-one-nod-that-also-bookmarks.md)), not built yet. Replaces Bookmarks below.

- **One Action**: A nod acknowledges and bookmarks; there is no separate bookmark
- **Lasting Access**: A nodded performance stays open to the user after its owner stops sharing it
- **Library**: Exercises, workouts and programs can be nodded too, also one's own
- **What Counts**: Only nods on shared performances count for the Billboard

#### Bookmarks

- **Bookmark Sessions**: Users can bookmark public sessions for later reference
- **Bookmark Collection**: Users can view their bookmarked sessions with pagination
- **Unbookmark**: Users can remove bookmarks
- **Idempotent**: Bookmark actions are idempotent

#### Comments

- **Comment on Sessions**: Users can comment on public sessions (plain text, max 500 chars)
- **Comment Display**: Comments displayed with author info, timestamp, and proper formatting
- **Comment Deletion**: Comment owners and session owners can delete comments
- **Rate Limiting**: 20 comments per hour per user

### User Following

#### Follow/Unfollow

- **Follow Users**: Users can follow other users
- **Unfollow**: Users can unfollow users they previously followed
- **Follower Counts**: The athlete sees their own follower and following counts on the Dashboard; other athletes' counts are not shown (ADR-072)
- **Self-Follow Prevention**: Users cannot follow themselves (422 error)
- **Rate Limiting**: 50 follows per day per user

### Blocking

Added 2026-12-27 (ADR-071).

- **Block and Unblock**: Users can block another user and take it back; a block ends the follows between the two for good (ADR-074)
- **Stronger than Sharing**: While a block exists, neither can see the other's shared workouts, share links or comments (also not under a third athlete's workout), or comment on them
- **Own List**: Users see the athletes they have blocked, visible only to themselves; nobody learns that they were blocked

### Leaderboards

Added 2026-12-03 ([ADR-048](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-048-mvp-scope-share-and-clone.md)).

- **Opt-in**: Users appear on any leaderboard only after turning on "Show me on leaderboards" in privacy settings; the setting is off by default
- **Own Rank**: Users always see their own rank and points, visible only to themselves, whether or not they opted in
- **Scopes**: Global (every opted-in user) and Following (the viewer and the opted-in users they follow)
- **Periods**: Current calendar week or month
- **Ranked By**: Period points (ADR-034); never the Vibeform, Vibe balance or capability
- **Exclusions**: Only active accounts appear; accounts pending deletion, suspended or deleted never do
- **Immediate Effect**: Turning the setting off removes the user from every board on the next request

### Session Cloning

#### Clone Public Sessions

- **Clone to Planner**: Users can clone public sessions into their planner
- **Attribution Preserved**: Cloned sessions retain attribution to original creator
- **Modification Allowed**: Users can modify cloned sessions for their own use

### Content Moderation

#### Reporting

- **Report Content**: Users can report inappropriate sessions or comments, and public exercises, workouts and programs ([US-2.8](../d.User_stories/US-2.8-public-exercises-and-reports.md), not built yet)
- **Report Queue**: Reports appear in admin moderation queue
- **Rate Limiting**: 10 reports per day per user

## Related Epics

- [E3: Sharing & Community](../b.Epics/E3-sharing-and-community.md)

## Dependencies

### Technical Dependencies

- Feed aggregation system
- Real-time update system
- Content moderation system

### Feature Dependencies

- [FR-001: User Registration](./FR-001-user-registration.md) - User accounts
- [FR-002: Login & Session](./FR-002-login-and-session.md) - Authentication
- [FR-004: Planner](./FR-004-planner.md) - Session planning and cloning
- [FR-008: Admin & RBAC](./FR-008-admin-and-rbac.md) - Content moderation
- [FR-009: Profile & Settings](./FR-009-profile-and-settings.md) - User profiles and following
- [NFR-002: Privacy](./NFR-002-privacy.md) - Privacy controls

## Constraints

### Technical Constraints

- Feed response time p95 ≤400ms
- Nod count updates at once; the feed and Billboard reload straight after the server's answer
- Feed not kept in a shared cache, because it depends on the athlete (ADR-070)

### Business Constraints

- Default privacy is private
- Content moderation required
- Rate limiting to prevent abuse

## Assumptions

- Users want to share and discover content
- Community engagement is valuable
- Content moderation is necessary

## Risks & Issues

- **Risk**: Inappropriate content may be shared
- **Risk**: Spam or abuse may occur
- **Risk**: Privacy concerns with public sharing

## Open Questions

- Should there be content filtering?
- Should there be community guidelines?

## Related Requirements

- [FR-004: Planner](./FR-004-planner.md) - Session planning
- [FR-008: Admin & RBAC](./FR-008-admin-and-rbac.md) - Moderation
- [FR-009: Profile & Settings](./FR-009-profile-and-settings.md) - User profiles
- [FR-017: Age-based Access](./FR-017-age-based-access.md) - Adult-only sharing and comments
- [NFR-002: Privacy](./NFR-002-privacy.md) - Privacy controls
- [NFR-003: Performance](./NFR-003-performance.md) - Performance requirements

---

**Last Updated**: 2026-12-30  
**Next Review**: when the feed UI (#366) lands
