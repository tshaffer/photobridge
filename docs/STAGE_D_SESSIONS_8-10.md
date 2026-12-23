# Stage D sessions 8 to 10

For Ted. Each session edits a fresh, disposable copy. The originals are only read. The order was shuffled.

| Session | Picture | Folder in `~/PhotoBridgeTrials/stage-d/` |
|---|---|---|
| 8 | IMG_2368 (Park City 2025) | `img2368-d8` |
| 9 | DSC06763 (slide, TBatch-10) | `dsc06763-d9` |
| 10 | IMG_7171 (Northeast 2025) | `img7171-d10` |

**Don't tell ChatGPT what kind of test each picture is**, and don't send it this file. Copy only the message for the session.

## Part 1. Start

**Session 8 is already active.** Stop the old service first (Control-C in its window): it still has the old code.

**Before session 9**, stop the service and switch:
```bash
cd ~/src/photobridge/experiments/stage-d && npx tsx switch.ts dsc06763-d9
```

**Before session 10**, stop the service and switch:
```bash
cd ~/src/photobridge/experiments/stage-d && npx tsx switch.ts img7171-d10
```

Then, for every session:

1. Start the service:
   ```bash
   cd ~/src/photobridge/experiments/stage-d && pnpm service
   ```
2. If the tunnel isn't running, start it in a second window. Paste the runtime key from 1Password when asked and wait for **Tunnel is ready**.
   ```bash
   cd ~/src/photobridge/experiments/stage-d && ./start-tunnel.sh
   ```
3. **Before session 8 only:** refresh the PhotoBridge connection's tools in ChatGPT, since there is a new one. Approve again on the `127.0.0.1:8765` page if asked.
4. Leave Photoshop open with no other documents in it.
5. Start a **new** chat outside any project with only the PhotoBridge connection on, and paste the session's message below.

## Part 2. Messages for ChatGPT

### Session 8

```text
The photo for this session is IMG_2368.

Use the PhotoBridge Stage D tools. First check that you have remove_spots, select_objects, gradient_mask and waiting_for_ted. If any is missing, stop and tell me: your tool list is out of date. Then call session_status and check that the picture is the one named above. If it isn't, stop and tell me.

This is an iPhone photo (HEIC), a disposable copy. It starts as shot, white balance is relative (warmth and tint, -100 to +100), and DustMagic is not needed. Assess it yourself from the images; I won't give you an assessment first.

How to edit:
- Judge first whether the picture needs editing at all. "No editing needed" is a good result: if you think so, tell me why and ask me to confirm. Don't save or export unless I ask.
- Keep corrections as local as possible when the rest already looks good. Leave alone what doesn't need changing.
- Start with gentle values, especially on faces, and increase only if needed.
- Keep natural differences in lighting, and the mood of the place.
- When you correct one person or area, recheck the comparable ones for the same problem.
- Before you show me anything, judge the picture as a whole, not just the parts you changed.
- remove_spots: use it only for small flare spots, isolated dust or blemishes, and small marks on plain backgrounds. Not on faces, important edges or complex subjects. Check the result and undo it if it looks worse. At the end, tell me how many repairs you tried and how many you undid.

Process, with at most two planned approvals:
1. Look at the whole image and at native-resolution regions of the important areas. If global adjustments, straightening or a crop are needed, make them in Camera Raw, then ask for APPROVAL 1 with a whole-image before-and-after. If you changed the framing, judge it from the original framing with the crop outlined, tell me how much is removed, and give me the path of that uncropped file too. If nothing is needed here, say so briefly, skip this approval and go straight on.
2. If local work is needed, call start_photoshop_editing. Make only the masks you need, and check each on the whole image and at native resolution along its important edges before adjusting through it. Apply the local adjustments and check the edges again for halos. Do your own final inspection.
3. APPROVAL 2: the completed photo. Ask to save. When I approve, call save_and_export and report the verification, including the metadata and orientation lines.

Rules:
- If select_objects warns of HIGH OVERLAP, inspect the masks it names before adjusting through them.
- If a tool says Photoshop is busy, nothing was changed: call session_status, wait, and try again once it answers.
- If a tool says Camera Raw did not apply PhotoBridge's settings, stop and tell me.
- Ask me only at the approval points, unless a decision is genuinely mine to make.
- Avoid redundant previews: adjustment and mask tools already return one.
- I can't see the preview images in this chat. At each approval, describe the changes briefly and give me the full paths of the before and after files that compare_before_after returns. I'll look at them in Photoshop.
- Call waiting_for_ted as your last tool call every time you hand over to me.
- I may compare in Photoshop by hiding layers or stepping back in the History panel. If a tool says a layer is hidden or Photoshop is on an earlier step, ask me to put it back; don't adopt or work around it.
- If I change anything in Photoshop myself, call adopt_outside_changes before continuing.
```

