#!/usr/bin/env sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
SERVER_JS="$SCRIPT_DIR/mcp-server.mjs"

check_node_22() {
  BIN="$1"
  [ -x "$BIN" ] || return 1
  MAJOR=$("$BIN" -p "Number(process.versions.node.split('.')[0])" 2>/dev/null || echo 0)
  [ "$MAJOR" -ge 22 ] 2>/dev/null
}

NODE_BIN=""
for CANDIDATE in \
  "${CODEX_POWERTOOLS_NODE:-}" \
  "/opt/homebrew/bin/node" \
  "/usr/local/bin/node" \
  "$(command -v node 2>/dev/null || true)" \
  "/Applications/ChatGPT.app/Contents/Resources/cua_node/bin/node"
do
  [ -n "$CANDIDATE" ] || continue
  if check_node_22 "$CANDIDATE"; then
    NODE_BIN="$CANDIDATE"
    break
  fi
done

if [ -z "$NODE_BIN" ]; then
  for DIR in "$HOME"/.nvm/versions/node/*/bin "$HOME"/.local/share/fnm/node-versions/*/installation/bin "$HOME"/.volta/tools/image/node/*/bin; do
    [ -x "$DIR/node" ] || continue
    if check_node_22 "$DIR/node"; then
      NODE_BIN="$DIR/node"
      break
    fi
  done
fi

if [ -z "$NODE_BIN" ]; then
  echo "codex-powertools requires Node.js >= 22" >&2
  exit 1
fi

exec "$NODE_BIN" "$SERVER_JS" "$@"
