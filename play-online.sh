#!/usr/bin/env bash
# Shares this folder at a temporary web address so a friend can open the game.
# Nothing else on the computer is shared. Press Ctrl+C to stop; the address then stops working.
set -euo pipefail
cd "$(dirname "$0")"
bin="$HOME/.local/bin/cloudflared"
if ! command -v cloudflared >/dev/null && [ ! -x "$bin" ]; then
  case "$(uname -m)" in x86_64) a=amd64 ;; aarch64) a=arm64 ;; *) echo "Unsupported computer type: $(uname -m)"; exit 1 ;; esac
  echo "Getting Cloudflare's free tunnel program (one time)..."
  mkdir -p "$(dirname "$bin")"
  curl -fL --progress-bar -o "$bin.part" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$a"
  chmod +x "$bin.part"; mv "$bin.part" "$bin"
fi
command -v cloudflared >/dev/null && bin="$(command -v cloudflared)"
port="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"
python3 -m http.server "$port" --bind 127.0.0.1 >/dev/null 2>&1 &
web=$!
trap 'kill "$web" 2>/dev/null || true' EXIT
echo "Starting..."
for _ in $(seq 50); do curl -s -o /dev/null --noproxy 127.0.0.1 "http://127.0.0.1:$port/index.html" && break; sleep .1; done
"$bin" tunnel --no-autoupdate --url "http://127.0.0.1:$port" 2>&1 | while IFS= read -r line; do
  if [[ "$line" =~ https://[a-z0-9-]+\.trycloudflare\.com ]]; then
    printf '\n  Open this in your browser:\n\n    %s\n\n  Then pick Friend online, press Find my friend, and send your friend the link it gives you.\n  Keep this window open while you play. Press Ctrl+C when you are done.\n\n' "${BASH_REMATCH[0]}"
  elif [[ "$line" == *" ERR "* ]]; then echo "$line"; fi
done
