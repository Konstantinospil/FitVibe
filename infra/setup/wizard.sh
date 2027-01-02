#!/usr/bin/env bash
# Prepares a production server for a version that needs more than a new image (ADR-090).
#
# A deployment puts this file, the version's compose.yml and its image references into
# /srv/stacks/fitvibe/setup and stops if the setup is due. Then run:
#
#   /srv/stacks/fitvibe/setup/wizard.sh           go through the setup
#   /srv/stacks/fitvibe/setup/wizard.sh --check   only report, change nothing
#
# Nothing on the server changes before you confirm the summary. It can be run again at any time.
set -euo pipefail
umask 077

SETUP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STACK_DIR="$(dirname "${SETUP_DIR}")"
COMPOSE_FILE_PATH="${SETUP_DIR}/compose.yml"
DRAFT_DIR="${STACK_DIR}/setup-draft"
DRAFT_ENV="${DRAFT_DIR}/.env"
LIVE_ENV="${STACK_DIR}/.env"
DONE_FILE="${STACK_DIR}/setup-version"
BACKUP_ROOT="${STACK_DIR}/setup-backups"
DATABASE_VOLUME="fitvibe_db_data"
STORAGE_ROOT="/app/storage"
HEALTH_URL="http://127.0.0.1:4000/health"
POLL_SECONDS=5
SECRET_BYTES=32

MODE=""
NEW_KEYS=0
PASSWORD_CHANGED=0

say() { printf '%s\n' "$*"; }
title() { printf '\n== %s\n' "$*"; }
fail() {
  printf 'Stopped: %s\n' "$*" >&2
  exit 1
}

# --- Questions -------------------------------------------------------------

# ask <variable> <question> [default]. The caller must not name its variable typed_line.
ask() {
  local typed_line
  printf '%s: ' "$2${3:+ [$3]}"
  read -r typed_line || fail "no answer."
  printf -v "$1" '%s' "${typed_line:-${3:-}}"
}

ask_required() {
  while :; do
    ask "$@"
    [ -z "${!1}" ] || return 0
    say "Please enter a value."
  done
}

# Keeps the answer off the screen
ask_hidden() {
  local typed_line
  printf '%s: ' "$2"
  read -r -s typed_line || fail "no answer."
  printf '\n'
  printf -v "$1" '%s' "${typed_line}"
}

ask_yes() {
  local reply
  ask reply "$1 (y/n)" "${2:-n}"
  [[ "${reply}" == [yY]* ]]
}

# --- Settings files --------------------------------------------------------

has_setting() { grep -qE "^[[:space:]]*$2=" "$1"; }

get_setting() {
  local value
  value="$(sed -nE "s/^[[:space:]]*$2=(.*)$/\1/p" "$1" | tail -n 1)"
  case "${value}" in
    \'*) value="${value#\'}"; value="${value%%\'*}" ;;
    \"*) value="${value#\"}"; value="${value%%\"*}" ;;
    *) value="$(printf '%s' "${value}" | sed -E 's/(^|[[:space:]]+)#.*$//; s/[[:space:]]+$//')" ;;
  esac
  printf '%s' "${value}"
}

storable() { [[ "$1" != *"'"* ]]; }

# Single quotes keep Compose from reading $ or # in a value. Every other line stays as it is.
set_setting() {
  local file="$1" name="$2" value="$3"
  storable "${value}" || fail "${name} can't contain a single quote."
  [[ "${value}" =~ ^[A-Za-z0-9_.:/@,+=-]*$ ]] || value="'${value}'"
  SETTING_LINE="${name}=${value}" awk -v name="${name}" '
    { line = $0; sub(/^[ \t]+/, "", line) }
    index(line, name "=") == 1 { if (!done) print ENVIRON["SETTING_LINE"]; done = 1; next }
    { print }
    END { if (!done) print ENVIRON["SETTING_LINE"] }
  ' "${file}" > "${file}.new"
  mv "${file}.new" "${file}"
}

remove_setting() {
  sed -i -E "/^[[:space:]]*$2=/d" "$1"
}

setting_names() { sed -nE 's/^[[:space:]]*(# )?([A-Z][A-Z0-9_]*)=.*/\2/p' "$1" | sort -u; }

new_secret() { head -c "${SECRET_BYTES}" /dev/urandom | od -An -tx1 | tr -d ' \n'; }

# --- Docker ----------------------------------------------------------------

