#!/bin/zsh
# Builds the PhotoBridge app and puts it in /Applications.   ./install.sh
# The app only holds windows and messages. The rest is in control.sh here, so changing that needs no new app (a rebuilt app makes
# macOS ask again whether it may control iTerm).
set -eu
here="${0:A:h}"; name="${PB_APP_NAME:-PhotoBridge}"; dest="${PB_APP_DEST:-/Applications}"; folder="${PB_APP_FOLDER:-${here:h}}"; env="${PB_APP_ENV:-}"
app="$dest/$name.app"; id="local.photobridge.${(L)name// /-}"
if [[ -e "$app" ]]; then
  [[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Contents/Info.plist" 2>/dev/null)" == "$id" ]] || { echo "$app exists and is not this app. Nothing was changed."; exit 1; }
  /usr/bin/pgrep -f "$app/Contents/MacOS/" >/dev/null && { echo "$name is open. Quit it first."; exit 1; }
fi
work="$(mktemp -d)"; trap 'rm -rf "${work:?}"' EXIT
python3 - "$here/PhotoBridge.applescript" "$work/main.applescript" "$name" "$folder" "$env" "$here/control.sh" <<'P'
import sys
src, out, name, folder, env, control = sys.argv[1:]
t = open(src).read()
q = lambda s: s.replace('\\', '\\\\').replace('"', '\\"')
for k, v in {'@NAME@': name, '@FOLDER@': folder, '@ENV@': env, '@CONTROL@': control}.items(): t = t.replace(k, q(v))
open(out, 'w').write(t)
P
/usr/bin/osacompile -s -o "$work/$name.app" "$work/main.applescript"
c="$work/$name.app/Contents"; pl() { /usr/libexec/PlistBuddy -c "$1" "$c/Info.plist"; }
pl "Add :CFBundleIdentifier string $id" 2>/dev/null || pl "Set :CFBundleIdentifier $id"
pl "Set :NSAppleEventsUsageDescription PhotoBridge starts its service and tunnel in iTerm."
[[ -f "$here/icon.icns" ]] && { cp "$here/icon.icns" "$c/Resources/applet.icns"; rm -f "$c/Resources/Assets.car"; pl "Delete :CFBundleIconName" 2>/dev/null || true; }
/usr/bin/codesign --force --deep -s - "$work/$name.app" 2>/dev/null
[[ -e "$app" ]] && rm -rf "${app:?}"
/bin/cp -R "$work/$name.app" "$app"; /usr/bin/codesign --verify "$app"; echo "Installed $app"
