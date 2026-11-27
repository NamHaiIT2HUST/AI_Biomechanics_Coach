#!/usr/bin/env bash
# Resume official REHAB24-6 archives and verify Zenodo's published MD5 checksums.
set -euo pipefail
cd "$(dirname "$0")/../.."
dir="data/external/rehab24_6"
mkdir -p "$dir"

download() {
  local name="$1" expected="$2" final="$dir/$1" partial="$dir/$1.part"
  if [[ -e "$final" ]]; then
    printf '%s  %s\n' "$expected" "$final" | md5sum --check
    return
  fi
  local attempt status
  for attempt in {1..10}; do
    if curl --fail --location --retry 5 --retry-delay 5 --connect-timeout 30 \
      --continue-at - --output "$partial" "https://zenodo.org/records/13305826/files/$name?download=1"; then
      break
    else
      status=$?
    fi
    case "$status" in
      18|28|35|52|55|56) ;;
      *) printf 'Download failed (curl %s); partial file retained.\n' "$status" >&2; return "$status" ;;
    esac
    if (( attempt == 10 )); then
      printf 'Download interrupted after %s attempts; partial file retained.\n' "$attempt" >&2
      return "$status"
    fi
    printf 'Connection interrupted (curl %s); resuming attempt %s/10 in 10 seconds.\n' "$status" "$((attempt + 1))" >&2
    sleep 10
  done
  printf '%s  %s\n' "$expected" "$partial" | md5sum --check
  mv -n -- "$partial" "$final"
}

download 'videos.zip' 'ed183a245a1b171638e422f7a288e5a8'
download '2d_joints.zip' 'dbfbc09d3f087482abc3f6c23bcf48bd'
download '3d_joints.zip' 'c75ae3fc13fcf16d7f4ca36b93849c74'
printf '\nDownloaded archives passed checksum validation. Inspect before extracting.\n'
