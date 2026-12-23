# Stage D session 3: IMG_8726 (iPhone photo)

For Ted and ChatGPT. The session edits a fresh, disposable copy of **IMG_8726.heic** in `~/PhotoBridgeTrials/stage-d/img8726-d3/`. It starts as shot, with no settings. The original is only read. There is no known earlier edit by Ted, so no blind comparison is planned: Ted judges the result on its own, against the original.

## Part 1. Start

1. **Service.** Press Control-C in the service window if it is still open. Then, in that window or a new one:
   ```bash
   cd ~/src/photobridge/experiments/stage-d && pnpm service
   ```
2. **Tunnel.** If it isn't running, start it in a second window and paste the runtime key from 1Password when asked. Wait for **Tunnel is ready**.
   ```bash
   cd ~/src/photobridge/experiments/stage-d && ./start-tunnel.sh
   ```
3. **ChatGPT.** In the settings of the **PhotoBridge Stage D3** connection, refresh its tools. Approve again on the `127.0.0.1:8765` page if asked. If there is no way to refresh, create a new connection named **PhotoBridge Stage D4** (Tunnel, OAuth).
4. Leave Photoshop open.

## Part 2. The session

Start a **new** chat outside any project with only that connection on, and paste:

```text
Use the PhotoBridge Stage D tools. First check that you have the waiting_for_ted tool and that raw_set_settings has a warmth setting. If either is missing, stop and tell me: your tool list is out of date.

We are editing one iPhone photo, IMG_8726 (HEIC), as session 3 of the Stage D test. It is a disposable copy. Assess it yourself from the images; I won't give you my assessment first.

This is a digital photo, not a slide:
- It starts as shot. White balance is relative: use warmth and tint (-100 to +100), not kelvin temperature.
- Skip DustMagic.

Process, with three planned approval points:
1. Camera Raw. Look at the whole image and at native-resolution regions of the important areas. Set the global adjustments and fix the framing if needed. Start moderately, then evaluate and refine on your own. APPROVAL 1: a whole-image before-and-after.
2. Photoshop. When I approve, call start_photoshop_editing. Make masks for the areas that need local work, check each overlay at native resolution and refine it, then apply local adjustments and check the affected regions. APPROVAL 2: the completed local adjustments.
3. APPROVAL 3: the final result, and ask to save. Then call save_and_export and report the verification, including the metadata and orientation lines.

Rules:
- Ask me only at the approval points, unless a decision is genuinely mine to make.
- Avoid redundant previews: adjustment tools already return one.
- I can't see the preview images in this chat. At each approval point, describe the changes briefly; I'll look at the files in Photoshop.
- Call waiting_for_ted as your last tool call every time you hand over to me.
- I may compare in Photoshop by hiding layers or stepping back in the History panel. If a tool says a layer is hidden or Photoshop is on an earlier step, ask me to put it back; don't adopt or work around it.
- If I change anything in Photoshop myself, call adopt_outside_changes before continuing.
```

## Part 3. Judging at the approval points

- **Approval 1:** open both TIFFs in `~/PhotoBridgeTrials/stage-d/img8726-d3/before/` in Photoshop and switch between their tabs: `start-….tif` is before and `current.tif` is after. If there is more than one `start-…` file, use the newest.
- **Approvals 2 and 3:** use the working PSD. Hide and show the adjustment layers, then turn them all back on before replying.

## Part 4. Finish

Tell Claude Code when ChatGPT has saved and verified. Claude Code checks the files and measures the session. Afterwards, stop the tunnel (Control-C in its window).
