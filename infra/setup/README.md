# Setup wizard

Some versions need more than a new image: a new setting, a decision, or a fresh start. For those, CD stops before it changes anything and asks you to run the wizard on the server ([ADR-090](../../docs/2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-090-setup-wizard-and-version-0-14-0.md)).

## Use it

1. Merge `dev` into `main`. If a setup is due, the CD run fails with "Nothing was deployed" and names the command.
2. Run it on the server, as the user that CD uses:

   ```bash
   /srv/stacks/fitvibe/setup/wizard.sh
   ```

3. Answer the questions. Nothing on the server changes before you confirm the summary.
4. Start CD again: **Actions > CD > Run workflow**, branch `main`. The wizard waits. If the GitHub CLI is signed in on the server, it offers to start CD for you.
5. Create the superadmin when the wizard asks for it. You need a browser and an authenticator app.

`wizard.sh --check` only reports what is missing. You can stop the wizard at any time and run it again.

## What it does

- **Keep all data** (default): asks for missing or refused settings and creates new secrets where they are too weak. The sign-in keys and the key for two-factor sign-in stay.
- **Start empty:** deletes the database, Redis and all uploads after you type `DELETE`, and creates all secrets and keys anew. Addresses and mail settings stay.
- **New server:** starts when there is no FitVibe yet. CD has to run once first, because it puts the wizard on the server.

Ports stay as they are in `compose.yml`: 80, 8081, and 4000 on the server itself.

## Superadmin

Only a superadmin can appoint administrators and legal officers. The wizard isn't finished until one exists, and every deployment warns if none does. It creates your own administrator account, waits until you have set up two-factor sign-in, and then makes it the superadmin (ADR-038). The built-in account `admin` stays an ordinary administrator.

## Backups

Before it changes an installed server, the wizard saves the database, uploads, `.env` and keys in `/srv/stacks/fitvibe/setup-backups`. `backoffice-texts.sql` holds the legal texts, legal values and translations, to look them up without restoring everything.

The backups hold personal data and secrets and are not encrypted. Delete them when you no longer need them, at the latest after `backup_erasure_days` (ADR-050).

To go back to one:

```bash
/srv/stacks/fitvibe/setup/restore.sh /srv/stacks/fitvibe/setup-backups/<time>
```

Then start CD. It brings the restored database up to the version on `main`.

## For developers

- **`version`** names the last version that needed a setup. CD compares it with `/srv/stacks/fitvibe/setup-version`. Raise it to the new version when a release needs a new or changed setting. A new major version always needs it; a contract test checks that.
- **`production.env.example`** is the template for a new server.
- **Rules for settings** are in `apps/backend/src/config/production-settings.ts`, which uses the server's own checks. The wizard has no rules of its own.
- **Test:** `tests/infra/setup-wizard.e2e.mjs` runs the wizard and the script of `cd.yml` against a real stack. It deletes the FitVibe stack on the machine it runs on.
