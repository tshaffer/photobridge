#!/bin/zsh
# Connects the OpenAI tunnel to the Stage B test service. Run it in its own Terminal window.
#   ./start-tunnel.sh            connection and image tests
#   ./start-tunnel.sh --signin   E1b, the sign-in test
set -eu
umask 077
client="${TUNNEL_CLIENT:-$HOME/Downloads/photobridge-tunnel-client/tunnel-client}"
profile="${STAGE_B_PROFILE:-$HOME/.config/tunnel-client/photobridge-poc.yaml}"
port="${STAGE_B_PORT:-8765}"

# Only the tunnel's ID is taken from the prototype's profile. The profile isn't changed.
tunnel_id="$(grep -oE 'tunnel_[0-9a-f]{32}' "$profile" | head -1)" || { echo "No tunnel ID found in $profile"; exit 1; }
curl -s -o /dev/null "http://127.0.0.1:$port/mcp" || { echo "The test service isn't running. Start it first, in another window."; exit 1; }
signed_in=no; curl -sf -o /dev/null "http://127.0.0.1:$port/.well-known/oauth-protected-resource/mcp" && signed_in=yes
extra=(--mcp.oauth-discovery disabled)
if [[ "${1:-}" == "--signin" ]]; then
  [[ $signed_in == yes ]] || { echo "The service is running without sign-in. Stop it and run: pnpm service:signin"; exit 1; }
  extra=(--harpoon.allow-plaintext-http)
elif [[ $signed_in == yes ]]; then
  echo "The service is running with sign-in. Add --signin, or restart it with: pnpm service"; exit 1
fi

dir="$(mktemp -d)"
pid=""
cleanup() { [[ -n "$pid" ]] && kill "$pid" 2>/dev/null && wait "$pid" 2>/dev/null; rm -rf "$dir"; echo "Tunnel stopped. The temporary key file is deleted."; }
trap cleanup EXIT
trap 'exit 0' INT TERM
echo -n "Paste the tunnel runtime key from 1Password, then press Return (nothing will show): "
read -rs key; echo
[[ -n "$key" ]] || { echo "No key entered."; exit 1; }
print -rn -- "$key" > "$dir/key"; unset key

"$client" run --control-plane.base-url "${STAGE_B_CONTROL_PLANE:-https://api.openai.com}" --control-plane.tunnel-id "$tunnel_id" \
  --control-plane.api-key "file:$dir/key" --mcp.server-url "http://127.0.0.1:$port/mcp" \
  --health.listen-addr 127.0.0.1:0 --health.url-file "$dir/health" --log.format json "${extra[@]}" > "$dir/log" 2>&1 &
pid=$!
for i in {1..60}; do
  kill -0 "$pid" 2>/dev/null || { echo "The tunnel client stopped:"; tail -5 "$dir/log" | cut -c1-400; pid=""; exit 1; }
  [[ -s "$dir/health" ]] && curl -sf -o /dev/null "$(cat "$dir/health")/readyz" && { echo "Tunnel is ready. Leave this window open. Press Control-C to stop."; wait "$pid"; pid=""; exit 0; }
  sleep 0.5
done
echo "The tunnel isn't ready after 30 seconds:"; tail -5 "$dir/log" | cut -c1-400; exit 1
