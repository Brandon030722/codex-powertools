#!/usr/bin/env sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
UNINSTALL_JS="$SCRIPT_DIR/plugins/codex-powertools/scripts/uninstall.mjs"

check_node_22() {
  BIN="$1"
  [ -x "$BIN" ] || return 1
  MAJOR=$("$BIN" -p "Number(process.versions.node.split('.')[0])" 2>/dev/null || echo 0)
  [ "$MAJOR" -ge 22 ] 2>/dev/null
}

NODE_BIN=""
for CANDIDATE in \
  "${CODEX_POWERTOOLS_NODE:-}" \
  "$(command -v node 2>/dev/null || true)" \
  "/opt/homebrew/bin/node" \
  "/usr/local/bin/node" \
  "/Applications/ChatGPT.app/Contents/Resources/cua_node/bin/node"
do
  [ -n "$CANDIDATE" ] || continue
  if check_node_22 "$CANDIDATE"; then
    NODE_BIN="$CANDIDATE"
    break
  fi
done

if [ -z "$NODE_BIN" ]; then
  echo "Error: Node.js >= 22 is required." >&2
  exit 1
fi

exec "$NODE_BIN" "$UNINSTALL_JS" "$@"
