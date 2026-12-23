#!/bin/zsh
# Runs the app's own script with real iTerm windows, the stand-in service and a fake tunnel. Its dialogs are replaced by preset
# answers. The app itself (Dock, dialogs, macOS's permission question) is tried by hand.   ./app-test.sh
set -u
here="${0:A:h}"; B="$(PB_KEEP=1 "$here/control-test.sh")"; W="$B/work"; mkdir -p "$W"
env="STAGE_D_PORT=8799 STAGE_D_DIR=$B/trials TUNNEL_CLIENT=$B/client STAGE_D_PROFILE=$B/profile PB_APP_FOLDER=$B/sd "
real() { "$here/control.sh" status | sed 's/ busy.*//'; }; before="$(real)"
python3 - "$here/PhotoBridge.applescript" "$W/main.applescript" "$B/sd" "$env" "$here/control.sh" <<'P'
import re, sys
src, out, folder, env, control = sys.argv[1:]; t = open(src).read()
for k, v in {'@NAME@': 'PhotoBridge Test', '@FOLDER@': folder, '@ENV@': env, '@CONTROL@': control}.items(): t = t.replace(k, v)
t = re.sub(r'on say_\(.*?end say_', '''property answers : {}
property said : {}
on say_(message, theButtons, secs)
	set end of said to message
	if answers is {} then return "OK"
	set a to item 1 of answers
	set answers to rest of answers
	if theButtons does not contain a then error "no such button: " & a
	return a
end say_''', t, flags=re.S)
t = t.replace('on idle\n', 'on tick()\n').replace('end idle', 'end tick').replace('on quit\n', 'on finish()\n').replace('end quit', 'end finish').replace('continue quit', 'return "quit"').replace('on reopen\n', 'on again()\n').replace('end reopen', 'end again').replace('\t\tquit\n', '\t\treturn finish()\n').replace('on run\n', 'on begin()\n').replace('end run', 'end begin')
t += '''
property passed : 0
property failed : 0
property report : ""
on check(label, ok, info)
	if ok then
		set passed to passed + 1
		set report to report & "PASS  " & label & linefeed
	else
		set failed to failed + 1
		set report to report & "FAIL  " & label & "  (" & info & ")" & linefeed
	end if
end check
on lastSaid()
	if said is {} then return ""
	return last item of said
end lastSaid
on waitFor(what)
	repeat 40 times
		if helper("status") contains what then return true
		delay 0.25
	end repeat
	return false
end waitFor
on typeKey()
	set wid to windowId
	tell application "iTerm" to tell current session of window id wid to write text "fake-key"
end typeKey
on run
	set windowId to missing value
	try
		begin()
		check("start: the service runs and the tunnel asks for its key", waitFor("service=up tunnel=key"), helper("status"))
		set wid to windowId
		tell application "iTerm" to set n to count of sessions of current tab of window id wid
		check("one window, two panes", n is 2, n)
		tick()
		check("nothing is announced before it is ready", said is {}, lastSaid())
		typeKey()
		waitFor("tunnel=ready")
		check("after the key, it looks again every 20 s", tick() is 20, "")
		check("ready is announced", lastSaid() starts with "PhotoBridge is ready", lastSaid())
		tick()
		check("once only", (count of said) is 1, count of said)
		set answers to {"Restart Service", "OK"}
		again()
		check("Restart Service: the service is new, the tunnel stayed", helper("status") contains "service=up tunnel=ready" and lastSaid() starts with "PhotoBridge has restarted", helper("status") & lastSaid())
		tell application "iTerm" to set n to count of sessions of current tab of window id wid
		check("   in the same pane", n is 2, n)
		set n to count of said
		set talking to true
		set announced to false
		tick()
		check("while a message is open: no second one", (count of said) is n, lastSaid())
		set talking to false
		set announced to true
		helper("stop-service")
		set answers to {"Start Again"}
		tick()
		check("the service stops by itself: Ted is told", (item -1 of said) starts with "The service has stopped", lastSaid())
		check("   Start Again brings it back, without a new key", helper("status") contains "service=up tunnel=ready", helper("status"))
		tick()
		do shell script "touch " & quoted form of "''' + folder.replace('/sd', '/trials/log/mcp.jsonl') + '''"
		set answers to {"Keep Running"}
		finish()
		check("quit while ChatGPT is working: asks, and Keep Running keeps everything", lastSaid() contains "may still be working" and helper("status") contains "service=up tunnel=ready", lastSaid())
		set answers to {"Quit Anyway"}
		set r to finish()
		check("Quit Anyway: both stopped", r is "quit" and helper("status") starts with "service=down tunnel=down", helper("status"))
		delay 0.5
		check("   and the window is closed", not windowExists(), "")
	on error m number n
		check("no error", false, m & " " & n)
		try
			helper("stop")
		end try
	end try
	return report & passed & " passed, " & failed & " failed"
end run
'''
open(out, 'w').write(t)
P
osascript "$W/main.applescript"; r=$?
[[ "$(real)" == "$before" ]] && echo "PASS  the real service and tunnel: untouched" || echo "FAIL  the real service or tunnel changed: $(real), was $before"
rm -rf "${B:?}"; exit $r
