# ADR-090: A Setup Wizard for Versions That Need One, and Version 0.14.0

**Date:** 2027-01-02
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-018 (CI/CD), ADR-038 (superadmin), ADR-050 (backups), ADR-051 (release flow), ADR-080, #785, #786, #788, `infra/setup/README.md`

---

## Context

- **Version numbers promised too much.** FitVibe was at 2.6.0, but it is not finished. The product owner wants to continue at 0.14.0 and keep 1.0.0 for the finished app.
- **A merge to `main` deploys at once.** Some releases need a decision or a new setting first. The security fixes #785 and #786 refuse to start with a short database password or without a metrics token. Nothing told the operator before the old backend was gone.
- **An empty database couldn't be deployed.** The backend doesn't start without its tables, and CD ran the migrations inside the running backend.
- **Nobody could become superadmin on the server.** The command needed `tsx`, which the production image doesn't have. Without a superadmin, nobody can appoint administrators or legal officers.

## Decision

1. **The version is 0.14.0.** It replaces 2.7.0, which was never released. 1.0.0 is the finished app.
2. **`infra/setup/version` names the last version that needs a setup.** CD compares it with the server's `setup-version`. If they differ, it changes nothing in the running app and names the command. Ordinary releases still deploy by themselves.
3. **A setup is due for every major version and for every release that needs a new or changed setting.** The version number alone isn't enough: 0.14.0 needs one, too.
4. **A wizard on the server goes through the setup.** It keeps the data by default, and can start empty or set up a new server. It changes nothing before a summary is confirmed, and makes a backup first. Starting empty needs the typed word `DELETE`.
5. **The backend owns the rules for settings.** The wizard asks the new version's image what is wrong. So there is no second list that can drift apart.
6. **CD still deploys.** It verifies signatures and is the only way to production. It now prepares the database in one-off containers while the backend is stopped.
7. **The setup ends with a superadmin.** The conditions of ADR-038 stay: an active administrator with verified two-factor sign-in, only once, with an audit entry. Every deployment warns if there is none.

## Consequences

- **The next merge to `main` doesn't deploy.** The CD run fails on purpose until the wizard has run.
- **FitVibe is offline while the migrations run,** and from the wizard's last step if the data is deleted or the database password changes.
- **If a migration fails, the backend stays stopped.** Before, the new one ran on a half-changed database.
- **The image tags and releases v1.0.0 to v2.6.0 are higher than 0.14.0.** CD isn't affected, because it uses digests. What happens to them is not decided here.
- **Backend:** `dist/setup.js` holds the setup commands. `auth:create-admin` and `auth:bootstrap-superadmin` run the same code; the two scripts in `apps/backend/scripts` are gone.
- **The integrity check accepts the built-in administrator as a superadmin.** Before, promoting that account would have made the next deployment fail.
- **Frontend and database schema:** unchanged.

## Alternatives Considered

| Option                                   | Reason Rejected                                                                           |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| A script for this one reset              | 1.0.0 needs the same again, and a deletion that is used once is never tested              |
| Only major versions need a setup         | New settings also come with smaller versions, as in 0.14.0                                |
| The wizard deploys by itself             | A second way to production, without the signature check                                   |
| Two-factor setup in the terminal         | The secret would appear in the terminal; the app already has this step                    |
| Make the built-in `admin` the superadmin | Its email address doesn't exist, so it can't reset a password, and its name is well known |
| Merge all migrations into one for 0.14.0 | Much risk for no gain; an empty database takes seconds                                    |

## Evidence

- `tests/infra/setup-wizard.e2e.mjs`: new server, keeping the data, starting empty, and restoring a backup, with the real script of `cd.yml`
- `tests/backend/config/production-settings.test.ts`
- `tests/backend/integration/bootstrap-admin.integration.test.ts`
- `tests/qa/ci-cd-contract.test.cjs`
