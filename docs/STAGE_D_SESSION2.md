# Stage D session 2: DSC03190

For Ted and ChatGPT. The session edits a fresh, disposable copy of **DSC03190** (SlideScan `T006/DSC03190`, never hand-edited) in `~/PhotoBridgeTrials/stage-d/dsc03190-d2/`. It starts from SlideScan's settings only: orientation 4 (scanned mirrored, flipped top to bottom for display), crop and a −4.55° straighten. The original scan is only read.

## Part 1. Start

1. **Service.** If the service window from session 1 is still open, press Control-C in it. Then, in that window or a new one:
   ```bash
   cd ~/src/photobridge/experiments/stage-d && pnpm service
   ```
2. **Tunnel.** If it isn't running, start it in a second window and paste the runtime key from 1Password when asked:
   ```bash
   cd ~/src/photobridge/experiments/stage-d && ./start-tunnel.sh
   ```
   Wait for **Tunnel is ready**.
3. **ChatGPT.** Use the existing **PhotoBridge Stage D3** connection. If ChatGPT reports an authorization problem, reconnect it and click **Approve** on the `127.0.0.1:8765` page. No new connection is needed.
4. Leave Photoshop open. DustMagic should be closed.

## Part 2. The session

Note the time, start a **new** chat outside any project with only the Stage D plugin on, and paste:

```text
Use the PhotoBridge Stage D tools. We are editing one scanned slide, DSC03190, as session 2 of the Stage D test. It is a disposable copy and you haven't seen it before. Assess it yourself from the images; I won't give you my assessment first.

Process, with three planned approval points:
1. RAW. Look at the whole image and at native-resolution regions of the important areas. Set the global Camera Raw adjustments (white balance, exposure and tone, presence, only small amounts of sharpening and noise reduction) and fix the framing if needed. Start moderately, then evaluate and refine on your own. APPROVAL 1: show me a whole-image before-and-after.
2. Photoshop. When I approve, call start_photoshop_editing. If there are faces or areas that need local work, make masks (ellipses, limited to skin tones for faces), check the overlay at native resolution and refine it, then apply local adjustments and check the affected regions. APPROVAL 2: show me the completed local adjustments.
3. DustMagic. Start the handoff in interactive mode. I clean the image, then tell you; call dustmagic_finish. Check the result at native resolution and tell me about anything left that needs a manual fix.
4. APPROVAL 3: show me the final result and ask to save. Then call save_and_export and report the verification.

Rules:
- Ask me only at the approval points, unless a decision is genuinely mine to make.
- Avoid redundant previews: adjustment tools already return one.
- Call waiting_for_ted as your last tool call every time you hand over to me (approval, dustmagic, manual_edit or question). It changes nothing; it lets Claude Code measure your time, my time and processing time separately.
- I may compare in Photoshop by hiding layers or stepping back in the History panel. If a tool says a layer is hidden or Photoshop is on an earlier step, ask me to put it back; don't adopt or work around it.
- If I change anything in Photoshop myself, call adopt_outside_changes before continuing.
```

## Part 3. Finish

When ChatGPT has saved and verified, tell Claude Code. Claude Code:
- checks the files independently;
- reports the time split (`npx tsx timing.ts dsc03190-d2`), manual operations, tool calls and iterations;
- records everything in STATUS.md.

There is no earlier version of this slide for a blind comparison: you judge the result on its own.

Afterwards, stop the tunnel (Control-C in its window).
