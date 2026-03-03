#!/bin/bash
# Cadence — reset onboarding for testing
# Usage: ./reset.sh

LS_PATH=~/Library/WebKit/cadence/WebsiteData/Default
find "$LS_PATH" -name "localstorage.sqlite3*" -delete 2>/dev/null
echo "✅ Onboarding reset. Relaunch with: npm run desktop"
