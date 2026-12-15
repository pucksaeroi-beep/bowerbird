#!/bin/bash
# Dev helper: ask Haiku (through Claude Code) for a script and render a contact sheet.
#   scripts/try-haiku.sh "<prompt>" <name> [outdir]
set -e
cd "$(dirname "$0")/.."
OUT=${3:-/tmp/bowerbird-try}
mkdir -p "$OUT"
echo "$1" | (cd /tmp && claude -p --model claude-haiku-5-5 --system-prompt-file "$OLDPWD/prompt/spec.md" --tools "" \
  --output-format json --no-session-persistence --strict-mcp-config --setting-sources "") > "$OUT/$2.raw.json"
python3 -c "
import json,sys; d=json.load(open('$OUT/$2.raw.json')); open('$OUT/$2.json','w').write(d['result'])
print('cost', d.get('total_cost_usd'), 'ms', d.get('duration_ms'), 'out', d['usage']['output_tokens'])"
node renderer/render.mjs --bundle dist-remotion --script "$OUT/$2.json" --sheet ${SHEET:-6} --out "$OUT/$2.png" | tail -1