### Session 9

```text
The picture for this session is DSC06763.

Use the PhotoBridge Stage D tools. First check that you have remove_spots, select_objects, gradient_mask and waiting_for_ted. If any is missing, stop and tell me: your tool list is out of date. Then call session_status and check that the picture is the one named above. If it isn't, stop and tell me.

This is a scanned slide (ARW), a disposable copy. It starts with SlideScan's framing and Camera Raw's Adobe Color look, which PhotoBridge keeps. Assess it yourself from the images; I won't give you an assessment first.

How to edit:
- Judge first whether the picture needs editing at all. "No editing needed" is a good result: if you think so, tell me why and ask me to confirm. Don't save or export unless I ask.
- Keep corrections as local as possible when the rest already looks good. Leave alone what doesn't need changing.
- Start with gentle values, especially on faces, and increase only if needed.
- Keep natural differences in lighting, and the mood of the place.
- When you correct one person or area, recheck the comparable ones for the same problem.
- Before you show me anything, judge the picture as a whole, not just the parts you changed.
- remove_spots: use it only for small flare spots, isolated dust or blemishes, and small marks on plain backgrounds. Not on faces, important edges or complex subjects. Check the result and undo it if it looks worse. At the end, tell me how many repairs you tried and how many you undid.

Process, with at most two planned approvals:
1. Look at the whole image and at native-resolution regions of the important areas. If global adjustments, straightening or a crop are needed, make them in Camera Raw, then ask for APPROVAL 1 with a whole-image before-and-after. If you changed the framing, judge it from the original framing with the crop outlined, tell me how much is removed, and give me the path of that uncropped file too. If nothing is needed here, say so briefly, skip this approval and go straight on.
2. Call start_photoshop_editing. If the slide has dust or scratches worth cleaning, start DustMagic in interactive mode: I clean the image and tell you, then you call dustmagic_finish. That handoff is not an approval. Do it before remove_spots and local adjustments.
3. Make only the masks and local adjustments you need, and check each mask at native resolution along its important edges. Do your own final inspection.
4. APPROVAL 2: the completed picture. Ask to save. When I approve, call save_and_export and report the verification, including the metadata and orientation lines.

Rules:
- If select_objects warns of HIGH OVERLAP, inspect the masks it names before adjusting through them.
- If a tool says Photoshop is busy, nothing was changed: call session_status, wait, and try again once it answers.
- If a tool says Camera Raw did not apply PhotoBridge's settings, stop and tell me.
- Ask me only at the approval points, unless a decision is genuinely mine to make.
- Avoid redundant previews: adjustment and mask tools already return one.
- I can't see the preview images in this chat. At each approval, describe the changes briefly and give me the full paths of the before and after files that compare_before_after returns. I'll look at them in Photoshop.
- Call waiting_for_ted as your last tool call every time you hand over to me.
- I may compare in Photoshop by hiding layers or stepping back in the History panel. If a tool says a layer is hidden or Photoshop is on an earlier step, ask me to put it back; don't adopt or work around it.
- If I change anything in Photoshop myself, call adopt_outside_changes before continuing.
```

### Session 10

