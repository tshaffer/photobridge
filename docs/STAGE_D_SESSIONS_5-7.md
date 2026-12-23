# Stage D sessions 5 to 7

For Ted. Each session edits a fresh, disposable copy. The originals are only read.

| Session | Photo | Folder in `~/PhotoBridgeTrials/stage-d/` |
|---|---|---|
| 5 | IMG_2716 (Lori Birthday 2024) | `img2716-d5` |
| 6 | IMG_9500 (Maui 2024) | `img9500-d6` |
| 7 | IMG_4436 (Tahoe 2026) | `img4436-d7` |

Don't give ChatGPT any assessment of the photos, and don't send it this file: copy only the message in Part 2. All three run with the same PhotoBridge; nothing is changed between them. The results are reviewed together after session 7.

## Part 1. Start

Session 5 is already active. **For sessions 6 and 7 only**, first stop the service (Control-C in its window) and switch:

Session 6:
```bash
cd ~/src/photobridge/experiments/stage-d && npx tsx switch.ts img9500-d6
```
Session 7:
```bash
cd ~/src/photobridge/experiments/stage-d && npx tsx switch.ts img4436-d7
```

Then, for every session:

1. **Service:**
   ```bash
   cd ~/src/photobridge/experiments/stage-d && pnpm service
   ```
2. **Tunnel**, in a second window, if it isn't running. Paste the runtime key from 1Password when asked and wait for **Tunnel is ready**.
   ```bash
   cd ~/src/photobridge/experiments/stage-d && ./start-tunnel.sh
   ```
3. **ChatGPT.** Before session 5, refresh the connection's tools (the descriptions changed). Approve again on the `127.0.0.1:8765` page if asked.
4. Leave Photoshop open with no other documents in it.

## Part 2. The message for ChatGPT

Start a **new** chat outside any project with only the PhotoBridge connection on. Paste this, with the right photo name in the first line (IMG_2716, IMG_9500 or IMG_4436):

```text
The photo for this session is IMG_2716.

Use the PhotoBridge Stage D tools. First check that you have select_area, select_objects, gradient_mask, combine_masks and waiting_for_ted. If any is missing, stop and tell me: your tool list is out of date. Then call session_status and check that the picture is the one named above. If it isn't, stop and tell me.

This is an iPhone photo (HEIC), a disposable copy. It starts as shot, white balance is relative (warmth and tint, -100 to +100), and DustMagic is not needed. Assess it yourself from the images; I won't give you an assessment first.

How to edit:
- Judge first whether the photo needs a global change at all. Keep corrections as local as possible when the rest already looks good. Leave alone what doesn't need changing, and tell me if you think the photo needs no editing.
- Start with gentle values, especially on faces, and increase only if needed. In two earlier sessions I found your first adjustments too strong; a face at brightness +33 looked washed out and +20 with a little more warmth and saturation was right.
- Keep natural differences in lighting.
- When you correct one person or area, recheck the comparable ones for the same problem.
- Before you show me anything, judge the photo as a whole, not just the parts you changed.

Process, with at most two planned approvals:
1. Look at the whole image and at native-resolution regions of the important areas. If global adjustments or a crop are needed, make them in Camera Raw, then ask for APPROVAL 1 with a whole-image before-and-after. If you cropped, tell me how much of the picture is removed, and that the comparison's before file has the same crop: to judge the crop I open the original copy in the session's work folder, so give me that path too. If neither is needed, say so briefly, skip this approval and go straight on.
2. Call start_photoshop_editing. Make only the masks you need, and check each on the whole image and at native resolution along its important edges before adjusting through it. Apply the local adjustments and check the edges again for halos. Do your own final inspection.
3. APPROVAL 2: the completed photo. Ask to save. When I approve, call save_and_export and report the verification, including the metadata and orientation lines.

Rules:
- If select_objects warns of HIGH OVERLAP, inspect the masks it names before adjusting through them.
- If a tool says Photoshop is busy, nothing was changed: call session_status, wait, and try again once it answers.
- Ask me only at the approval points, unless a decision is genuinely mine to make.
- Avoid redundant previews: adjustment and mask tools already return one.
- I can't see the preview images in this chat. At each approval, describe the changes briefly and give me the full paths of the before and after files that compare_before_after returns. I'll look at them in Photoshop.
- Call waiting_for_ted as your last tool call every time you hand over to me.
- I may compare in Photoshop by hiding layers or stepping back in the History panel. If a tool says a layer is hidden or Photoshop is on an earlier step, ask me to put it back; don't adopt or work around it.
- If I change anything in Photoshop myself, call adopt_outside_changes before continuing.
```

## Part 3. Judging

- **Approval 1** (if there is one): open the two files ChatGPT names in Photoshop and switch between their tabs.
- **Approval 2:** use the working PSD. Hide and show the adjustment layers, then turn them all back on before replying.
- Tell ChatGPT plainly if something is too strong, not needed, or missed. That feedback is what these sessions measure.

## Part 4. Finish each session

Tell Claude Code when ChatGPT has saved and verified. Claude Code checks the files and the timing and closes the PSD if asked. Then go back to Part 1 for the next photo. Stop the tunnel when you are done for the day.

## Targets

| Measure | Target |
|---|---|
| First call to finished export | under 20 min |
| ChatGPT's work plus tool execution | under 7 min (proposed; ChatGPT suggested 10) |
| Approved without corrective feedback | at least 5 of the 6 photos in sessions 5 to 10 |
| Manual image edits by Ted | 0 |
| Originals unchanged | all |
| Visible artifacts, unnecessary adjustments | none |
