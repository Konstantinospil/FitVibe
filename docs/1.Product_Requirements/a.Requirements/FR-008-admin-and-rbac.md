# FR-008 — Admin & RBAC

---

**Requirement ID**: FR-008  
**Type**: Functional Requirement  
**Title**: Admin & RBAC  
**Status**: Done  
**Priority**: High  
**Gate**: GOLD  
**Owner**: ENG/QA  
**Created**: 2025-11-21  
**Updated**: 2026-09-25

---

## Executive Summary

This functional requirement specifies admin & rbac capabilities that the system must provide.

Enable administrative control and role-based access control for platform management.

## Business Context

- **Business Objective**: Enable administrative control and role-based access control for platform management.
- **Success Criteria**: Admins can manage users and content with proper authorization and audit logging.
- **Target Users**: Administrators, support users, and coaches where explicitly authorized

## Traceability

- **PRD Reference**: PRD §Admin
- **TDD Reference**: TDD §RBAC

## Functional Requirements

### Role-Based Access Control

The system shall provide RBAC with the following capabilities:

- **Roles**: Canonical role codes are `athlete`, `coach`, `support`, `legal_officer`, `admin`, and `superadmin`; unauthenticated access is not a role
- **Legal Officer**: Changes legal texts and values with a legal effect, and sees nothing else of the Backoffice ([ADR-080](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-080-legal-values-and-texts-in-the-backoffice.md)). Superadmins may do the same, administrators may not
- **Route Guards**: Route guards deny access appropriately with 403 Forbidden
- **JWT Claims**: Authorization uses the canonical scalar `role` claim and server-side authorization checks
- **Middleware Enforcement**: Middleware rejects tokens missing required role
- **No Information Leakage**: Error messages do not leak role information

### Administrative Surfaces

Administrative functionality may be exposed through both the authenticated product administration routes and the dedicated Backoffice application. They are two presentation surfaces over the same authorization, audit, and domain rules; neither surface may invent a separate permission model.

The Backoffice is the preferred surface for operational administration such as user management, translations/legal-content administration, system settings, messages, and operational controls. Product-facing administration may remain where it belongs naturally in the user application.

### Admin Actions

- **Confirmation**: Destructive/high-impact admin actions require explicit confirmation appropriate to their risk.
- **Audit Logging**: All state-changing administrative actions are audit-logged.
- **User Management**: Authorized administrators/support users can manage user state within their role permissions.
- **Content Moderation**: Authorized administrators can moderate content where the corresponding product capability exists.
- **Authoritative Publication**: Where versioned legal or other authoritative content is published, Backoffice workflows must preserve draft/snapshot/publication history rather than mutating the meaning of previously published versions.

### Security

- **Second Factor**: Both surfaces ask an account with two-factor sign-in for its code or a backup code (#813)
- **Authorization Checks**: All admin endpoints enforce role=admin; endpoints for legal values, drafts and publications enforce role=legal_officer
- **No IDOR**: No Insecure Direct Object Reference vulnerabilities
- **Audit Trail**: Complete audit trail for all admin actions

## Related Epics

- [E16: Admin & RBAC](../b.Epics/E16-admin-and-rbac.md)

## Dependencies

### Technical Dependencies

- JWT token system
- Middleware system
- Audit logging system

### Feature Dependencies

- [FR-001: User Registration](./FR-001-user-registration.md) - User accounts
- [FR-002: Login & Session](./FR-002-login-and-session.md) - Authentication
- [NFR-001: Security](./NFR-001-security.md) - Security requirements

## Constraints

### Technical Constraints

- Role checks must be fast (<10ms)
- Audit logging must not impact performance
- 2-step confirmation required for destructive actions

### Business Constraints

- Admin actions must be transparent
- Role assignments must be secure

## Assumptions

- Administrators are trusted users
- Role assignments are managed securely
- Audit logs are reviewed regularly

## Risks & Issues

- **Risk**: Unauthorized access to admin functions
- **Risk**: Admin actions may affect many users
- **Risk**: Audit logs may grow very large

## Open Questions

- Should there be role hierarchies?
- Should coaches have limited admin capabilities?

## Related Requirements

- [FR-001: User Registration](./FR-001-user-registration.md) - User management
- [FR-002: Login & Session](./FR-002-login-and-session.md) - Authentication
- [FR-006: Gamification](./FR-006-gamification.md) - Points adjustment
- [NFR-001: Security](./NFR-001-security.md) - Security requirements

---

**Last Updated**: 2026-09-25  
**Next Review**: 2026-10-25
