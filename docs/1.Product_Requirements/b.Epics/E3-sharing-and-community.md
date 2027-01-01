# Epic 3: Sharing & Community

---

**Epic ID**: E3  
**Requirement ID**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)  
**Title**: Sharing & Community  
**Status**: Progressing  
**Priority**: Medium  
**Gate**: SILVER  
**Estimated Total Effort**: 15-20 story points  
**Created**: 2025-01-20  
**Updated**: 2026-12-30

> **Status corrected 2026-11-29: Done → Progressing.** The `/api/v1/feed` backend exists (feed, clone, publish, bookmarks, comments, reports, follows, blocks, leaderboard), and the feed lives on Home (News feed and Billboard in the Figma Home; `/feed` is a retired route that redirects to Home). Home's feed cards open a dialog to copy, bookmark, comment and report (PR #714). US-3.1–US-3.8 acceptance criteria are still Proposed in the AC index, and nods replace likes for the MVP. Execution: #366, #273, #361, #383.

> **Status corrected 2026-12-28: Progressing → Done.** Every criterion of US-3.1 to US-3.11 is Verified; each one names its tests and CI run.

> **Reopened 2026-12-30: Done → Progressing.** The nod replaces the bookmark ([ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md), US-3.12). US-3.1 to US-3.11 stay as verified.

---

## Description

Enable users to share their training sessions, discover content from others, and engage with the community through likes, bookmarks, comments, following features, and session cloning while maintaining robust privacy controls and content moderation capabilities.

## Business Value

Fosters community engagement and knowledge sharing, increasing user retention and platform value. Social features create network effects that make the platform more valuable as more users join.

## Related Activities

- [E3-A1: Public Feed Implementation](../c.Activities/E3-A1-public-feed-implementation.md)
- [E3-A2: Session Visibility Controls](../c.Activities/E3-A2-session-visibility-controls.md)
- [E3-A3: Social Engagement Features](../c.Activities/E3-A3-social-engagement-features.md)
- [E3-A4: Comments System](../c.Activities/E3-A4-comments-system.md)
- [E3-A5: User Following System](../c.Activities/E3-A5-user-following-system.md)
- [E3-A6: Session Cloning](../c.Activities/E3-A6-session-cloning.md)
- [E3-A7: Content Moderation](../c.Activities/E3-A7-content-moderation.md)
- [E3-A8: Social Features Testing](../c.Activities/E3-A8-social-features-testing.md)

## Related User Stories

- [US-3.1: Public Feed](../d.User_stories/US-3.1-public-feed.md)
- [US-3.2: Session Visibility](../d.User_stories/US-3.2-session-visibility.md)
- [US-3.3: Nods & Bookmarks](../d.User_stories/US-3.3-likes-bookmarks.md)
- [US-3.4: Comments](../d.User_stories/US-3.4-comments.md)
- [US-3.5: User Following](../d.User_stories/US-3.5-user-following.md)
- [US-3.6: Session Cloning](../d.User_stories/US-3.6-session-cloning.md)
- [US-3.7: Content Reporting](../d.User_stories/US-3.7-content-reporting.md)
- [US-3.8: Social Testing](../d.User_stories/US-3.8-social-testing.md)
- [US-3.9: Leaderboards](../d.User_stories/US-3.9-leaderboards.md)
- [US-3.10: Blocking Athletes](../d.User_stories/US-3.10-blocking-athletes.md)
- [US-3.11: Share Links](../d.User_stories/US-3.11-share-links.md)
- [US-3.12: One Nod That Also Bookmarks](../d.User_stories/US-3.12-one-nod-that-also-bookmarks.md)

## Dependencies

### Epic Dependencies

- [FR-011: Sharing & Community](../a.Requirements/FR-011-sharing-and-community.md): Parent requirement
- [FR-001: User Registration](../a.Requirements/FR-001-user-registration.md): User accounts
- [FR-002: Login & Session](../a.Requirements/FR-002-login-and-session.md): Authentication
- [FR-004: Planner](../a.Requirements/FR-004-planner.md): Session planning and cloning
- [FR-008: Admin & RBAC](../a.Requirements/FR-008-admin-and-rbac.md): Content moderation
- [FR-009: Profile & Settings](../a.Requirements/FR-009-profile-and-settings.md): User profiles and following
- [NFR-002: Privacy](../a.Requirements/NFR-002-privacy.md): Privacy controls

### Blocking Dependencies

{Note: Blocking dependencies will be identified as activities are defined}

## Success Criteria

- Users can share sessions with proper privacy controls
- Public feed is accessible and performant (p95 ≤400ms)
- Social engagement features (likes, comments, bookmarks, following) work correctly
- Session cloning preserves attribution
- Content moderation system is effective
- Rate limiting prevents abuse

## Risks & Mitigation

- **Risk**: Inappropriate content may be shared
  - **Mitigation**: Content moderation system and reporting mechanisms
- **Risk**: Spam or abuse may occur
  - **Mitigation**: Rate limiting and automated detection
- **Risk**: Privacy concerns with public sharing
  - **Mitigation**: Privacy-by-default and clear privacy controls

---

**Last Updated**: 2026-12-30  
**Next Review**: when the feed UI (#366) lands
