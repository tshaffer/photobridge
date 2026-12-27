// Keeps Photoshop out of Ted's way while PhotoBridge works in it (his request, 22 December 2026).
// When Photoshop opens or copies a document, its window moves to just behind the active app, so it covers Chrome whenever a small app is active;
// and Generative Fill's progress box floats above every app. Hiding Photoshop beforehand isn't enough, because it un-hides itself each time.
// So a small watcher runs while PhotoBridge has a command in Photoshop, and hides Photoshop whenever it shows itself, unless Photoshop is the active
// app (Ted is using it). Photoshop then stays hidden: clicking it in the Dock shows it. No extra macOS permission is needed.
// Any failure here only means that Photoshop stays visible; it never affects a command.
import { type ChildProcess, execFile, spawn } from 'node:child_process';

const WATCH = `ObjC.import('AppKit'); ObjC.import('unistd'); function run() { var ws = $.NSWorkspace.sharedWorkspace, end = Date.now() + 600000;
  while (Date.now() < end && $.getppid() != 1) { var a = $.NSRunningApplication.runningApplicationsWithBundleIdentifier('com.adobe.Photoshop');
    if (a.count == 1) { var p = a.objectAtIndex(0); if (!p.hidden && !p.active) p.hide; }
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.05)); } }`;
const IDLE = 5000; // keeps watching between commands that follow each other
let showing = 0, busy = 0, watcher: ChildProcess | null = null, stop: NodeJS.Timeout | null = null;
process.on('exit', () => watcher?.kill());

/** Runs one Photoshop command with Photoshop kept out of sight. */
export async function outOfSight<T>(fn: () => Promise<T>): Promise<T> {
  if (process.env.PB_SHOW_PHOTOSHOP === '1' || showing) return fn();
  busy++; if (stop) { clearTimeout(stop); stop = null; }
  if (!watcher) { const c = spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-e', WATCH], { stdio: 'ignore' }), gone = () => { if (watcher === c) watcher = null; }; watcher = c; c.unref(); c.on('error', gone); c.on('exit', gone); }
  try { return await fn(); } finally { if (--busy === 0) { stop = setTimeout(() => { stop = null; watcher?.kill(); watcher = null; }, IDLE); stop.unref(); } }
}

const UNHIDE = `ObjC.import('AppKit'); function run() { for (var i = 0; i < 40; i++) { var a = $.NSRunningApplication.runningApplicationsWithBundleIdentifier('com.adobe.Photoshop');
  if (a.count != 1) return 'not running'; var p = a.objectAtIndex(0); if (!p.hidden) return 'shown'; p.unhide; $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.05)); } return 'still hidden'; }`;
export const unhide = () => new Promise((z) => execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', UNHIDE], { timeout: 10000 }, z));
/** Runs one command with Photoshop shown, though never brought forward, then out of sight again. Needed when the first document is opened: a document
 *  opened while Photoshop is hidden and has no other can't be copied or exported, even later ("The command Get is not currently available"). */
export async function inSight<T>(fn: () => Promise<T>): Promise<T> {
  if (process.env.PB_SHOW_PHOTOSHOP === '1') return fn();
  showing++; if (stop) { clearTimeout(stop); stop = null; }
  const w = watcher; watcher = null; if (w) { w.ref(); await new Promise<void>((z) => { const late = setTimeout(z, 2000); w.once('exit', () => { clearTimeout(late); z(); }); w.kill(); }); }
  try { await unhide(); return await fn(); }
  finally { showing--; void outOfSight(async () => {}); }
}

/** Runs a step without hiding Photoshop, or bringing it anywhere: Ted is using, or about to use, one of its windows (handedit.ts). */
export async function asIs<T>(fn: () => Promise<T>): Promise<T> {
  showing++; if (stop) { clearTimeout(stop); stop = null; }
  const w = watcher; watcher = null; if (w) { w.ref(); await new Promise<void>((z) => { const late = setTimeout(z, 2000); w.once('exit', () => { clearTimeout(late); z(); }); w.kill(); }); }
  try { return await fn(); } finally { showing--; }
}
