#!/usr/bin/env bash
# Puts a backup of the setup wizard back: database, uploads, sign-in keys and settings.
#
#   /srv/stacks/fitvibe/setup/restore.sh /srv/stacks/fitvibe/setup-backups/<time>
#
# Everything that came after the backup is lost. Start CD afterwards: it brings the restored
# database up to the version on main and starts the backend again.
set -euo pipefail
umask 077

STACK_DIR="$(dirname "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)")"
LIVE_ENV="${STACK_DIR}/.env"
BACKUP="${1:-}"

for file in database.dump media.tar keys.tar env; do
  [ -f "${BACKUP}/${file}" ] || {
    echo "Name a backup folder. ${BACKUP:-It} has no ${file}." >&2
    exit 1
  }
done

container() {
  docker ps -a --filter "label=com.docker.compose.project=fitvibe" \
    --filter "label=com.docker.compose.service=$1" \
    --filter "label=com.docker.compose.oneoff=False" --format '{{.ID}}' | head -n 1
}
backend="$(container backend)"
db="$(container db)"
image="$(docker inspect --format '{{.Config.Image}}' "${backend}")"

printf 'This replaces all current data with %s. Type RESTORE: ' "${BACKUP}"
read -r answer
[ "${answer}" = RESTORE ] || {
  echo "Nothing was changed." >&2
  exit 1
}

docker stop "${backend}" > /dev/null
# The variables belong to the container, which knows its own user and database
# shellcheck disable=SC2016
docker exec "${db}" sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -q \
  -c "DROP DATABASE IF EXISTS \"$POSTGRES_DB\" WITH (FORCE)" -c "CREATE DATABASE \"$POSTGRES_DB\""'
# shellcheck disable=SC2016
docker exec -i "${db}" sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --exit-on-error' \
  < "${BACKUP}/database.dump"
docker run --rm -i -u root --network none --volumes-from "${backend}" "${image}" \
  sh -c 'find /app/storage -mindepth 1 -delete && tar -C /app/storage -xf -' < "${BACKUP}/media.tar"
docker run --rm -i -u root --network none -v "${STACK_DIR}:/stack" "${image}" \
  tar -C /stack -xf - < "${BACKUP}/keys.tar"

# The old settings, but the password that the database server has now
password="$(grep '^POSTGRES_PASSWORD=' "${LIVE_ENV}")"
{
  grep -v '^POSTGRES_PASSWORD=' "${BACKUP}/env"
  printf '%s\n' "${password}"
} > "${LIVE_ENV}.new"
mv "${LIVE_ENV}.new" "${LIVE_ENV}"
[ "$(id -u)" -ne 0 ] || chown --reference="${STACK_DIR}" "${LIVE_ENV}"

echo "Restored. Now start CD on GitHub: Actions > CD > Run workflow, branch main."
