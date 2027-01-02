# FR-019 — Help and Visual Language

---

**Requirement ID**: FR-019  
**Type**: Functional Requirement  
**Title**: Help and Visual Language  
**Status**: Open  
**Priority**: Medium  
**Gate**: SILVER  
**Owner**: ENG/UX  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## Executive Summary

FitVibe shall explain its terms on an FAQ page, and use one icon library so that an icon always means the same.

## Business Context

- **Business Objective**: Athletes understand FitVibe without expert knowledge.
- **Target Users**: Everyone; the FAQ page can be read without signing in.

## Traceability

- **PRD Reference**: PRD §4 FR-12 Help and Visual Language
- **TDD Reference**: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md) §8

## Functional Requirements

### FAQ Page

- Questions are titles that open to show the answer, on a page like the legal pages.
- All questions and answers are available in the five languages (NFR-006).
- Terms that need an explanation, such as Vibe or RPE, link to their question.

### Icon Library

- Every icon in the athlete app and the Backoffice comes from one library.
- An icon has one meaning, and an action has one icon.

## Related Epic

- [E26: Help and Visual Language](../b.Epics/E26-help-and-visual-language.md)

## Dependencies

- [NFR-004: Accessibility](./NFR-004-a11y.md), [NFR-006: Internationalization](./NFR-006-i18n.md)

---

**Last Updated**: 2026-12-30