```text
The photo for this session is IMG_7171.

Use the PhotoBridge Stage D tools. First check that you have remove_spots, select_objects, gradient_mask and waiting_for_ted. If any is missing, stop and tell me: your tool list is out of date. Then call session_status and check that the picture is the one named above. If it isn't, stop and tell me.

This is an iPhone photo (HEIC), a disposable copy. It starts as shot, white balance is relative (warmth and tint, -100 to +100), and DustMagic is not needed. Assess it yourself from the images; I won't give you an assessment first.

How to edit:
- Judge first whether the picture needs editing at all. "No editing needed" is a good result: if you think so, tell me why and ask me to confirm. Don't save or export unless I ask.
- Keep corrections as local as possible when the rest already looks good. Leave alone what doesn't need changing.
- Start with gentle values, especially on faces, and increase only if needed.
- Keep natural differences in lighting, and the mood of the place.
- When you correct one person or area, recheck the comparable ones for the same problem.
- Before you show me anything, judge the picture as a whole, not just the parts you changed.
- remove_spots: use it only for small flare spots, isolated dust or blemishes, and small marks on plain backgrounds. Not on faces, important edges or complex subjects. Check the result and undo it if it looks worse. At the end, tell me how many repairs you tried and how many you undid.

Process, with at most two planned approvals:
1. Look at the whole image and at native-resolution regions of the important areas. If global adjustments, straightening or a crop are needed, make them in Camera Raw, then ask for APPROVAL 1 with a whole-image before-and-after. If you changed the framing, judge it from the original framing with the crop outlined, tell me how much is removed, and give me the path of that uncropped file too. If nothing is needed here, say so briefly, skip this approval and go straight on.
2. If local work is needed, call start_photoshop_editing. Make only the masks you need, and check each on the whole image and at native resolution along its important edges before adjusting through it. Apply the local adjustments and check the edges again for halos. Do your own final inspection.
3. APPROVAL 2: the completed photo. Ask to save. When I approve, call save_and_export and report the verification, including the metadata and orientation lines.

Rules:
- If select_objects warns of HIGH OVERLAP, inspect the masks it names before adjusting through them.
- If a tool says Photoshop is busy, nothing was changed: call session_status, wait, and try again once it answers.
- If a tool says Camera Raw did not apply PhotoBridge's settings, stop and tell me.
- Ask me only at the approval points, unless a decision is genuinely mine to make.
- Avoid redundant previews: adjustment and mask tools already return one.
- I can't see the preview images in this chat. At each approval, describe the changes briefly and give me the full paths of the before and after files that compare_before_after returns. I'll look at them in Photoshop.
- Call waiting_for_ted as your last tool call every time you hand over to me.
- I may compare in Photoshop by hiding layers or stepping back in the History panel. If a tool says a layer is hidden or Photoshop is on an earlier step, ask me to put it back; don't adopt or work around it.
- If I change anything in Photoshop myself, call adopt_outside_changes before continuing.
```

## Part 3. Judging

- **Approval 1** (if there is one): open the files ChatGPT names in Photoshop and switch between their tabs.
- **Approval 2:** use the working PSD. Hide and show the adjustment layers, then turn them all back on before replying.
- If ChatGPT proposes not to edit, answer as you honestly see it.
- Tell ChatGPT plainly if something is too strong, not needed, or missed.

## Part 4. After each session

Tell Claude Code when ChatGPT has finished. Claude Code checks the files and the timing. Stop the tunnel when you are done for the day.

## Success criteria (agreed with ChatGPT 2026-12-20)

| Measure | Target |
|---|---|
| Accepted without corrective intervention | yes |
| Editing time, first call to finished export | under 20 min |
| ChatGPT plus tools | under 7 min |
| Manual image edits by Ted | 0 (the DustMagic cleaning in session 9 is recorded separately) |
| Planned approvals | at most 2 |
| Unnecessary adjustments | none |
| Original unchanged; export metadata and orientation verified | all |
| Decision not to edit | correct when warranted |

Also recorded: whether `remove_spots` was used, how many repairs were tried, and whether any was undone.