compose() {
  local env_file="$1"
  shift
  local keys=()
  [ ! -f "${DRAFT_DIR}/compose.keys.yml" ] || [ "${env_file}" != "${DRAFT_ENV}" ] ||
    keys=(-f "${DRAFT_DIR}/compose.keys.yml")
  FITVIBE_ENV_FILE="${env_file}" docker compose --progress quiet --project-name fitvibe \
    --env-file "${env_file}" -f "${COMPOSE_FILE_PATH}" "${keys[@]}" "$@"
}

# The new version's backend image, with the settings of a file and without the other services
backend_once() {
  local env_file="$1"
  shift
  compose "${env_file}" run --rm --no-deps -T "$@" < /dev/null
}

# The same image as root, for files that belong to the backend's user
files_as_root() {
  docker run --rm -u root --network none -v "${STACK_DIR}:/stack" "${BACKEND_IMAGE}" "$@"
}

running() {
  docker ps --filter "label=com.docker.compose.project=fitvibe" \
    --filter "label=com.docker.compose.service=$1" \
    --filter "label=com.docker.compose.oneoff=False" --format '{{.ID}}' | head -n 1
}

is_deployed() {
  local backend
  backend="$(running backend)"
  [ -n "${backend}" ] &&
    [ "$(docker inspect --format '{{.Config.Image}}' "${backend}")" = "${BACKEND_IMAGE}" ] &&
    curl -fsS -o /dev/null "${HEALTH_URL}" 2> /dev/null
}

# --- Steps -----------------------------------------------------------------

load_release() {
  [ -f "${SETUP_DIR}/images.env" ] && [ -f "${COMPOSE_FILE_PATH}" ] ||
    fail "this copy has no release. Let a deployment run first; it puts the wizard into ${STACK_DIR}/setup."
  set -a
  # shellcheck source=/dev/null
  . "${SETUP_DIR}/images.env"
  set +a
  SETUP_VERSION="$(cat "${SETUP_DIR}/version")"
  docker compose version > /dev/null 2>&1 || fail "Docker with the Compose plugin is needed."
  docker info > /dev/null 2>&1 || fail "Docker isn't running, or this user may not use it."
  docker image inspect "${BACKEND_IMAGE}" > /dev/null 2>&1 || docker pull "${BACKEND_IMAGE}"
}

find_installation() {
  if [ -n "$(running db)" ]; then
    INSTALLED=1
    [ -f "${LIVE_ENV}" ] || fail "the database runs, but ${LIVE_ENV} is missing."
  elif docker volume inspect "${DATABASE_VOLUME}" > /dev/null 2>&1; then
    fail "there is a database, but it isn't running. Start the stack first, so it can be backed up."
  else
    INSTALLED=0
  fi
}

check_ports() {
  local port
  command -v ss > /dev/null || return 0
  # Port numbers hold no spaces
  # shellcheck disable=SC2013
  for port in $(sed -nE 's/^ +- "(127\.0\.0\.1:)?([0-9]+):[0-9]+"$/\2/p' "${COMPOSE_FILE_PATH}"); do
    [ -z "$(ss -Hltn "sport = :${port}")" ] || fail "port ${port} is used by another program."
  done
}

find_problems() {
  local output options=()
  [ "${MODE}" = keep ] || options=(--new-database)
  output="$(backend_once "$1" backend node dist/setup.js check-settings "${options[@]}")" ||
    fail "the settings couldn't be checked."
  grep -q '^checked' <<< "${output}" || fail "the settings couldn't be checked."
  PROBLEMS="$(grep '^problem' <<< "${output}" || true)"
}

show_problems() {
  while IFS=$'\t' read -r _ name message; do
    [ -z "${message}" ] || say "- ${name}: ${message}"
  done <<< "${PROBLEMS}"
}

