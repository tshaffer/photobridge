-- The PhotoBridge app (change D). Built by install.sh, which fills in the @…@ parts. Starts the service and the tunnel in one
-- iTerm window (iTerm already has the macOS permissions PhotoBridge needs), says when they are ready, warns if one stops, and
-- stops both on quit. The tunnel key is typed in iTerm, never here.
property appTitle : "@NAME@"
property folderPath : "@FOLDER@"
property settings : "@ENV@"
property control : "@CONTROL@"
global windowId, servicePane, announced, warned, startedAt
property talking : false -- a message is open or a restart is under way: idle runs even then, and must not add a second message

on helper(what)
	return do shell script settings & quoted form of control & " " & what
end helper

on valueOf(key, answer)
	set old to AppleScript's text item delimiters
	set AppleScript's text item delimiters to " "
	set found to ""
	repeat with part in text items of answer
		if (part as text) starts with (key & "=") then
			if length of part > (length of key) + 1 then set found to text ((length of key) + 2) thru -1 of (part as text)
		end if
	end repeat
	set AppleScript's text item delimiters to old
	return found
end valueOf

on say_(message, theButtons, secs)
	set talking to true
	activate
	set r to display dialog message with title appTitle buttons theButtons default button (count of theButtons) with icon note giving up after secs
	set talking to false
	if gave up of r then return ""
	return button returned of r
end say_

on lineFor(what)
	return "export NVM_DIR=\"$HOME/.nvm\"; source \"$NVM_DIR/nvm.sh\"; clear; cd " & quoted form of folderPath & " && " & settings & what
end lineFor

on windowExists()
	if windowId is missing value then return false
	try
		tell application "iTerm" to return (exists window id windowId)
	on error
		return false
	end try
end windowExists

on openWindow()
	tell application "iTerm"
		activate
		set w to (create window with default profile)
		set windowId to id of w
		tell w to set bounds to {120, 80, 1020, 680}
		set servicePane to id of current session of w
	end tell
end openWindow

on startService()
	if not windowExists() then openWindow()
	set theLine to lineFor("pnpm service")
	set paneId to servicePane
	set wid to windowId
	tell application "iTerm"
		repeat with s in sessions of current tab of window id wid
			if (id of s) is paneId then tell s to write text theLine
		end repeat
	end tell
	repeat 40 times
		if valueOf("service", helper("status")) is "up" then return true
		delay 0.5
	end repeat
	say_("The PhotoBridge service didn't start. The PhotoBridge window in iTerm shows why.", {"OK"}, 3600)
	return false
end startService

on startTunnel()
	set theLine to lineFor("./start-tunnel.sh")
	if windowExists() then
		set wid to windowId
		tell application "iTerm"
			activate
			tell current session of window id wid to set lower to (split horizontally with default profile)
			tell lower
				select
				write text theLine
			end tell
		end tell
	else
		openWindow()
		set servicePane to ""
		set wid to windowId
		tell application "iTerm" to tell current session of window id wid to write text theLine
	end if
end startTunnel

on bringUp()
	set announced to false
	set warned to false
	set startedAt to current date
	set now_ to helper("status")
	if valueOf("service", now_) is "other" then
		say_("Another program is using PhotoBridge's port, so PhotoBridge can't start. Tell Claude Code.", {"OK"}, 3600)
		return
	end if
	if valueOf("service", now_) is "down" then
		if not startService() then return
	end if
	if valueOf("tunnel", now_) is "down" then startTunnel()
end bringUp

on run
	set windowId to missing value
	set servicePane to ""
	bringUp()
end run

on idle
	if talking then return 2
	try
		set now_ to helper("status")
	on error
		return 30
	end try
	set svc to valueOf("service", now_)
	set tun to valueOf("tunnel", now_)
	if svc is "up" and tun is "ready" then
		set warned to false
		if not announced then
			set announced to true
			say_("PhotoBridge is ready." & return & return & "In ChatGPT, ask for a picture, for example “Edit IMG_1234”. ChatGPT will ask you to sign in with your passphrase the first time." & return & return & "Leave this app open while you edit. Quit it when you're done.", {"OK"}, 60)
		end if
	else if announced and not warned and (svc is "down" or tun is "down") then
		set warned to true
		if svc is "down" and tun is "down" then
			set gone to "The service and the tunnel have stopped"
		else if svc is "down" then
			set gone to "The service has stopped"
		else
			set gone to "The tunnel has stopped"
		end if
		if say_(gone & ", so ChatGPT can't use PhotoBridge.", {"Not Now", "Start Again"}, 3600) is "Start Again" then bringUp()
	end if
	if announced then return 20
	return 2
end idle

-- Clicking the Dock icon while it's running
on reopen
	set now_ to helper("status")
	set svc to valueOf("service", now_)
	set tun to valueOf("tunnel", now_)
	if svc is "up" and tun is "ready" then
		set choice to say_("PhotoBridge is ready.", {"Restart Service", "Quit PhotoBridge", "OK"}, 120)
	else if svc is "up" and tun is "key" then
		if windowExists() then
			set wid to windowId
			tell application "iTerm"
				activate
				select window id wid
			end tell
			return
		end if
		set choice to say_("The tunnel is waiting for its key, in its iTerm window.", {"Quit PhotoBridge", "OK"}, 120)
	else if svc is "up" and tun is "starting" then
		set choice to say_("The tunnel is still connecting.", {"Quit PhotoBridge", "OK"}, 120)
	else
		set choice to say_("PhotoBridge isn't running completely (service: " & svc & ", tunnel: " & tun & ").", {"Quit PhotoBridge", "Start Again"}, 120)
	end if
	if choice is "Quit PhotoBridge" then
		quit
	else if choice is "Start Again" then
		bringUp()
	else if choice is "Restart Service" then
		if not mayStop("Restart Anyway") then return
		set talking to true -- no "stopped" or "ready" message while it restarts
		helper("stop-service")
		if not windowExists() then set servicePane to ""
		if servicePane is "" then set windowId to missing value
		if startService() then
			set announced to true
			set warned to false
			say_("PhotoBridge has restarted and is ready. ChatGPT will ask you to sign in again.", {"OK"}, 60)
		end if
		set talking to false
	end if
end reopen

-- Asks first if ChatGPT used PhotoBridge in the last three minutes
on mayStop(goOn)
	set secs to valueOf("busy", helper("status"))
	if secs is "" then return true
	return say_("ChatGPT used PhotoBridge " & secs & " seconds ago and may still be working on a picture.", {goOn, "Keep Running"}, 3600) is goOn
end mayStop

on quit
	try
		set now_ to helper("status")
		if valueOf("service", now_) is not in {"down", "other"} or valueOf("tunnel", now_) is not "down" then
			if not mayStop("Quit Anyway") then return
			helper("stop")
		end if
		if windowExists() then
			set wid to windowId
			tell application "iTerm" to close window id wid
		end if
	on error message
		say_("PhotoBridge couldn't stop everything. " & message, {"OK"}, 3600)
	end try
	continue quit
end quit
