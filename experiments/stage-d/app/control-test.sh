#!/bin/zsh
# Tests control.sh with a stand-in folder, its own port and a fake tunnel client. The real service and tunnel must be the same
# before and after.   ./control-test.sh          (PB_KEEP=1 only builds the stand-in folder and prints it, to try the app with)
set -u
here="${0:A:h}"; real="${here:h}"; B="$HOME/PhotoBridgeTrials/app-tests"; export STAGE_D_PORT=8799
[[ "$B" == */PhotoBridgeTrials/app-tests ]] && rm -rf "${B:?}"; mkdir -p "$B/sd" "$B/other" "$B/trials/log"
cp "$real/start-tunnel.sh" "$B/sd/"; echo "tunnel_00000000000000000000000000000000" > "$B/profile"
print -r -- "{\"name\":\"t\",\"private\":true,\"type\":\"module\",\"scripts\":{\"service\":\"$real/node_modules/.bin/tsx $real/service.ts\"}}" > "$B/sd/package.json"
cat > "$B/client" <<'P'
#!/usr/bin/env node
// Stands in for the tunnel client: ready after a second, unless the key is "bad".
const a = process.argv, at = (n) => a[a.indexOf(n) + 1], fs = require('node:fs');
if (fs.readFileSync(at('--control-plane.api-key').slice(5), 'utf-8') === 'bad') { console.log('unauthorized'); process.exit(1); }
const s = require('node:http').createServer((q, r) => r.end('ok')).listen(0, '127.0.0.1', () => setTimeout(() => fs.writeFileSync(at('--health.url-file'), `http://127.0.0.1:${s.address().port}`), 1000));
P
chmod +x "$B/client"
export PB_APP_FOLDER="$B/sd" STAGE_D_DIR="$B/trials" TUNNEL_CLIENT="$B/client" STAGE_D_PROFILE="$B/profile" TMPDIR="$B/tmp/"; mkdir -p "$TMPDIR"
[[ -n "${PB_KEEP:-}" ]] && { echo "$B"; exit 0; }
pass=0; fail=0; ok() { if [[ "$2" == ${~3} ]]; then (( pass++ )); echo "PASS  $1  ($2)"; else (( fail++ )); echo "FAIL  $1  (got: $2; expected: $3)"; fi; }
C="$here/control.sh"; live() { env -u PB_APP_FOLDER -u STAGE_D_PORT -u STAGE_D_DIR "$C" status | sed 's/ busy.*//'; /usr/sbin/lsof -tiTCP:8765 -sTCP:LISTEN; }
until_() { local i; for i in {1..60}; do [[ "$($C status)" == ${~1} ]] && break; sleep 0.25; done; $C status; }
before="$(live)"
ok "nothing running" "$($C status)" "service=down tunnel=down busy="
ok "stop with nothing running: fine" "$($C stop; echo $?)" "0"
( cd "$B/other"; exec python3 -m http.server 8799 --bind 127.0.0.1 >/dev/null 2>&1 ) & o=$!
ok "another program on the port: seen" "$(until_ 'service=other*')" "service=other*"
$C stop; ok "   and never stopped" "$(kill -0 $o && echo alive)" "alive"; kill $o; wait $o 2>/dev/null
( cd "$B/sd"; exec pnpm service > "$B/service.log" 2>&1 ) &
ok "service up" "$(until_ 'service=up*')" "service=up tunnel=down*"
# The tunnel script needs a terminal for the key. This gives it one, and types what appears in the file "type".
cat > "$B/terminal.py" <<'P'
import os, pty, select, sys, time
where, typed = sys.argv[1:]; pid, fd = pty.fork()
if pid == 0: os.chdir(where); os.execv('./start-tunnel.sh', ['./start-tunnel.sh'])
while True:
    if select.select([fd], [], [], 0.1)[0]:
        try: d = os.read(fd, 4096)
        except OSError: break
        if not d: break
        sys.stdout.buffer.write(d); sys.stdout.flush()
    if os.path.exists(typed): s = open(typed, 'rb').read(); os.unlink(typed); os.write(fd, s)
os.waitpid(pid, 0)
P
start() { python3 "$B/terminal.py" "$B/sd" "$B/type" > "$B/tunnel.log" 2>&1 & }
type_() { print -n -- "$1" > "$B/t"; mv "$B/t" "$B/type"; }
start; ok "tunnel waits for its key" "$(until_ '*tunnel=key*')" "service=up tunnel=key*"
$C stop; ok "stop while it waits for the key" "$($C status)" "service=down tunnel=down*"
( cd "$B/sd"; exec pnpm service > "$B/service.log" 2>&1 ) & until_ 'service=up*' >/dev/null
start; until_ '*tunnel=key*' >/dev/null; type_ $'fake-key\r'
ok "tunnel ready" "$(until_ '*tunnel=ready*')" "service=up tunnel=ready*"
ok "   the key is never shown" "$(grep -c fake-key "$B/tunnel.log")" "0"
keyfile="$(ps -axo command= | grep -- "$B/client" | sed -n 's/.*--control-plane\.api-key file:\([^ ]*\).*/\1/p' | head -1)"
ok "   its key file exists while it runs, readable only by Ted" "$(/usr/bin/stat -f %Sp "$keyfile")" "-rw-------"
touch "$B/trials/log/mcp.jsonl"; ok "ChatGPT used it just now: busy" "$($C status)" "*busy=[0-9]*"
touch -t 202601010000 "$B/trials/log/mcp.jsonl"; ok "long ago: not busy" "$($C status)" "*busy="
$C stop-service; ok "stop-service: the tunnel stays" "$($C status)" "service=down tunnel=ready*"
( cd "$B/sd"; exec pnpm service > "$B/service.log" 2>&1 ) & ok "the service comes back under the same tunnel" "$(until_ 'service=up*')" "service=up tunnel=ready*"
$C stop; ok "stop: both down" "$($C status)" "service=down tunnel=down*"
sleep 0.5; ok "   the key file and its folder are deleted" "$([[ -n "$keyfile" && ! -e "${keyfile:h}" ]] && echo gone)" "gone"
ok "   no client left" "$(pgrep -f "$B/client" | wc -l | tr -d ' ')" "0"
ok "the real service and tunnel: untouched" "$(live)" "$before"
ok "   the tunnel window says so" "$(grep -c 'temporary key file is deleted' "$B/tunnel.log")" "1"
echo "$pass passed, $fail failed"; (( fail )) && tail -5 "$B/tunnel.log"; rm -rf "${B:?}"; (( fail == 0 ))
