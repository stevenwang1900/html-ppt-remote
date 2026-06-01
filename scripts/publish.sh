#!/usr/bin/env bash
# Publish to GitHub (requires: gh auth login OR empty repo created on github.com)
set -euo pipefail
cd "$(dirname "$0")/.."

if ! git remote get-url origin &>/dev/null; then
  git remote add origin "git@github.com:stevenwang1900/html-ppt-remote.git"
fi

if gh auth status &>/dev/null; then
  gh repo create html-ppt-remote --public --source=. --remote=origin --push \
    --description "HTML slide deck with LAN phone remote: page flip, touch pointer, voice input" \
    2>/dev/null || git push -u origin main
  echo "Done: https://github.com/stevenwang1900/html-ppt-remote"
else
  echo "GitHub CLI not logged in. Run:"
  echo "  gh auth login"
  echo "Then re-run: npm run publish"
  echo ""
  echo "Or create https://github.com/new named html-ppt-remote, then:"
  echo "  git push -u origin main"
fi
