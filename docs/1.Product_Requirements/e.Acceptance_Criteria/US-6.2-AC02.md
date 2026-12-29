# US-6.2-AC02: Backup Deletion Propagation

---

**AC ID**: US-6.2-AC02  
**Story ID**: [US-6.2](../d.User_stories/US-6.2-account-deletion.md)  
**Status**: Proposed  
**Priority**: High  
**Test Method**: Ops review  
**Created**: 2025-01-21  
**Updated**: 2025-01-21

---

## Criterion

> **Amended 2026-12-03 ([ADR-050](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-050-no-backups-in-the-mvp-and-account-deletion.md)):** the MVP schedules no backups (#122–#124 are deferred). Until scheduled backups exist, the criterion is met by showing that none are configured and that the operator docs say so, including the 14-day limit for manual dumps. The original wording applies in full once backups are scheduled.

Account deletion propagates to backups within ≤14 days (configurable, `backup_erasure_days` on the Legal page, ADR-080) once scheduled backups exist; while none exist, no backup is configured and the operator documentation states this and limits manual dumps to the same period; a deletion receipt is issued in the audit log.

**SMART Criteria Checklist**:

- **Specific**: Clear backup deletion timing and audit requirement
- **Measurable**: Deletion propagates within ≤14 days, audit log entry created
- **Achievable**: Standard backup deletion pattern
- **Relevant**: GDPR compliance and data protection
- **Time-bound**: ≤14 days propagation

## Test Method

Ops review of deletion pipeline and backup verification.

## Evidence Required

- Deletion pipeline logs (the `delete_scheduled` audit entry and the retention sweep purging the account)
- Until backups are scheduled: the deployment configuration showing no backup job, and the statement in `infra/scripts/README.md` and `infra/docker/prod/README.md`
- Once backups are scheduled: backup verification

## Verification

- [ ] Criterion is specific and measurable
- [ ] Test method is appropriate
- [ ] Evidence requirements are clear

## Related Artifacts

- **Story**: [US-6.2](../d.User_stories/US-6.2-account-deletion.md)
- **Epic**: [E6](../b.Epics/E6-privacy-and-gdpr.md)
- **Requirement**: [NFR-002](../a.Requirements/NFR-002-privacy.md)
- **PRD Reference**: PRD §Privacy
- **TDD Reference**: TDD §Privacy

---

**Last Updated**: 2026-12-03  
**Verified By**: {Name/Team}  
**Verified Date**: {YYYY-MM-DD}
