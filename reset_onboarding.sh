#!/bin/bash
# Reset Cadence onboarding — clears localStorage so setup runs again on next launch
find ~/Library/WebKit/cadence -name "localstorage.sqlite3*" -delete 2>/dev/null
echo "✓ Onboarding reset. Relaunch the app to see the setup screen."