set_address() {
  local address backoffice secure=true
  ask_required address "Address athletes open, for example http://fitvibe.example"
  address="${address%/}"
  ask backoffice "Address of the Backoffice" "$(sed -E 's#^(https?://[^/:]+).*#\1:8081#' <<< "${address}")"
  [[ "${address}" == https://* ]] || secure=false
  set_setting "${DRAFT_ENV}" FRONTEND_URL "${address}"
  set_setting "${DRAFT_ENV}" APP_BASE_URL "${address}"
  set_setting "${DRAFT_ENV}" ALLOWED_ORIGINS "${address},${backoffice%/}"
  set_setting "${DRAFT_ENV}" CSRF_ALLOWED_ORIGINS "${address},${backoffice%/}"
  set_setting "${DRAFT_ENV}" COOKIE_DOMAIN ""
  set_setting "${DRAFT_ENV}" COOKIE_SECURE "${secure}"
}

set_email() {
  local value
  if ! ask_yes "Send email? Without it nobody can confirm an account or reset a password" y; then
    set_setting "${DRAFT_ENV}" EMAIL_ENABLED false
    return
  fi
  set_setting "${DRAFT_ENV}" EMAIL_ENABLED true
  ask_required value "Mail server"
  set_setting "${DRAFT_ENV}" SMTP_HOST "${value}"
  ask value "Port" 587
  set_setting "${DRAFT_ENV}" SMTP_PORT "${value}"
  if [ "${value}" = 465 ]; then value=true; else value=false; fi
  set_setting "${DRAFT_ENV}" SMTP_SECURE "${value}"
  ask_required value "User name"
  set_setting "${DRAFT_ENV}" SMTP_USER "${value}"
  ask value "Sender address" "${value}"
  set_setting "${DRAFT_ENV}" SMTP_FROM_EMAIL "${value}"
  set_setting "${DRAFT_ENV}" SMTP_PASS ""
}

solve_problem() {
  local name="$1" message="$2" value
  case "${name}" in
    POSTGRES_PASSWORD | TOTP_ENCRYPTION_KEY | METRICS_TOKEN | ADMIN_PASSWORD)
      say "${name}: ${message}"
      ask_yes "Create a new value for ${name}?" y || fail "${name} needs another value."
      set_setting "${DRAFT_ENV}" "${name}" "$(new_secret)"
      ;;
    FRONTEND_URL) set_address ;;
    COOKIE_SECURE)
      say "${message}"
      ask_yes "Is this server reachable only from a private network?" n ||
        fail "set up https first, then enter an address that starts with https://."
      set_setting "${DRAFT_ENV}" COOKIE_SECURE false
      ;;
    SMTP_PASS)
      ask_hidden value "Password of the mail server (not shown)"
      while ! storable "${value}"; do
        ask_hidden value "It can't contain a single quote. Another password"
      done
      set_setting "${DRAFT_ENV}" SMTP_PASS "${value}"
      ;;
    SMTP_USER)
      ask_required value "User name of the mail server"
      set_setting "${DRAFT_ENV}" SMTP_USER "${value}"
      ;;
    *) fail "${message} Correct ${LIVE_ENV} by hand and start again." ;;
  esac
}

choose_mode() {
  local choice
  if [ "${INSTALLED}" -eq 0 ]; then
    say "FitVibe isn't installed here yet. This sets up a new server."
    check_ports
    MODE=first
    return
  fi
  say "1) Keep all data"
  say "2) Start empty: deletes all accounts, workouts, photos and texts changed in the Backoffice"
  ask choice "Your choice" 1
  case "${choice}" in
    1) MODE=keep ;;
    2) MODE=empty ;;
    *) fail "please answer 1 or 2." ;;
  esac
}

# New keys, or a copy of the ones in use, where the settings check can read them
prepare_keys() {
  if [ "${MODE}" = keep ] && [ -d "${STACK_DIR}/keys" ]; then
    return
  fi
  NEW_KEYS=1
  files_as_root sh -c 'node dist/setup.js create-keys /stack/setup-draft/keys &&
    chown -R nodeapp:nodeapp /stack/setup-draft/keys' > /dev/null || fail "no keys were created."
  for name in JWT_PRIVATE_KEY JWT_PUBLIC_KEY JWT_PRIVATE_KEY_PATH JWT_PUBLIC_KEY_PATH; do
    remove_setting "${DRAFT_ENV}" "${name}"
  done
  cat > "${DRAFT_DIR}/compose.keys.yml" <<YAML
services:
  backend:
    volumes:
      - type: bind
        source: ${DRAFT_DIR}/keys
        target: /app/keys
        read_only: true
YAML
}

