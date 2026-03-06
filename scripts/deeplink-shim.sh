#!/bin/bash
# Deep link shim for dev mode.
# macOS sends URLs via Apple Events (open -a ... --args URL) OR
# passes them as "open" Apple Events. For a shell script, macOS
# passes the URL as a command-line argument via the open(1) mechanism.
#
# However, macOS uses the LaunchServices "open URL" Apple Event which
# a shell script can't receive. Instead, we use osascript to register
# a handler OR simply check if the URL was passed via --url or as an arg.

# Check command line args
for arg in "$@"; do
  if [[ "$arg" == cadence://* ]]; then
    path="${arg#cadence://}"
    curl -s "http://127.0.0.1:8429/${path}" > /dev/null 2>&1
    exit 0
  fi
done

# For Apple Event URLs, macOS invokes via: open -a Cadence cadence://...
# which may pass the URL in a special way. Try reading from the
# "open location" Apple Event using osascript as a fallback.
# If we got here with no URL args, just exit.
exit 0
