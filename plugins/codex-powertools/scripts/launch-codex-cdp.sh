#!/usr/bin/env sh
set -eu

APP_PATH="/Applications/ChatGPT.app"
if [ ! -d "$APP_PATH" ]; then
  echo "ChatGPT.app not found at $APP_PATH" >&2
  exit 1
fi

echo "Launching Codex Desktop ($APP_PATH) with --remote-debugging-port=0 ..."
echo "Note: if ChatGPT.app is already running without CDP, quit it first (Cmd+Q) before running this script."
exec open -a "$APP_PATH" --args --remote-debugging-port=0
