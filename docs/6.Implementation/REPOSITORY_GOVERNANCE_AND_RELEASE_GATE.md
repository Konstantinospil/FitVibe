# Repository Governance and Release Gate

**Phase:** 22  
**Issue:** #269

## Branch policy

`main` is the release branch. A production release is valid only when the exact `main` commit:

1. is associated with a merged pull request targeting `main`;
2. passes the full mandatory CI workflow;
3. produces signed immutable image digests;
4. is selected by the CD workflow from a successful `main` CI run.

The CI `Release Governance` job fails a `main` push that is not associated with a merged pull request. The CD workflow only accepts successful `main` CI runs, so a failed governance/quality run cannot produce a production deployment.

`dev` is the integration branch. It is not a release branch, so CI does not check merged-PR provenance there; the ruleset below asks for a pull request. Pull requests into `dev` still run the complete CI quality gates.

## GitHub repository settings

A GitHub ruleset protects `main` and `dev`: changes reach both branches only through a pull request. The ruleset is kept in the repository settings on GitHub, not in this repository.

The workflow-level release gate stays the control that is kept in code. The ruleset adds to it and doesn't replace it:

- direct pushes to `main` cannot obtain a successful release CI result without merged-PR provenance;
- image build/publication depends on Release Governance and all mandatory QA/deployment gates;
- production CD accepts only successful `main` CI artifacts.

## Mandatory CI contract

The release path retains lint/typecheck, backend/frontend/database tests, coverage, backend integration, API/OpenAPI contract validation, security, accessibility, Lighthouse, performance, metrics/i18n checks, the production deployment contract, and release-governance provenance.

Visual regression runs in every CI run but is **advisory** since 24 October 2026 (`17fe8cb8`): a difference gives a warning in the QA Summary and blocks nothing. Issue #558 holds the work to make it blocking again.

The QA Summary depends on all mandatory gates. Production image builds depend on the same gates and therefore cannot run when one of them fails.

## Deployment contract

`infra/docker/prod/compose.yml` is the only production Compose template. `scripts/validate-production-compose.sh` verifies that:

- no duplicate production Compose template exists;
- CD installs that exact file from the deployed commit;
- the Compose model resolves successfully;
- required services/dependencies and persistence volumes exist;
- no service depends on itself;
- every production image is pinned by a full SHA-256 digest.

CD repeats immutable-image validation on the production host before pulling or starting services.