prepare_settings() {
  local name
  files_as_root rm -rf /stack/setup-draft
  mkdir -p "${DRAFT_DIR}"
  if [ -f "${LIVE_ENV}" ]; then
    cp "${LIVE_ENV}" "${DRAFT_ENV}"
  else
    cp "${SETUP_DIR}/production.env.example" "${DRAFT_ENV}"
  fi
  if [ "${MODE}" != keep ]; then
    for name in POSTGRES_PASSWORD TOTP_ENCRYPTION_KEY ADMIN_PASSWORD; do
      set_setting "${DRAFT_ENV}" "${name}" "$(new_secret)"
    done
    [ -z "$(get_setting "${DRAFT_ENV}" METRICS_TOKEN)" ] ||
      set_setting "${DRAFT_ENV}" METRICS_TOKEN "$(new_secret)"
  elif [ -z "$(get_setting "${DRAFT_ENV}" POSTGRES_PASSWORD)" ]; then
    fail "POSTGRES_PASSWORD is missing in ${LIVE_ENV}."
  fi
  prepare_keys
  [ -n "$(get_setting "${DRAFT_ENV}" EMAIL_ENABLED)" ] || set_email

  while :; do
    find_problems "${DRAFT_ENV}"
    [ -n "${PROBLEMS}" ] || break
    IFS=$'\t' read -r _ name message <<< "${PROBLEMS%%$'\n'*}"
    solve_problem "${name}" "${message}"
  done

  if [ "${INSTALLED}" -eq 1 ] && [ "$(get_setting "${DRAFT_ENV}" POSTGRES_PASSWORD)" != \
    "$(get_setting "${LIVE_ENV}" POSTGRES_PASSWORD)" ]; then
    PASSWORD_CHANGED=1
    # Would still hold the old password; Compose passes the connection to the backend
    remove_setting "${DRAFT_ENV}" DATABASE_URL
  fi
}

show_summary() {
  local name known changed=""
  title "Summary"
  case "${MODE}" in
    keep) say "Data: kept" ;;
    empty) say "Data: EVERYTHING IS DELETED after a backup" ;;
    first) say "Data: new, empty database" ;;
  esac
  for name in $(setting_names "${DRAFT_ENV}"); do
    if [ ! -f "${LIVE_ENV}" ] ||
      [ "$(get_setting "${DRAFT_ENV}" "${name}")" != "$(get_setting "${LIVE_ENV}" "${name}")" ]; then
      [ -z "$(get_setting "${DRAFT_ENV}" "${name}")" ] || changed+=" ${name}"
    fi
  done
  say "New or changed settings:${changed:- none}"
  [ "${NEW_KEYS}" -eq 0 ] || say "Sign-in keys: new"
  if [ -f "${LIVE_ENV}" ]; then
    known="$(setting_names "${SETUP_DIR}/production.env.example")"
    name="$(grep -E '^[[:space:]]*[A-Z]' "${DRAFT_ENV}" | setting_names /dev/stdin |
      grep -vxF "${known}" | tr '\n' ' ' || true)"
    [ -z "${name}" ] || say "Not in this version's template, kept: ${name}"
  fi
  [ "${INSTALLED}" -eq 0 ] || say "Backup: ${BACKUP_ROOT}"
  if [ "${MODE}" = empty ] || [ "${PASSWORD_CHANGED}" -eq 1 ]; then
    say "FitVibe is offline from the next step until the deployment has finished."
  fi
}

confirm() {
  local answer
  if [ "${MODE}" = empty ]; then
    ask answer "Type DELETE to delete all data and go on"
    [ "${answer}" = DELETE ] || fail "nothing was changed."
  else
    ask_yes "Apply this?" || fail "nothing was changed."
  fi
}

back_up() {
  local target db size free
  target="${BACKUP_ROOT}/$(date -u +%Y%m%dT%H%M%SZ)"
  db="$(running db)"
  title "Backup"
  mkdir -p "${target}"
  size="$(docker exec "${db}" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc \
    "SELECT pg_database_size(current_database()) / 1024"')"
  size=$((size + $(backend_once "${LIVE_ENV}" -u root backend du -sk "${STORAGE_ROOT}" | cut -f1)))
  free="$(df -Pk "${target}" | awk 'NR == 2 { print $4 }')"
  [ "${free}" -gt "${size}" ] || fail "the backup needs ${size} KB, but only ${free} KB are free."

  docker exec "${db}" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
    > "${target}/database.dump" || fail "the database backup failed. Nothing was changed."
  docker exec -i "${db}" pg_restore --list < "${target}/database.dump" > /dev/null ||
    fail "the database backup can't be read. Nothing was changed."
  # To look up texts and values changed in the Backoffice without restoring everything
  docker exec "${db}" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --data-only --inserts \
    -t "legal_*" -t parameter_versions -t translations' > "${target}/backoffice-texts.sql" ||
    fail "the texts couldn't be saved. Nothing was changed."
  backend_once "${LIVE_ENV}" -u root backend tar -C "${STORAGE_ROOT}" -cf - . > "${target}/media.tar" ||
    fail "the backup of the photos failed. Nothing was changed."
  tar -tf "${target}/media.tar" > /dev/null || fail "the photo backup can't be read. Nothing was changed."
  cp "${LIVE_ENV}" "${target}/env"
  [ ! -d "${STACK_DIR}/keys" ] ||
    files_as_root tar -C /stack -cf - keys > "${target}/keys.tar" || fail "the key backup failed."
  say "Saved in ${target}. It holds personal data: delete it when you no longer need it."
}

