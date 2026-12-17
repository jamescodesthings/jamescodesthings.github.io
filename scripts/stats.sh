#!/usr/bin/env bash
# Usage: scripts/stats.sh [-n|--dry-run] [-d|--downloads N] [-r|--rating AVERAGE,COUNT]
#                         [-h|--help] [-v|--verbose] [-q|--quiet] [--plain]
#   -n  show the new figures, write nothing   -d, -r  use these figures and fetch nothing
#   -h  this help   -v  show the raw counts and where they came from   -q  only failures   --plain  no colour
# Exit 0 ok, 1 a source failed (nothing is written), 2 bad flag or figure.
# Refreshes the site's live numbers from MakerWorld's public JSON: the profile's download total in
# data/site.json and the Dome canopy's rating in data/projects/dome-whoop-canopy.json. Counts are
# rounded down with a plus sign (1,234 becomes 1,200+); the rule is tidyFloor in scripts/stats.js.
# Run by hand with `npm run stats` or `make stats`, then commit the change. The build never fetches.
#   npm run stats -- --downloads 1234 --rating 4.9,10   sets both by hand if MakerWorld blocks the script.
set -uo pipefail
. "$(dirname "$0")/lib.sh"

flags=() rest=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    -n | --dry-run) flags+=(--dry-run) ;;
    -d | --downloads | -r | --rating)
      [ "$#" -gt 1 ] || { say fail "$1 needs a value"; exit 2; }
      case "$1" in -d | --downloads) flags+=("--downloads=$2") ;; *) flags+=("--rating=$2") ;; esac
      shift
      ;;
    *) rest+=("$1") ;;
  esac
  shift
done
cli_parse codesthings base-website -- ${rest[@]+"${rest[@]}"}
[ "${#CLI_REST[@]}" -eq 0 ] || { say fail "unexpected argument: ${CLI_REST[0]}"; exit 2; }
[ "$CLI_VERBOSE" = 1 ] && flags+=(--verbose)

node "$(dirname "$0")/stats.js" ${flags[@]+"${flags[@]}"} | while IFS=$'\t' read -r kind text; do say "$kind" "$text"; done
