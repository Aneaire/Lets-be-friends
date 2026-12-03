#!/usr/bin/env bash
# Daily Convex export for Let's Be Friends.
#
# Exports every table plus file storage from the production and development
# deployments, verifies the archive, records a checksum manifest, and prunes
# old copies. Designed for the Convex Free plan, which has no scheduled
# backups: the export runs from this machine on a systemd timer instead.
#
# Usage: scripts/backup-convex.sh [--dry-run] [--targets prod|dev|all]
#
# Defaults to the production deployment only. The development deployment is
# large and only worth a weekly copy (see the systemd timer in this repo).
#
# Environment overrides:
#   LBF_BACKUP_DIR                destination directory (default ~/backups/lets-be-friends)
#   LBF_BACKUP_RETENTION_DAYS     daily copies to keep (default 14)
#   LBF_BACKUP_PROD_DEPLOYMENT    production deployment name (default animated-lion-368)
#   LBF_BACKUP_DEV_DEPLOYMENT     development deployment name (default rosy-poodle-216)
#   LBF_BACKUP_GPG_RECIPIENT      encrypt archives to this GPG key before writing them
#   LBF_BACKUP_MIN_FREE_GB        abort below this much free space (default 2)
#
# Backups contain member personal data and identity selfies. The destination is
# created mode 0700 and archives mode 0600. This machine's root filesystem is
# LUKS encrypted, which covers the local copy. Set LBF_BACKUP_GPG_RECIPIENT
# before syncing copies anywhere else.

set -euo pipefail

DRY_RUN=0
TARGETS="prod"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --targets)
      [[ $# -ge 2 ]] || { echo "--targets needs a value" >&2; exit 2; }
      TARGETS="$2"
      shift
      ;;
    --targets=*) TARGETS="${1#*=}" ;;
    -h|--help)
      sed -n '2,30p' "${BASH_SOURCE[0]}"
      exit 0
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 2
      ;;
  esac
  shift
done

case "$TARGETS" in
  prod|dev|all) ;;
  *) echo "--targets must be prod, dev, or all" >&2; exit 2 ;;
esac

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$REPO_ROOT/apps/web"
CONVEX_BIN="$WEB_DIR/node_modules/convex/bin/main.js"

BACKUP_DIR="${LBF_BACKUP_DIR:-$HOME/backups/lets-be-friends}"
RETENTION_DAYS="${LBF_BACKUP_RETENTION_DAYS:-14}"
PROD_REF="${LBF_BACKUP_PROD_DEPLOYMENT:-animated-lion-368}"
DEV_REF="${LBF_BACKUP_DEV_DEPLOYMENT:-rosy-poodle-216}"
GPG_RECIPIENT="${LBF_BACKUP_GPG_RECIPIENT:-}"
MIN_FREE_GB="${LBF_BACKUP_MIN_FREE_GB:-2}"
SKIP_DEV="${LBF_BACKUP_SKIP_DEV:-0}"

LOG_FILE="$BACKUP_DIR/backup.log"
MANIFEST="$BACKUP_DIR/manifest.tsv"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

umask 077
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

log() {
  local line
  line="$(date -u +%FT%TZ) $*"
  printf '%s\n' "$line"
  if [[ "$DRY_RUN" -eq 0 ]]; then
    printf '%s\n' "$line" >>"$LOG_FILE"
  fi
}

fail() {
  log "ERROR $*"
  exit 1
}

[[ -f "$CONVEX_BIN" ]] || fail "Convex CLI not found at $CONVEX_BIN; run pnpm install first"

free_gb="$(df -BG --output=avail "$BACKUP_DIR" | tail -1 | tr -dc '0-9')"
if [[ -z "$free_gb" ]]; then
  fail "could not read free space for $BACKUP_DIR"
fi
if (( free_gb < MIN_FREE_GB )); then
  fail "only ${free_gb}G free on the backup volume, need ${MIN_FREE_GB}G"
fi

WORK_DIR="$(mktemp -d "$BACKUP_DIR/.work.XXXXXX")"
trap 'rm -rf "$WORK_DIR"' EXIT

# Convex writes archives that GNU unzip rejects with "overlapped components",
# so verify with Python's zipfile (CRC check) and fall back to unzip with the
# zip-bomb heuristic disabled.
verify_archive() {
  local zip="$1"
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$zip" <<'PY'
import sys, zipfile
path = sys.argv[1]
with zipfile.ZipFile(path) as archive:
    bad = archive.testzip()
    if bad is not None:
        print(f"corrupt member: {bad}", file=sys.stderr)
        sys.exit(1)
    if not any(n.endswith('/documents.jsonl') or n == '_tables/documents.jsonl' for n in archive.namelist()):
        print('archive has no table documents', file=sys.stderr)
        sys.exit(1)
PY
    return
  fi
  UNZIP_DISABLE_ZIPBOMB_DETECTION=TRUE unzip -tqq "$zip" >/dev/null 2>&1
}

export_one() {
  local label="$1" ref="$2"
  local zip="$WORK_DIR/$label.zip"

  log "export $label ($ref) start"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    log "export $label skipped (dry run)"
    return 0
  fi

  ( cd "$WEB_DIR" && node "$CONVEX_BIN" export \
      --deployment "$ref" \
      --include-file-storage \
      --path "$zip" ) >>"$LOG_FILE" 2>&1 \
    || fail "export $label failed; see $LOG_FILE"

  [[ -s "$zip" ]] || fail "export $label produced an empty archive"
  verify_archive "$zip" || fail "export $label archive failed its integrity test"

  local tables storage_files bytes digest final
  tables="$(unzip -Z1 "$zip" | grep -c '/documents\.jsonl$' || true)"
  storage_files="$(unzip -Z1 "$zip" | grep -cE '^_storage/[^/]+$' || true)"
  bytes="$(stat -c %s "$zip")"
  digest="$(sha256sum "$zip" | cut -d' ' -f1)"

  (( tables > 0 )) || fail "export $label contains no table data"

  final="$BACKUP_DIR/$label-$STAMP.zip"
  if [[ -n "$GPG_RECIPIENT" ]]; then
    gpg --batch --yes --trust-model always --recipient "$GPG_RECIPIENT" \
      --output "$final.gpg" --encrypt "$zip" \
      || fail "gpg encryption failed for $label"
    rm -f "$zip"
    final="$final.gpg"
  else
    mv "$zip" "$final"
  fi
  chmod 600 "$final"

  printf '%s\t%s\t%s\t%s\t%s\t%s\n' \
    "$STAMP" "$label" "$tables" "$storage_files" "$bytes" "$digest" >>"$MANIFEST"

  log "export $label ok tables=$tables storage_files=$storage_files bytes=$bytes sha256=$digest path=$final"
}

export_one prod "$PROD_REF"
if [[ "$TARGETS" == "dev" || "$TARGETS" == "all" ]]; then
  export_one dev "$DEV_REF"
fi

if [[ "$DRY_RUN" -eq 0 ]]; then
  while IFS= read -r old; do
    log "prune $old"
    rm -f "$old"
  done < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name '*.zip*' -mtime +"$RETENTION_DAYS")
fi

log "done retention_days=$RETENTION_DAYS encrypted=$([[ -n "$GPG_RECIPIENT" ]] && echo yes || echo no)"
