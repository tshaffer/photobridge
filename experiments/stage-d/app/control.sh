#!/bin/zsh
# What the PhotoBridge app asks and does, apart from its windows. Finds the service by its port and folder, and the tunnel by its
# folder, so it never touches another program. It never sees the tunnel key.
#   control.sh status         service=up|starting|down|other  tunnel=ready|starting|key|down  busy=<seconds since ChatGPT's last request, if under 3 min>
#   control.sh stop           the tunnel (which deletes its temporary key file), then the service
#   control.sh stop-service   only the service: the tunnel and its key stay
set -u
here="${0:A:h}"; sd="${PB_APP_FOLDER:-${here:h}}"; sd="${sd:A}"
port="${STAGE_D_PORT:-8765}"; log="${STAGE_D_DIR:-$HOME/PhotoBridgeTrials/stage-d}/log"
cwd() { /usr/sbin/lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p'; }
command_of() { /bin/ps -o command= -p "$1" 2>/dev/null; }

service_pid() { # prints the service's pid, or "other" if something else holds the port
  local pid="$(/usr/sbin/lsof -tiTCP:$port -sTCP:LISTEN 2>/dev/null | head -1)"
  [[ -z "$pid" ]] && return
  [[ "$(command_of $pid)" == *service.ts* && "$(cwd $pid)" == "$sd" ]] && echo "$pid" || echo other
}
tunnel_scripts() { local p; for p in $(/usr/bin/pgrep -f 'start-tunnel\.sh'); do [[ "$(command_of $p)" == *zsh*start-tunnel.sh* && "$(cwd $p)" == "$sd" ]] && echo "$p"; done; }
client_of() { local p; for p in $(/usr/bin/pgrep -P "$1"); do [[ "$(command_of $p)" == *--health.url-file* ]] && echo "$p" && return; done; }

tunnel_state() {
  local s="$(tunnel_scripts | head -1)"; [[ -z "$s" ]] && { echo down; return; }
  local c="$(client_of $s)"; [[ -z "$c" ]] && { echo key; return; }
  local f="$(command_of $c | sed -n 's/.*--health\.url-file \([^ ]*\).*/\1/p')"
  [[ -s "$f" ]] && /usr/bin/curl -sf -m 3 -o /dev/null "$(<$f)/readyz" && echo ready || echo starting
}
service_state() {
  local p="$(service_pid)"
  case "$p" in "") echo down;; other) echo other;;
    *) [[ "$(/usr/bin/curl -s -m 3 "http://127.0.0.1:$port/.well-known/oauth-protected-resource/mcp")" == *photobridge.stage-d* ]] && echo up || echo starting;; esac
}
busy() { [[ -f "$log/mcp.jsonl" ]] || return 0; local s=$(( $(date +%s) - $(/usr/bin/stat -f %m "$log/mcp.jsonl") )); (( s < 180 )) && echo "$s"; return 0; }

stop_tunnel() {
  local s c i k; for s in $(tunnel_scripts); do c="$(client_of $s)"
    k="$([[ -n "$c" ]] && command_of $c | sed -n 's/.*--control-plane\.api-key file:\([^ ]*\/tmp\.[A-Za-z0-9]*\)\/key .*/\1/p')"
    kill -TERM "$s" 2>/dev/null
    for i in {1..40}; do kill -0 "$s" 2>/dev/null || { [[ -n "$c" ]] && kill -0 "$c" 2>/dev/null; } || break; sleep 0.25; done
    # start-tunnel.sh deletes its key file itself (until 22 December 2026 it failed to). Make sure.
    [[ -n "$k" && -f "$k/key" ]] && ! kill -0 "$s" 2>/dev/null && rm -r "${k:?}"
  done
  [[ -z "$(tunnel_scripts)" ]] || { echo "The tunnel did not stop. Press Control-C in its window."; return 1; }
}
stop_service() {
  local p="$(service_pid)" i; [[ -z "$p" || "$p" == other ]] && return 0
  kill -INT "$p"; for i in {1..40}; do kill -0 "$p" 2>/dev/null || return 0; sleep 0.25; done
  echo "The service did not stop. Press Control-C in its window."; return 1
}

case "${1:-}" in
  status) echo "service=$(service_state) tunnel=$(tunnel_state) busy=$(busy)";;
  stop) stop_tunnel; a=$?; stop_service; b=$?; exit $(( a || b ));;
  stop-service) stop_service;;
  *) echo "Usage: control.sh status | stop | stop-service"; exit 2;;
esac
