# Stage D session 4: IMG_4122 (complex digital photo)

For Ted and ChatGPT. The session edits a fresh, disposable copy of **IMG_4122.HEIC** in `~/PhotoBridgeTrials/stage-d/img4122-d4/`. It starts as shot. The original is only read.

Ted has never edited this photo, so there is no blind comparison: he judges the result against the original. Don't give ChatGPT any assessment of the photo, Ted's or Claude Code's.

## Part 1. Start

1. **Service.** Press Control-C in the service window if it is still open (it has the old tools). Then:
   ```bash
   cd ~/src/photobridge/experiments/stage-d && pnpm service
   ```
2. **Tunnel.** If it isn't running, start it in a second window and paste the runtime key from 1Password when asked. Wait for **Tunnel is ready**.
   ```bash
   cd ~/src/photobridge/experiments/stage-d && ./start-tunnel.sh
   ```
3. **ChatGPT.** Refresh the tools of the connection used last time. Approve again on the `127.0.0.1:8765` page if asked. If there is no way to refresh, create a new connection (Tunnel, OAuth) named **PhotoBridge Stage D4**, or D5 if D4 exists.
4. Leave Photoshop open, but close any other documents in it. Photoshop can stop answering for up to a minute when large documents are open.

## Part 2. The session

Start a **new** chat outside any project with only that connection on, and paste:

```text
Use the PhotoBridge Stage D tools. First check that you have select_area, select_objects, gradient_mask, combine_masks and waiting_for_ted. If any is missing, stop and tell me: your tool list is out of date. Then call session_status and check that the picture is IMG_4122.

We are editing one iPhone photo, IMG_4122 (HEIC), as session 4 of the Stage D test. It is a disposable copy. Assess it yourself from the images; I won't give you an assessment first. This session tests the new masks, but use them only where the photo benefits.

This is a digital photo, not a slide: it starts as shot, white balance is relative (warmth and tint, -100 to +100), and DustMagic is not needed.

Process, with three planned approval points:
1. Camera Raw. Look at the whole image and at native-resolution regions of the important areas. Set the global adjustments and fix the framing if needed. Start moderately, then evaluate and refine on your own. APPROVAL 1: a whole-image before-and-after. If you cropped, tell me how much of the picture is removed.
2. Photoshop. When I approve, call start_photoshop_editing. Make the masks you need:
   - select_area for the subject, background or sky
   - select_objects for individual people or things, all in one call, with a box round each
   - make_mask for ellipses and skin tones, gradient_mask for gradual changes
   - combine_masks to add, subtract or intersect masks; refine_mask for edges
   Check each mask on the whole image and at native resolution along its important edges (overlay_region or show_mask) before adjusting through it. Then apply local adjustments and look at the edges again at native resolution for halos. APPROVAL 2: the completed local adjustments.
3. APPROVAL 3: the final result, and ask to save. Then call save_and_export and report the verification, including the metadata and orientation lines.

Rules:
- If a tool says Photoshop is busy, nothing was changed: call session_status, wait, and try again once it answers.
- Ask me only at the approval points, unless a decision is genuinely mine to make.
- Avoid redundant previews: adjustment and mask tools already return one.
- I can't see the preview images in this chat. At each approval point, describe the changes briefly and give me the full paths of the before and after files that compare_before_after returns. I'll look at them in Photoshop.
- Call waiting_for_ted as your last tool call every time you hand over to me.
- I may compare in Photoshop by hiding layers or stepping back in the History panel. If a tool says a layer is hidden or Photoshop is on an earlier step, ask me to put it back; don't adopt or work around it.
- If I change anything in Photoshop myself, call adopt_outside_changes before continuing.
```

## Part 3. Judging at the approval points

- **Approval 1:** open the two files ChatGPT names (in `~/PhotoBridgeTrials/stage-d/img4122-d4/before/`) in Photoshop and switch between their tabs.
- **Approvals 2 and 3:** use the working PSD. Hide and show the adjustment layers, then turn them all back on before replying. This should no longer stop ChatGPT.

## Part 4. Finish

Tell Claude Code when ChatGPT has saved and verified. Claude Code checks the files and measures the session. Afterwards, stop the tunnel (Control-C in its window).
