#!/bin/bash
#
# Double-click this to run the watcher on a Mac.
#
# A .command file so it can be double-clicked in Finder — this machine is meant to be a quiet
# appliance, not somewhere anybody types commands. Closing the Terminal window stops the server,
# which is the clearest possible off switch.
#
# It runs two things: the API the phone talks to, and the loop that checks the shops.

cd "$(dirname "$0")/.." || exit 1

printf '\n  Pokémon TCG Watcher\n  ===================\n\n'

# --- Find Node ------------------------------------------------------------------------------
# Finder launches this with a bare PATH, so the usual locations are checked by hand. nvm first,
# since that is how the machine this was built on has it.
NODE=""
for candidate in \
  "$HOME/.nvm/versions/node"/v*/bin/node \
  /opt/homebrew/bin/node \
  /usr/local/bin/node \
  /usr/bin/node
do
  [ -x "$candidate" ] && NODE="$candidate"
done

if [ -z "$NODE" ]; then
  printf '  Node is not installed on this Mac.\n\n'
  printf '  Get it from  https://nodejs.org  — download the one marked LTS,\n'
  printf '  open the file, click through the installer, then double-click\n'
  printf '  this icon again.\n\n'
  read -r -p '  Press return to close. '
  exit 1
fi

MAJOR=$("$NODE" -e 'console.log(process.versions.node.split(".")[0])' 2>/dev/null)
if [ -z "$MAJOR" ] || [ "$MAJOR" -lt 24 ]; then
  printf '  The Node on this Mac is too old (version %s). This needs 24 or newer.\n\n' "${MAJOR:-unknown}"
  printf '  Get the current one from  https://nodejs.org  and run this again.\n\n'
  read -r -p '  Press return to close. '
  exit 1
fi

# --- Where the phone should look ------------------------------------------------------------
IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null)
[ -z "$IP" ] && IP="(this Mac is not on Wi-Fi)"

# --- Run ---------------------------------------------------------------------------------------
# `caffeinate -s` holds sleep off for as long as these are running. Without it the Mac naps, the
# checks stop, and a launch at 3am is a launch you never hear about — which is the whole reason
# this machine is on.
cleanup() {
  printf '\n  Stopping.\n\n'
  kill 0 2>/dev/null
}
trap cleanup EXIT INT TERM

caffeinate -s "$NODE" scripts/serve.ts &
# SIGINT, not the default: the loop traps it to finish the pass it is in rather than abandon a
# half-written file.
caffeinate -s "$NODE" scripts/watch.ts &

sleep 2

printf '  Running. Leave this window open.\n\n'
printf '  On your phone, the address is:\n\n'
printf '      http://%s:4317\n\n' "$IP"
printf '  This Mac will not sleep while this window is open.\n'
printf '  To stop: close this window.\n\n'
printf '  ---- activity below ----\n\n'

wait