delete_data() {
  local db redis
  db="$(running db)"
  redis="$(running redis)"
  [ -n "${redis}" ] || fail "Redis isn't running. Start the stack and run the wizard again."
  # The backend is stopped, so nothing writes the old data back
  docker exec "${db}" sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -q \
    -c "DROP DATABASE IF EXISTS \"$POSTGRES_DB\" WITH (FORCE)" -c "CREATE DATABASE \"$POSTGRES_DB\""'
  docker exec "${redis}" redis-cli FLUSHALL > /dev/null
  backend_once "${DRAFT_ENV}" -u root backend find "${STORAGE_ROOT}" -mindepth 1 -delete
  say "All data is deleted."
}

change_database_password() {
  # Through standard input, so the password appears in no process list
  printf "ALTER ROLE CURRENT_USER PASSWORD '%s';\n" "$(get_setting "${DRAFT_ENV}" POSTGRES_PASSWORD)" |
    docker exec -i "$(running db)" sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -q'
}

apply() {
  local backend
  title "Applying"
  # Until the end, a deployment must not start on a half-finished setup
  rm -f "${DONE_FILE}"
  if [ "${MODE}" = empty ] || [ "${PASSWORD_CHANGED}" -eq 1 ]; then
    backend="$(running backend)"
    [ -z "${backend}" ] || docker stop "${backend}" > /dev/null
  fi
  [ "${MODE}" != empty ] || delete_data
  [ "${PASSWORD_CHANGED}" -eq 0 ] || change_database_password
  if [ "${NEW_KEYS}" -eq 1 ]; then
    files_as_root sh -c 'mkdir -p /stack/keys && chmod 755 /stack/keys &&
      cp -pf /stack/setup-draft/keys/* /stack/keys/'
  fi
  mv "${DRAFT_ENV}" "${LIVE_ENV}"
  files_as_root rm -rf /stack/setup-draft
  printf '%s\n' "${SETUP_VERSION}" > "${DONE_FILE}"
  # Run with sudo, the deployment's own user still has to read them
  [ "$(id -u)" -ne 0 ] || chown --reference="${STACK_DIR}" "${LIVE_ENV}" "${DONE_FILE}"
  say "The server is ready for ${STACK_VERSION}."
}

wait_for_deployment() {
  title "Deployment"
  if command -v gh > /dev/null && gh auth status > /dev/null 2>&1 &&
    ask_yes "Start the deployment on GitHub now?" y &&
    gh workflow run cd.yml --ref main --repo "${REPOSITORY}"; then
    say "Started."
  else
    say "Start it on GitHub: Actions > CD > Run workflow, branch main, without a run ID."
    say "https://github.com/${REPOSITORY}/actions/workflows/cd.yml"
  fi
  say "Waiting for ${STACK_VERSION}. You can stop with Ctrl+C and run the wizard again later."
  until is_deployed; do sleep "${POLL_SECONDS}"; done
  say "${STACK_VERSION} is running."
}

superadmin_exists() {
  local output
  output="$(docker exec "$(running backend)" node dist/setup.js superadmin-status)" ||
    fail "the accounts couldn't be read."
  grep -q $'^superadmin\texists$' <<< "${output}"
}

explain_error() {
  local code
  code="$(sed -n 's/^error\t//p' <<< "$1" | tail -n 1)"
  case "${code}" in
    WEAK_PASSWORD) say "The password needs 16 to 128 characters." ;;
    PASSWORD_COMMON) say "That password is too common." ;;
    PASSWORD_CONTAINS_USERNAME) say "The password must not contain the username." ;;
    PASSWORD_CONTAINS_EMAIL) say "The password must not contain the email address." ;;
    *TOTP*) say "Two-factor sign-in isn't on yet for this account." ;;
    *) say "${code:-That failed.}" ;;
  esac
}

create_administrator() {
  local username="$1" email password repeated output
  ask_required email "Email address"
  while :; do
    ask_hidden password "First password, at least 16 characters (not shown)"
    ask_hidden repeated "The same password again"
    if [ "${password}" != "${repeated}" ]; then
      say "The two passwords differ."
      continue
    fi
    # Names without values: docker takes the values from this process, not from its arguments
    if output="$(ADMIN_USERNAME="${username}" ADMIN_EMAIL="${email}" ADMIN_PASSWORD="${password}" \
      docker exec -e ADMIN_USERNAME -e ADMIN_EMAIL -e ADMIN_PASSWORD "$(running backend)" \
      node dist/setup.js create-admin)"; then
      return 0
    fi
    explain_error "${output}"
  done
}

set_up_superadmin() {
  local username output
  title "Superadmin"
  if superadmin_exists; then
    say "There is a superadmin."
    return
  fi
  say "Nobody can appoint administrators or legal officers yet. That needs a superadmin."
  ask_required username "Username for the superadmin, or of an existing administrator"
  if ! ask_yes "Does this account exist already?" n; then
    create_administrator "${username}"
  fi
  say ""
  say "Now, in the browser:"
  say "1. Open $(get_setting "${LIVE_ENV}" FRONTEND_URL) and sign in as ${username}."
  say "2. Accept the terms and set up two-factor sign-in with an authenticator app."
  say "3. Keep the backup codes in a safe place."
  while :; do
    ask output "Press Enter when two-factor sign-in is on, or type q to stop"
    [ "${output}" != q ] ||
      fail "there is NO superadmin yet. Run the wizard again to finish."
    if output="$(SUPERADMIN_USERNAME="${username}" \
      SUPERADMIN_BOOTSTRAP_REASON="First superadmin, set up with the wizard for ${STACK_VERSION}" \
      docker exec -e SUPERADMIN_USERNAME -e SUPERADMIN_BOOTSTRAP_REASON "$(running backend)" \
      node dist/setup.js bootstrap-superadmin)"; then
      break
    fi
    explain_error "${output}"
  done
  superadmin_exists || fail "there is still no superadmin."
  say "${username} is superadmin now and has to sign in again."
}

report_only() {
  title "Check for ${STACK_VERSION}"
  local done_version problems=0
  done_version="$(cat "${DONE_FILE}" 2> /dev/null || echo never)"
  say "Setup needed: ${SETUP_VERSION}, done: ${done_version}"
  [ "${done_version}" = "${SETUP_VERSION}" ] || problems=1
  if [ ! -f "${LIVE_ENV}" ]; then
    say "- ${LIVE_ENV} is missing."
    problems=1
  else
    MODE=keep
    find_problems "${LIVE_ENV}"
    [ -z "${PROBLEMS}" ] || problems=1
    show_problems
  fi
  if is_deployed; then
    superadmin_exists || {
      say "- There is no superadmin."
      problems=1
    }
  else
    say "- ${STACK_VERSION} isn't running."
    problems=1
  fi
  [ "${problems}" -eq 0 ] && say "Everything is fine."
  return "${problems}"
}

main() {
  case "${1:-}" in
    "" | --check) ;;
    -h | --help)
      sed -n '2,11s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"
      return
      ;;
    *) fail "unknown option $1. Try --help." ;;
  esac
  load_release
  if [ "${1:-}" = --check ]; then
    report_only
    return
  fi
  title "FitVibe ${STACK_VERSION}"
  find_installation
  if [ "$(cat "${DONE_FILE}" 2> /dev/null)" != "${SETUP_VERSION}" ] ||
    { is_deployed && superadmin_exists && ask_yes "Setup is done. Go through it again?"; }; then
    choose_mode
    prepare_settings
    show_summary
    confirm
    [ "${INSTALLED}" -eq 0 ] || back_up
    apply
    wait_for_deployment
  elif ! is_deployed; then
    wait_for_deployment
  fi
  set_up_superadmin
  title "Done"
  say "Check the legal texts in the Backoffice before you invite anybody."
}

main "$@"
