# PhotoBridge: Status

**Phase 1, technical experiments.** Stage A finished December 17, 2026. Stage B finished December 17, 2026; the service and tunnel are stopped, and the test plugins were removed. Stages C and D are replaced by [REVISED_PLAN.md](REVISED_PLAN.md), which focuses on Camera Raw and the real editing workflow; ChatGPT approved it, with amendments, on December 17. Stage C finished December 17. All tests passed or answered their questions; the main findings are below. ChatGPT approved Stage D on December 17. The experimental service is built and rehearsed locally, and the delayed-command safeguard passed all 10 tests, 9 with Photoshop busy and 1 with a dialog open. Stage D is ready to run. Stage D instructions: [STAGE_D_INSTRUCTIONS.md](STAGE_D_INSTRUCTIONS.md). Phase 2 needs Ted's and ChatGPT's review of the results.

## Housekeeping before experiments (checked December 17, 11:13)

| Item | State | Action |
|---|---|---|
| Tunnel and prototype | Stopped | None |
| Photoshop 2027 | Running | Needed for H1; must have no photos open before stage C |
| `~/Pictures/DSC02705.psd` | Saved 8:26. Photoshop's auto-recovery copy is from 8:46, so it very likely has unsaved changes | **H1:** Ted resolves it before stage C. PhotoBridge and Claude Code must not save, discard or change it |
| `~/Pictures/DSC02703.psd` | Saved 6:13; no auto-recovery copy | Ted closes it if it's open |
| `/tmp/photobridge-preview-test.jpg` | Deleted December 17 with Ted's approval | None |

Photoshop wasn't queried directly, so whether a document is open or modified is inferred from files.

## Experiment sequence

Results are labeled **verified**, **documented** or **assumption**.

### Stage A: local only (Claude Code alone)

No ChatGPT, tunnel key, Photoshop or photos. Uses the tunnel client's built-in local control plane (`tunnel-client dev proxy`).

| ID | Test | Passes when |
|---|---|---|
| T1 | A minimal TypeScript MCP server returns text and an image, over stdio and over HTTP | Both connection types work locally with pinned packages |
| E7 | A test server reports only *which* variable names it receives, with a dummy key value | We know whether the key would be passed on, and a way to prevent it is shown |
| E1a | The TypeScript HTTP server checks locally made tokens | Missing, expired, wrong-issuer, wrong-audience, wrong-scope and wrong-user tokens are all refused |

### Stage B: ChatGPT session (Ted and ChatGPT)

| ID | Test | Passes when |
|---|---|---|
| T2 | ChatGPT calls the TypeScript server through the tunnel | Text and image both arrive |
| E2a | **Resolution:** ChatGPT reads random codes of decreasing size, in native regions of several sizes and one whole-image preview | We know the largest region at which fine detail is read reliably |
| E2b | **Photographic judgment:** ChatGPT describes native regions with known dust, scratches, noise, facial artifacts or lost detail, mixed with clean controls | Hits, misses and false alarms are recorded for each defect type |
| E1b | ChatGPT signs in to a throwaway sign-in service on this Mac (the built-in demo can't complete a sign-in) | Sign-in finishes and a tool call works |

**How E2 stays fair:**

- Regions have neutral names and a random order. The answers stay in a file on this Mac until ChatGPT has finished, and aren't included in anything pasted to it.
- E2b uses defects added to disposable copies, whose positions are known exactly, and real defects labeled by Ted.
- Each defect is shown at native size and enlarged. Seen only when enlarged suggests a **resolution** limit; missed at both sizes suggests an **interpretation** limit.
- ChatGPT may answer "can't tell". Clean controls measure false alarms.

If E1b can't finish because the sign-in page isn't reachable, a hosted provider is needed (**E1c**). Before any account is created, Ted gets the options with costs, security implications and maintenance.

### Stage C: Photoshop (Ted at the Mac)

Uses copies of PSDs in a separate experiment folder on the internal drive.

| ID | Test | Passes when |
|---|---|---|
| E6 | Identify Photoshop 2027 while the Beta is also running | The intended one is always identified, or PhotoBridge refuses |
| E3 | Time full-resolution exports of a 163 MB and a 316 MB PSD, several runs each | Times and memory are recorded. Target: under 15 seconds for a routine view; the tunnel's limit is 120 |
| E4 | Force a timeout and a mid-edit error | The actual state is always identified, nothing is applied twice, and user layers are unchanged |
| E5 | Try reads and edits with a dialog, Camera Raw and a running filter open | Each ends in a clear "busy" or "unknown" result, and nothing is edited |

## Results

### Stage A (December 17, 2026)

30 of 30 checks passed, in two consecutive runs. Steps to repeat them are in [experiments/stage-a](../experiments/stage-a/README.md).

**T1, TypeScript: works locally (verified).** Text and images arrived unchanged over stdio and HTTP, both directly and through the tunnel client's local proxy.

| Image | Encoded size | Time through the proxy |
|---|---|---|
| 1,200 px noise | 2.6 MiB | 82–93 ms |
| 2,000 px noise | 8.35 MiB | 245–272 ms |

- These times exclude the internet and ChatGPT. Noise compresses poorly, so a photo region of the same size would be smaller.
- A message of about 17 MiB also got through, so the local proxy doesn't enforce the tunnel's documented 10 MiB limit. That limit is still **documented, not verified**.

**E7, key handling: the prototype's setup passes the key on (verified).** With the key in an environment variable, a stdio server started by the tunnel client receives it.

| Setup | Server receives the key | Key visible in the process list to programs run by the same user |
|---|---|---|
| Key in an environment variable (prototype) | **Yes** | **Yes** |
| Same, with the server started through `env -i` | No | Yes, on the tunnel client (same key setup as above) |
| Key in a private file | No | No |

The key didn't appear in the tunnel client's log. A private file can still be read by any program running as Ted. An HTTP server started separately isn't a child of the tunnel client, so it doesn't inherit its variables (**by design, not tested here**).

**E1a, token checks: pass (verified).** Only a correct token for the allowed user ran a tool. Refused, with no tool run:

- missing, malformed, altered, unsigned, or signed with the wrong key or method
- expired, not yet valid, or with no expiry
- wrong issuer, and wrong or missing audience, user or scope
- token placed in the address, foreign Host or Origin, and signing keys unreachable

Through the local proxy, a correct token reached the server, and refusals came back with the sign-in challenge intact.

**Limits:** the tokens and sign-in service were local stand-ins. This doesn't show that ChatGPT can sign in.

**What we learned for the design**

1. Use a separately started local HTTP server, not a stdio server started by the tunnel client. It's needed for sign-in and keeps the key away from PhotoBridge.
2. The HTTP server must publish its sign-in discovery document, or the tunnel client never becomes ready. This happened during testing.
3. TypeScript is the recommended language, subject to T2 in stage B.

### Stage B preparation (December 17, 2026)

Rehearsed on this Mac with a dummy key and no contact with OpenAI: 5 of 5 checks passed. Steps are in [STAGE_B_INSTRUCTIONS.md](STAGE_B_INSTRUCTIONS.md).

**Verified locally**

- **The separately started service doesn't receive the tunnel key.** It was absent from the service's environment while the tunnel client ran with a dummy key. The service also refuses to start in a window where a key variable is set.
- The launcher keeps the key in a private temporary file and deletes it when it stops.
- Images come in order, at most three at a time. Enlarged images stay locked until every native-size evaluation is recorded, and recorded answers can't be changed.

**Change to E1b: the built-in demo can't test sign-in.** In v0.0.23 it advertises sign-in, registration and token pages but answers 404 for them, and it accepts calls without a token. Its replacement is a throwaway sign-in service on this Mac, with no outside account.

- The tunnel's documentation says registration and token calls can be forwarded through it, while the sign-in page opens directly in the browser. Locally, the tunnel client registered both endpoints for forwarding.
- This only works if sign-in is served from the same address as PhotoBridge. A separate port was refused.
- **Not yet known:** whether ChatGPT accepts a sign-in page on this Mac. If it does, production may not need an outside provider, but sign-in would only work in a browser on this Mac.

### Stage B results: connection and images (December 17, 2026)

**T2, ChatGPT through the tunnel: works (verified).** ChatGPT called the TypeScript service through the hosted tunnel, with no sign-in. The service never received the tunnel key.

**Size limit: lower than documented (verified).** The documented limit is 10 MiB per message.

| Image sent (encoded size) | Result |
|---|---|
| 3.8 MiB | Received, code read correctly |
| 6.7 MiB and 8.6 MiB | Failed with an RPC error, after the service had sent them |
| 1.0 MiB | Not displayed; ChatGPT blamed its own handling |

ChatGPT asked three times for the first group of enlarged images (3.7 MiB in total) before reporting them displayed. It also asked for six native-size images a second time.

**Recommendation:** keep each response under 3 MiB.

**E2a, charts: fine detail arrives (verified).** ChatGPT read 55 of 64 codes. It marked the rest unreadable and guessed wrong none.

| Chart width | Smallest letters read in both charts |
|---|---|
| 1,000–2,000 px | 7 px tall |
| 3,000 px | 9 px tall |

Images 3,000 px wide appear to be shrunk on the way. Regions should be at most about 2,000 px wide.

**E2b, photo regions.** Scored by hand against Ted's labels. The 12 regions held 16 known defects: 7 real, from the slide or scan, and 9 added to copies.

| | Native (1,000 px) | Enlarged 2x |
|---|---|---|
| Real defects found | 7 of 7 | 7 of 7 |
| Added defects found | 5 of 9 | 6 of 9 |
| Origin given as "editing or restoration" | 0 times | 0 times |

- **Real dust, hair and fibers:** all found at both sizes. ChatGPT also found faint fibers in one control region that the answer key had missed.
- **Added defects found:** motion blur, blotchy skin, highlight clipping, colored noise and a smoothed face. It described the smoothed face as soft focus, not as retouching. It found posterization only when enlarged.
- **Added defects missed at both sizes:** oversharpening, a cloned patch and a soft pink color stain. Ted hasn't seen oversharpening or motion blur on his scans.
- **Origin:** ChatGPT never said a defect came from editing. Of 88 findings, it gave 54 an unsure origin and 34 a scan or film origin.
- **Controls:** no region was rated "no defect detected". In clean regions, ChatGPT correctly found tiny specks. It also rated deep shadows and warm skin tones as problems needing correction; these are judgments about the photo, not damage. It reported a color cast in most regions.
- **Correction advice:** for added defects, it often said correction was optional where Ted said yes.

**Resolution or interpretation?** Enlarging helped only once (posterization). The charts show 1,000 px regions arrive with fine detail. So the misses are mostly limits of **interpretation**, not resolution.

**What this means for the design**

1. ChatGPT is dependable for dust, hair and fibers, and for obvious tone, blur and noise problems. It's weak at spotting retouching that resembles real content, and it can't tell what editing caused.
2. PhotoBridge should keep its own record of what each edit changed. Comparisons with the baseline must come from that record, not from ChatGPT's judgment of origin.
3. Treat ChatGPT's color and shadow advice as suggestions for Ted, not as defects.
4. Use native-size regions of about 1,000–1,500 px. Offer enlargement only on request.

Scoring details: `experiments/stage-b/private/scores.json` (automatic first pass) plus the corrections above. The automatic matcher missed two finds in one region and counted one wrong match.

### Stage B results: sign-in (E1b, December 17, 2026)

**ChatGPT completed a sign-in to a service on this Mac, through the tunnel, with no outside provider (verified).** It then called a tool while signed in.

| Step | Path | Result |
|---|---|---|
| Discovery and registration | ChatGPT → tunnel → service | Worked |
| Approve page | Ted's browser → `http://127.0.0.1:8765` | Worked after a fix |
| Token exchange | ChatGPT → tunnel → service | Worked |
| Signed-in tool call | ChatGPT → tunnel → service | `pong: signed in` |

- ChatGPT sent the `resource` parameter. The tunnel translated it back to the service's local address, so the token was issued for that address.
- No token was written to the logs.

**Problem found and fixed:** after the redirect from ChatGPT, the browser sends `Origin: null` to the Approve page. The service's general Origin check refused it. The Approve page now does its own check, and a single-use code protects each request. The rehearsal covers this case.

**Limits**

- This sign-in service was a stand-in, with no password. Anyone who can click Approve in a browser on this Mac can sign in.
- Signing in works only from a browser on this Mac. ChatGPT on a phone or another computer would reach a page it can't open.
- A sign-in service on the Mac is enough for the first release. A production version needs real user confirmation, stored keys and tokens that can be revoked. Those are Phase 2 design questions. No outside account is needed.

### Stage C results, unattended part (December 17, 2026)

All tests ran on copies in `~/PhotoBridgeTrials/stage-c/` (Ted approved this folder), with Photoshop 2027 28.0.1 and Camera Raw 19.0.1. Scripts are in [experiments/stage-c](../experiments/stage-c/); logs are in the test folder's `log/`.

**Safety held throughout (verified).** Before and after every test, the originals in `Hand Edits/T001` and `T002` and their copies matched their SHA-256 fingerprints. No ARW or `.acr` file was ever modified. Camera Raw never rewrote a sidecar on open. Ted had no documents open in Photoshop, so the check that his documents stay untouched passed trivially. Photoshop was left with no documents open.

| Test | Result |
|---|---|
| **R1** settings without the Camera Raw window | **Passed.** The ARW opened with no window at 16-bit Display P3, 3203 × 4751. All eight global settings moved the image in the expected direction, and the document recorded each value exactly. Rotation swapped the dimensions. Straighten and crop changes took effect, and the new crop landed where expected (199 px trimmed from the left). Resetting the sidecar gave identical pixels. Crop, straighten and the face mask were byte-identical after every slider change. |
| **R2** adjustment-to-preview time on the Mac | **Passed, well inside the target.** 10 cycles: median 2.5 s, slowest 3.1 s (target: under 10 s good, under 20 s acceptable). Each cycle covers sidecar write, open, a 2,000 px whole-image preview, a 1,200 px native region, and close. The previews' brightness followed the exposure settings in exact order. Each preview pair was under 1.5 MB. Photoshop's memory rose from 1.3 to about 2.1 GB and stayed level. |
| **R3a** existing AI mask | **Works.** Changing the Facial Skin mask's exposure in the sidecar changed only the faces. The mask's fingerprint and `.acr` were unchanged. |
| **R3c** shape mask | **Works.** A radial mask written into the sidecar took effect, centered as specified. |
| **R3c** new AI mask | **Not possible, as expected, and a hazard found.** Face, subject and sky masks written without a computed mask had no effect at all, and **Camera Raw gave no error**. Likewise, if the `.acr` file is missing, an existing AI mask silently stops applying. PhotoBridge must check that the `.acr` file is present and matches before every render. |
| **R3b** Camera Raw Filter on a Smart Object | Not yet run. If the filter's window opened, Photoshop would be blocked until someone closed it, so it waits for Ted. |
| **R6** output files | **Passed.** Layered 16-bit PSD (2 layers, Display P3), 16-bit TIFF (Display P3), and full-size sRGB JPEG. All are 3203 × 4751, checked with exiftool and sharp. The TIFF's pixels equal the PSD's own composite (read by ImageMagick, 0 pixels different). Making previews left the working document's state and pixels unchanged. The December 15 JPEG turned out to record its settings: Photoshop quality 12, baseline, 4:4:4. The new JPEG matches those exactly (9.8 MB against 9.2 MB). Five native regions of the JPEG, including face, eyes, plaid and a corner, match the document within 0.7–0.8 of 255. That is closer than a half-resolution copy would be, so nothing was scaled. Saving took 4.1 s (PSD), 3.0 s (TIFF) and 1.1 s (JPEG). |
| **R7** coordinate mapping | **Passed.** On a marker image, 12 markers, including all four corners and edges, were found at exactly the converted position: 0 px error. Edge regions were clipped, not shifted, and were native size, each under 1.2 MB. On the cropped and straightened DSC02703 render, five regions aligned with the full-size image at exactly zero offset. Reading preview coordinates to the nearest whole pixel adds at most 1.2 px, which is half of one preview pixel. ChatGPT's choice of region by eye is tested in Stage D. |
| **E3** views from large PSDs | **Passed.** For the 163 MB and 316 MB PSDs, opening took 0.8–1.4 s and the views took 1.5–2.4 s (target 15 s). |
| **E4** timeout and mid-edit error | **Passed.** After a forced timeout, Photoshop finished the edit. PhotoBridge waited for it to answer, found the edit applied exactly once as one named history step, and didn't repeat it. A failed edit left a partial layer behind, because Photoshop doesn't roll back a named step on error. PhotoBridge detected it and reverted to the checkpoint. The user's layers were unchanged at the end. |
| **E6** Photoshop Beta running | **Passed.** With the Beta (28.2.0) started alongside, all commands reached Photoshop 2027 by its full path. Five identity checks succeeded, a render landed in 2027, and the Beta's identity would have been refused. The test quit the Beta afterwards. |

**Findings that change the design**

- **Camera Raw control is practical.** Sidecar plus scripted open covers global settings, geometry, existing AI masks and shape masks, at about 2.5 s a cycle.
- **AI masks still need Camera Raw's window to create** (one step for Ted). Their effects can then be tuned. PhotoBridge must check the `.acr` file before rendering.
- **Size difference from December 15 (verified, cause unknown).** Camera Raw renders DSC02703 at 3203 × 4751. The December 15 PSD and JPEG are 3150 × 4678, the same picture with about 25–37 px trimmed from each side. That trim happened after Camera Raw. Ted confirmed on December 17 that he most likely cropped it in Photoshop: one more manual operation in the baseline, and a crop for Stage D to reproduce or improve on.
- **Edits must check for partial results.** A named history step isn't rolled back when a script fails partway, so PhotoBridge must check the state and revert itself, as E4 did.
- **Small differences between exports (likely, not verified).** Separate 16-bit to 8-bit conversions differ by about 0.3 of 255, probably from Photoshop's dithering, so comparisons allow under 1 level.

**Criteria corrected during the run** (each recorded in the logs): R6's full-resolution check first required the JPEG to be three times closer than a half-resolution copy, which is too strict for smooth, out-of-focus areas. It now requires closer. Two test scripts had bugs (the 16-bit marker image, and a two-step resize in sharp) and were rerun after fixing.

### Stage C results, with Ted at the Mac (December 17, 2026)

| Test | Result |
|---|---|
| **R3b** Camera Raw Filter on a Smart Object | **Works without the window, with one limit.** A script applied the filter with +0.5 exposure, with no window, in 1.9 s. Running it again **adds a second filter** rather than changing the first, so changing a setting means removing and reapplying. Both filters survived saving and reopening the PSD. The ARW also opened **as** a Smart Object without the window. But re-rendering it after a sidecar change (replace contents), and editing its contents, both **opened Camera Raw's window** even with dialogs off. Ted had to cancel it twice. That route is unsuitable for PhotoBridge. |
| **R4** Photoshop face mask against the original | **Works when limited to the faces; Ted preferred it in one blind comparison.** Skin Tones with face detection alone covered three times the original area, including hands, arms, foliage and gravel: unusable. Limited to soft ellipses around the two faces (which ChatGPT would place from the preview), it overlapped the original mask by 77%. 7% fell outside, at the lips, an earring and the chin edge, and it missed 19%, mostly the brightest forehead. A Curves layer matched the original lift (face brightness 93 to 108 of 255). It saved as an editable layer with its mask. In a blind comparison of both faces, **Ted preferred the Photoshop version**. That is one rating of one photo. |
| **R5** DustMagic | **Passed with PhotoBridge's own handoff; DustMagic's Photoshop script is broken.** The script writes its launcher with old Mac line endings (CR), so the shell treats it as a single comment. DustMagic never starts, and Photoshop waits indefinitely. This explains Ted's earlier failures from Photoshop. Fix for DustMagic: `launchScript.lineFeed = "Unix"`. PhotoBridge instead exports a 16-bit TIFF and opens DustMagic with the same `--filelist` arguments through `open -W`. It waits for DustMagic to quit, then adds the result as "DustMagic Cleaned". **Interactive:** Ted cleaned with Save Brushed Image and Return to Photoshop; the layer came back at full size, 16-bit, Display P3, over the untouched original. **Automatic:** 14 s with no window, and the report confirmed success. **Cancel:** Close Without Saving (which needed two clicks, a DustMagic quirk) led to no layer and no change. Photoshop stayed responsive throughout, unlike with DustMagic's own script. Export took 1.3 s and bringing the result back 0.7–1.9 s. |
| **E5** Photoshop busy | **Busy is detectable, but a timed-out command is not cancelled.** With a long filter running, and with Image Size open, a read-only 5 s probe timed out, so "busy" was reported correctly. But an edit sent anyway **ran later**, as soon as the filter finished or the dialog was cancelled. The Camera Raw window case was shown in R3b: commands timed out and ran after Ted cancelled. A first "Camera Raw open" reading in E5 was invalid: a bug in the probe returned nothing, and the filter had already closed. Fixed, an idle probe answers in 0.2 s. |

**Rules this sets for PhotoBridge**

1. **Probe before every edit.** Use a read-only call with a short limit, and send the edit only if the probe answered with the expected value. On a timeout, report "busy" and send nothing, because anything sent will run later.
2. **Each edit is one named history step, and the state is checked afterwards** (E4).
3. **Check the `.acr` file before rendering** (R3).
4. **Exports exclude saved selections and alpha channels.** A saved selection rode along as transparency and spoiled the first R4 comparison images.
5. **Use PhotoBridge's own DustMagic handoff, not DustMagic's Photoshop script.**
6. **Don't re-render raw Smart Objects.** Re-render from the sidecar and the ARW instead (R1, R2).

**Housekeeping:** Photoshop has no documents open, DustMagic has quit, and Photoshop Beta has quit. All originals match their fingerprints. The test folder holds about 2.9 GB of copies and outputs.


### Stage D preparation (December 17, 2026)

The experimental service is in `experiments/stage-d/`. It has 21 narrowly scoped tools, always behind the Stage B sign-in. Sessions are in `~/PhotoBridgeTrials/stage-d/`.

**Starting copy, verified:** SlideScan's own code reproduced DSC02703's starting sidecar from a copy of its database: orientation 8, crop angle −5.092136°. It matches the crop in Ted's December 15 sidecar exactly. Camera Raw renders 3203 × 4751, SlideScan's size. Camera Raw applies sliders added to this minimal sidecar (exposure and white balance were checked).

The session `dsc02703-d1` has a read-only copy of the ARW (SHA-256 matches the original) and only that sidecar. The reference JPEG isn't in the session.

**Delayed-command safeguard (`safeguard.ts`), 9 of 9 passed**

| Test | Result |
|---|---|
| Normal edit | Applied once, verified by a separate read (about 0.2 s) |
| Photoshop busy when the edit arrives | Timed out, then expired inside Photoshop. Established as not applied; document unchanged |
| Slow edit that finishes after the time limit | Established as applied, exactly once |
| Photoshop stays busy | Editing blocked ("outcome unknown") until established; the delayed edit never applied |
| Change made outside PhotoBridge | Refused; nothing changed |
| Wrong file path, closed document | Refused |
| Second edit while one is running | Refused |
| Edit that fails partway | Undone and reported as failed |

The test also found and fixed a race in the single-edit lock: two simultaneous edits could both pass the check. The lock is now taken before the first await.

**Dialog open (`safeguard-dialog.ts`, with Ted), passed.** An edit was sent while Image Size was open.

- It was reported as "outcome unknown", and editing was blocked.
- A second edit was refused while the outcome was unknown.
- After Ted clicked Cancel, the queued edit ran, found it had expired, and changed nothing. PhotoBridge then established it as not applied.
- A new edit then worked.

This closes the E5 risk: a delayed command can no longer apply late.

**Local rehearsal (`rehearse.ts`), 28 of 28 steps as expected, run as `rehearsal-2`**

The rehearsal drives every tool through the MCP client and HTTP, without the tunnel. Times are measured on this Mac and exclude the tunnel and ChatGPT.

| Operation | Time |
|---|---|
| Change RAW settings, re-render, whole preview (1079 × 1600) | 1.9–2.3 s |
| Geometry change with preview | 2.0–2.1 s |
| Native region | 1.2 s |
| Before and after, whole image | 3.5 s |
| Mask with red overlay | 3.7 s |
| Refine mask | 2.5 s |
| Local adjustment with region preview | 2.9–3.2 s |
| Photoshop transition | 1.8 s |
| DustMagic (automatic, rehearsal only) | 13 s, layer placed under the adjustments |
| Save PSD, export JPEG, verify | 8 s |

- **Largest response:** 1.09 MiB.
- **Checked by hand:**
  - The mask overlays cover both faces.
  - Brightness 19 and 12 are visibly different.
  - Straighten +1° turns the picture clockwise, as documented. Rotating the earlier preview clockwise matches it best, by RMSE.
  - PSD layer order: Background, DustMagic Cleaned, adjustments, then later layers. The "faces" mask is kept in the PSD; the JPEG has 3 channels and no alpha.
- **Refusals worked:**
  - A RAW change in the Photoshop phase.
  - An edit after a hand-made layer, until adopted.
  - Undo of a step that isn't PhotoBridge's.
- **Bug found and fixed:** Photoshop gives histograms only for visible channels, so the first rehearsal's mask step failed. The safeguard undid each failed edit.

### Stage D session 1: defect found and fixed (December 17, 2026)

**Reported by ChatGPT:** white balance and crop showed in the renders, but tone settings didn't. Exposure +0.85 → +2.00 made no visible difference.

**Cause, verified:**
- Camera Raw read the session's sidecar as the 2003 process (PV 5.0). The sidecar had settings such as Sharpness but no `crs:ProcessVersion`.
- That process ignores the 2012 sliders: exposure, contrast, highlights, shadows, whites and blacks. Texture and dehaze don't exist in it.
- White balance and crop work under every process.
- The Stage C tests and the earlier probe didn't catch it. Ted's full sidecar had a process version, and the probe's sidecar only had exposure and white balance.

**Fix:**
- PhotoBridge now always writes `crs:ProcessVersion="15.4"`.
- Every render checks the process Camera Raw actually used, and refuses to continue if it isn't 15.4.
- An existing session gets the process version as a recorded revision, labeled as a PhotoBridge fix, not an outside change.

**Second defect, found while diagnosing:** sharp caches decoded images by file name. `compare_before_after` reads its "after" image from a fixed file name, so it could show a stale image. The cache is now off.

Several of my early diagnostic runs were misled by the same cache. They were rerun with it off.

**Exaggerated test (`fix-test.ts`):** run through the tools, on a rehearsal copy of the live session's pre-fix state.

| Setting | Mean L |
|---|---|
| Exposure +0.40 | 92.4 |
| Exposure +2.00 | 148.2 |
| Exposure −1.50 | 43.0 |
| Exposure +0.40 again | 92.4 (identical) |
| Contrast +60 | 85.4 |
| Shadows −80 | 59.1 |

The before-and-after "after" image changed with the settings. **PASS.**

**Effect on the session:**
- ChatGPT's tone judgements before the fix were made on renders without tone settings.
- Its white balance, crop and color judgements stand.
- The interruption counts towards the session's elapsed time, but not as Ted's manual operations.

### Stage D session 1: reconnection after the restart

- **Symptom:** after the service restart for the process-version fix, ChatGPT's reconnection always landed on "This sign-in request is not valid".
- **Cause (verified in signin.jsonl):** the service kept client registrations only in memory. ChatGPT kept sending the client ID that the previous service instance had issued and never registered again, so `/authorize` refused it.
- **Fix:** client registrations, which are public client IDs and their ChatGPT redirect addresses with no secrets, are now kept in `~/PhotoBridgeTrials/stage-d/signin-clients.json` (mode 600). On load, every stored redirect address must still be one of ChatGPT's. Signing keys and codes stay in memory only.
- **Test (spare port, scratch folder):** a client registered, the service restarted, and the same client got the approval page (200). An unknown client is still refused (400).
- **One-time cost:** the client ID issued before this fix is lost, so the ChatGPT connection had to be made once more ("PhotoBridge Stage D3"). Later restarts need only re-approval.

### Stage D session 1 (DSC02703): results

**Files, verified independently by Claude Code**
- Hand Edits/T002 originals: all 6 checksums OK (`shasum -c` against stage-c/log/originals.sha256).
- Trial ARW copy: SHA unchanged (968d1ea2…), still read-only.
- PSD `work/DSC02703-PhotoBridge.psd`: 3132 × 4651, RGB, **16-bit** (read from the PSD header; ChatGPT reported this as unverified), Display P3, 4 channels (RGB plus the saved "Faces" mask). Layers: Background, DustMagic Cleaned, Face tone - curves.
- JPEG `out/DSC02703-PhotoBridge.jpg`: 3132 × 4651, 8-bit, 3 components (no alpha), sRGB, 8.2 MB.
- All 38 tool calls succeeded.

**Measurements**

| Measure | Stage D | Dec 15 baseline | Target |
|---|---|---|---|
| Ted's manual operations (mechanical) | 4: DustMagic clean, save and return (about 3), Remove Tool on two marks (1, logged twice: detected and described) | about 18 comparable (20 including the 2 Tedography display steps, which were out of scope) | 7 or fewer |
| Ted's creative decisions | 5: tone too flat, tone approved, faces approved, fix the two marks, save approved | not counted separately | counted separately |
| Editing time | about 29 min: 17:53–17:55 Dec 17 before the defect, then 04:35–05:02 Dec 18. Includes Ted's reviews | about 44 min | under 20 min if practical |
| Interruption | defect diagnosis and fix, service restart, sign-in fix and reconnection, overnight. Not counted as editing time or manual operations | | |
| Tool calls | 38: 14 previews/regions, 3 compares, 6 RAW settings, 1 geometry, mask 3, local 1, DustMagic 2, adopt 1, log 1, save 1, verify 1, status/settings 3 | | |
| Iterations | RAW tone: 5 before the fix (judged without tone applied), 1 after Ted's "too flat". Mask: 1 make, 1 refine. Local adjustment: 1 | | |
| Response times | region preview median 1.8 s (max 4.5), whole preview 2.6 s (max 4.1), RAW settings 4.3 s (max 6.1), mask 5.9 s, save and export 8.8 s | | |

The time target was not met; the operation target was. Ted's review time is a large part of the 27 minutes after the restart.

**Blind comparison:** `~/PhotoBridgeTrials/stage-d/blind-d1/`, A and B assigned at random (key in log/blind-d1-key.json, not shown to Ted). Whole image at 2400 px high and four native-resolution regions. The two versions are cropped slightly differently (3132 × 4651 against 3150 × 4678), so regions are matched by proportion and line up only approximately.

**Blind comparison result (Ted, Dec 18):** whole image: **B preferred**. Woman's face, baby's face, right side, background: "hard to say" (no clear preference). Key revealed afterwards: **A = December 15, B = PhotoBridge Stage D.** Quality target (at least equal to the December 15 JPEG) met for this slide: preferred as a whole and indistinguishable in close-ups. DSC02703 isn't a fully blind test (ChatGPT knew the December 15 values), so later sessions should include a slide not edited before.

### Before session 2: time measurement (ChatGPT's request D)

**Session 1 split** (from calls.jsonl; each handover's gap also holds ChatGPT writing its reply and Ted's conversations with Claude Code about comparison images):

| Component | Time |
|---|---|
| PhotoBridge and Photoshop processing (inside tool calls) | 1.9 min |
| ChatGPT between tool calls | 3.1 min |
| Ted's review and decisions (4 handovers: tone, tone again, faces, save) | 19.3 min |
| Ted in DustMagic | 0.8 min |
| Ted's Remove Tool edit, including deciding to do it | 4.1 min |
| **Total** | **29.2 min** |

The time target was missed on review, not on processing.

**Added:** a 22nd tool, `waiting_for_ted(kind, about)`, which ChatGPT calls as its last call before handing over (kind: approval, dustmagic, manual_edit or question); it changes nothing. `timing.ts <session>` splits a session's time into processing, ChatGPT, Ted by kind, and unexplained long gaps, excluding interruptions over 30 minutes. Tested on a scratch copy (`timing-test.mts`): the tool is listed and the gap after it is counted as Ted's. The running service needs a restart to offer the tool.

### Before session 2: Ted comparing in Photoshop

Ted prefers to judge results in Photoshop by hiding layers or stepping back in the History panel. Two gaps were found and closed:
- **Hidden layers were dropped silently.** Exports flatten visible layers only, so a layer left hidden would have been missing from previews and from the final JPEG. Hiding a layer isn't a history step, so the safeguard couldn't see it. Previews, comparisons and save_and_export now refuse and name the hidden layers.
- **Stepping back could lose later steps.** adopt_outside_changes would have adopted an earlier step, and the next edit would then discard the later ones. An edit also checked the step by name only, and names can repeat (Ted's four "Remove Tool" steps). PhotoBridge now records the step's position in the history (Photoshop compares history states by identity, checked in a throwaway document). Previews, adoption and edits refuse while Photoshop is on an earlier step than PhotoBridge's last. Previews also now ask for adopt_outside_changes after outside changes, instead of previewing them unrecorded.
- **A flaw in the first version, found by the rehearsal:** PhotoBridge's own undo leaves a greyed later step, which the check mistook for Ted stepping back (26/28). Fixed by comparing with the position PhotoBridge expects.

**Tests:** `compare-test.ts` 15/15 (hidden layer refuses preview and save, showing it again works, outside steps need adoption, stepping back to a step with the same name refuses preview, adoption and edits with no step lost, returning to the latest step works). Full rehearsal 28/28 after the fix.

### Session 2 preparation: DSC03190

- **Slide:** chosen by Ted in SlideScan. `~/Pictures/DSC03190.ARW` is byte-identical to SlideScan's `Scans/T006/DSC03190.ARW` (SHA e6039c3f…). It has no hand edits.
- **Starting sidecar:** computed with SlideScan's own `prepareRawEdits` in dry-run mode on a copy of its database. The copy was deleted afterwards. Orientation **4** (scanned mirrored, flipped top to bottom for display), crop angle −4.554871°, 4706 × 3204.
- **Mirrored orientations added to raw_geometry.** It previously refused orientations 2, 4, 5 and 7, so ChatGPT couldn't have adjusted this slide's crop or straightening. The edge map now covers all eight orientations. Straightening is reversed for mirrored orientations, and quarter turns cycle 2→7→4→5. `mirror-test.ts` (probe copies of DSC03190, through the tools, previews compared with ImageMagick) passed 5/5: inset left and inset top each remove the named displayed edge, straighten +2 turns the picture clockwise, and rotate cw and ccw turn it the right way. Each result was 4–30 times closer to the right answer than the wrong one.
- **Session:** `dsc03190-d2` set up from the scan (read-only copy, SHA checked) and made the active session. Instructions are in `STAGE_D_SESSION2.md`.

### Stage D session 2 (DSC03190): results

**Files, verified independently by Claude Code**
- Scan original and trial ARW copy: SHA unchanged (e6039c3f…), copy still read-only. Hand Edits/T002 originals: all 6 checksums OK.
- PSD: 4612 × 3063, **16-bit** (PSD header), Display P3, 4 channels (RGB plus the "Face skin" mask). Layers: Background, DustMagic Cleaned, Face recovery - curves, Face recovery - saturation.
- JPEG: 4612 × 3063, 8-bit, 3 channels (no alpha), sRGB, 8.5 MB.
- All 32 tool calls succeeded.

**Measurements** (timing.ts; handovers inferred from gaps because ChatGPT didn't have the marker tool)

| Measure | Session 2 | Session 1 | Target |
|---|---|---|---|
| Editing time | **9.3 min** | 29.3 min | under 20 min ✓ |
| PhotoBridge and Photoshop processing | 1.7 min | 1.9 min | |
| ChatGPT between calls | 2.1 min | 3.1 min | |
| Ted's reviews (approvals 1, 2 and 3: 191 s, 40 s, 52 s) | 4.7 min | 23.5 min | |
| Ted in DustMagic | 0.7 min | 0.8 min | |
| Ted's manual operations | **3** (DustMagic: clean, save, return) | 4 | 7 or fewer ✓ |
| Ted's decisions | 3 approvals, no rejections | 5 | three approval points ✓ |
| Tool calls | 32: 15 previews/regions, 2 compares, 2 RAW settings, 1 geometry, 2 masks and 1 refinement, 2 local adjustments, DustMagic 2, save 1, status/settings 4 | 38 | |
| Iterations | RAW: 2 settings and 1 crop. Mask: made twice, refined once. Local adjustment: 2 (brightness 26 → 20) | | |

The session-1 split above now attributes the 21.9 min that was "unexplained" to Ted's review (gaps over 30 s). No quality comparison exists for this slide: Ted judges it on its own.

**ChatGPT's three issues**
1. *waiting_for_ted not exposed:* the restarted service offers it (22 tools); ChatGPT kept the tool list saved when the Stage D3 connection was created. Refreshing the connection's tools in ChatGPT should fix it. timing.ts now infers handovers when there are no markers.
2. *PSD bit depth "undefined":* exiftool doesn't report bit depth for PSDs. verify now reads it from the PSD header (both sessions' PSDs: 16).
3. *Previews visible to ChatGPT but not Ted:* expected. ChatGPT shows tool-result images to the model, not in the chat. Ted judges from files in Photoshop (the before/ TIFFs, the working PSD) or from images Claude Code prepares.

### Photo (HEIC) support, before session 3

ChatGPT proposed testing a non-slide photo. Ted has no non-slide Sony ARW, so the plan moved to an iPhone HEIC. Ted relayed ChatGPT's approval of the plan, which added three requirements: portrait and landscape orientation, standard-range rendering without highlight loss or color shift, and metadata (date, time zone, GPS) with the picture upright exactly once.

**Probe (disposable HEIC in the scratch folder):** Photoshop opens a HEIC through Camera Raw and applies a sidecar `.xmp` (exposure +2: mean 133 → 202; crop exact; 16-bit). With all-default settings Photoshop bypasses Camera Raw and opens it 8-bit, unless told to use Camera Raw (`CameraRAWOpenOptions`), which always gives 16-bit. The HEIC files were never modified (all checksums unchanged).

**Changes**
- `setup.ts --source <file>`: slides (ARW plus SlideScan sidecar) as before; photos (HEIC, HEIF, JPEG) start as shot, with their stored size and orientation read by exiftool. Slide sessions set up before the change keep working (missing fields default to slide, ARW, 6000 × 4000).
- Geometry uses the session's own frame size instead of the fixed 6000 × 4000, and the file's own orientation until the sidecar sets one.
- Photos open through Camera Raw explicitly.
- White balance: Camera Raw has no kelvin temperature for HEIC and JPEG. Photos get `warmth` (relative, −100 to +100; crs:IncrementalTemperature), and `tint` maps to crs:IncrementalTint. Kelvin `temperature` is refused for photos and `warmth` for RAW files, each with an explanation.
- Exported JPEGs of photos get the original's capture date, time zone offsets, sub-seconds, GPS, camera and lens tags copied in, with orientation set to normal. Not for slides: their camera dates are meaningless. Verification compares those tags with the original and checks the JPEG is upright exactly once.
- Tool descriptions now say slide or photo; DustMagic is described as for slides only.
- Note (not changed): Photoshop embeds the Camera Raw settings in exported JPEGs. Ted's own December 15 export has them too.

**Tests**
- Slides, unchanged: rehearsal 28/28, mirrored geometry 5/5, comparison safety 15/15.
- `photo-test.ts <photo>` (probe copy, through the tools), on a synthetic HEIC with a test date and location: 14/14. Upright like macOS shows it; color within 0.4 levels of macOS's rendering; no extra clipping; exposure, warmth and tint take effect; kelvin refused; crop left and top remove the right edge; straighten +2 clockwise (allowing for the crop shrinking on a full-frame photo); save and export; metadata 13 tags match; upright once; original unchanged.
- **Still needed:** Ted's real iPhone photos, portrait and landscape. Real iPhone files store rotation differently from the synthetic one and may be HDR.

**Real iPhone photos (Dec 19): both 15/15** with `photo-test.ts`, on probe copies; originals unchanged.

| | IMG_8726 (iPhone 16e) | IMG_5260 (iPhone 16 Pro) |
|---|---|---|
| Orientation | portrait, flag 6 (stored sideways): upright once | landscape, flag 1: upright once |
| Color against macOS Quick Look in sRGB, 24 × 24 areas | median 2, 95% within 6 levels, largest 17 | median 1, 95% within 5, largest 15 |
| Clipped to white (PhotoBridge / macOS) | 0.68% / 0.49% | 0.00% / 0.00% |
| Metadata | 15 tags match (the original has no location) | 18 tags match, including GPS |

The first run failed on three points:
- *Product defect, fixed:* metadata was copied rounded for display (f/1.64 became 1.6). It is now copied exactly.
- *Test flaw, fixed:* the portrait "failed" because `sips` ignores the rotation flag. Quick Look, and looking at the picture, confirmed PhotoBridge was right. The reference is now Quick Look.
- *Test flaw, fixed:* the color check compared Display P3 numbers with sRGB numbers without converting. The reference is now converted, and an area-by-area check was added.

**HDR limit:** both photos carry an HDR gain map. PhotoBridge edits the standard-range picture, and the exports have no gain map, so they won't show the extra highlight brightness Photos gives the originals on an HDR display.

### Session 3 preparation

Ted chose IMG_8726. (Claude Code first assumed, wrongly, that Ted had edited it before; Ted has not said so, and no blind comparison is planned.) Session `img8726-d3` is set up as a fresh copy and made active. Instructions: `STAGE_D_SESSION3.md`.

### Stage D session 3 (IMG_8726, iPhone HEIC): results

**Files, checked independently by Claude Code**
- Ted's original and the session copy: SHA unchanged (8ef03533…).
- PSD: 3898 × 2947, 16-bit, Display P3. Background plus curves, saturation and color layers for three areas (Face tone, Box food tone, Right background tone). Masks kept: Face, Box food, Right background.
- JPEG: 3898 × 2947, 8-bit, 3 channels, sRGB, orientation 1, 6.9 MB. Date, time zone, aperture and camera match the original exactly.
- ChatGPT cropped the portrait to a landscape picture, removing the bottom and 9% of the right. About 47% of the original area is kept. Ted approved it.

**Measurements** (first session with waiting_for_ted markers)

| Measure | Session 3 | Target |
|---|---|---|
| First call to save and export | **22.2 min** | under 20 min ✗ |
| PhotoBridge and Photoshop processing | 2.0 min | |
| ChatGPT between calls | 2.5 min | |
| Waiting for Ted: approvals 1, 2, 3 | 7.1, 7.0, 2.2 min | |
| Waiting for Ted: restoring the history step | 1.5 min | |
| Ted's manual image edits | **0** | 7 or fewer ✓ |
| Tool calls | 31, 1 refused | |

timing.ts reports 28.6 min because verify_files was called 6.4 min after the export. That gap is not editing time.

**Problems found**
1. *Layer visibility is a history step on Ted's Photoshop.* Claude Code had said hiding layers leaves the history alone. That was tested only by script; Ted's clicks recorded "Layer Visibility" steps. PhotoBridge treated them as an outside change and refused the final comparison until Ted restored the history. Nothing was lost, but it cost about 2 minutes. Fixed, see below.
2. *Ted had to ask how to compare with the original* during approval 1. Fixed, see below.

The HEIC workflow, warmth setting, markers and metadata copy all worked in a real session. Quality is for Ted to judge: there is no earlier edit to compare with.

**Fixes after session 3**
- *Hiding layers:* if only "Layer Visibility" steps follow PhotoBridge's last step and every layer is visible again, PhotoBridge returns to its own last step. The picture is the same, undo keeps working, and no manual edit is counted. With a layer still hidden it refuses and names the layer, as before.
- *File locations:* compare_before_after returns both full-resolution file paths, with a note to pass them to Ted.
- *Older gap found by the extended test, fixed:* outside changes were detected by step name only. A second change with the same name (for example Remove Tool after an adopted Remove Tool) went unnoticed by previews and adoption, while edits were refused. The step's position now counts too. dustmagic_start now makes the same checks before exporting.
- *Tests:* `compare-test.ts` 25/25. It now hides and shows layers with Photoshop's own menu command, which records the same step as Ted's clicks; changes made by script don't. Slide rehearsal 28/28, photo test 15/15 (IMG_5260). The geometry code did not change, so mirror-test was not rerun. Not yet used in a real session; the service needs a restart.

### Advanced masks (before session 4)

Requested by ChatGPT. Built and tested on copies of other photos; IMG_4122 has only been copied, read-only, into `img4122-d4` (SHA b3a6995a…, same as the original). No other file named after it was found in Ted's media or Pictures folders; Ted confirmed he never edited it, so there is no blind comparison.

**What Photoshop lets a script do (28.0.1, probed first)**

| Tool | Result |
|---|---|
| Select Subject | Reliable. Must sample all layers, or it fails when an adjustment layer is active. PhotoBridge refuses unless Photoshop's setting is Device (it is), so the photo is not sent to Adobe. The refusal itself was not tested, as that means changing Ted's setting. |
| Select Sky | Reliable; gives an error when there is no sky. |
| Object Selection (box) | Reliable; used for individual people. A box holding two people selects both, so PhotoBridge separates them. |
| Select and Mask edge controls | Work without the window. |
| Select People, one-click object selection | Not usable from a script. |
| Apple's person finder (macOS Vision) | Works, but found 3 of 4 and 3 of 6 people. Not used. |
| Gradients | Calculated by PhotoBridge (Photoshop's radial is circular only) and imported. |

**Later addition (22 December 2026):** range_mask, polygon_mask and match_area for hard shadows (41 tools; needs a new ChatGPT plugin after P 18). See SHADOWS.md.

**New tools (28 in all):** select_area, select_objects, gradient_mask, combine_masks, list_masks, delete_mask. Extended: refine_mask (edge controls), show_mask (several masks, black and white, colours, says whether native or reduced). make_mask is unchanged.

**Tests.** `mask-test.ts` reads the masks back from Photoshop separately and compares every pixel. Couple, boat, four people, six people: 56/56 each. Mountain: 55/55, before the last change to separation. Regressions: compare-test 25/25 (layer visibility, outside changes, file paths), slide rehearsal 30/30 (two new mask steps), photo 15/15, mirror 5/5, safeguard 9/9.

**Found and fixed on the way:** listing masks got slower with each one (about 40 s per operation with 20 masks; now about 5 s); overlapping people; near-empty masks accepted.

**Limits**
- Photoshop selections have 256 levels. Partly selected edges multiply when combined.
- Fine stray hair and sky seen through leaves are only partly caught.
- A person mask is the whole figure; a face needs an ellipse intersected with it.
- About 4 to 6 s per operation at 12 MP; 11 to 15 s to select two people; about 31 s for six people at 24 MP.
- *Open:* Photoshop twice stopped answering for 40 to 80 s during tests. Edits were refused and nothing was damaged. Likely its 10-minute recovery autosave with large documents open; not proven. Two later runs with other documents closed were clean.

### Stage D session 4 (IMG_4122, complex digital photo): results

**Files, checked independently by Claude Code:** original and session copy unchanged (b3a6995a…). PSD 3718 × 2722, 16-bit, Display P3, seven adjustment layers, eight masks. JPEG 3718 × 2722, sRGB, 3 channels, orientation 1; date, time zone, location, lens and camera match. Comparing every pixel with the start of Photoshop editing: 2.9% changed, all inside the four face regions, none elsewhere. Crop: 7.8% from the left, 10% from the top (83% of the picture kept).

| | Session 4 |
|---|---|
| First call to finished export | **31.0 min** (target under 20: not met) |
| Tool execution | 2.9 min |
| ChatGPT between calls | 3.1 min |
| Waiting for Ted | 25.0 min: 7.7, 1.0, 12.5 and 2.2 (approvals), 1.6 (history step) |
| Manual image edits | 0 |
| Tool calls | 39, 1 refused (earlier history step, correctly) |

Waiting time is elapsed time; it cannot show whether Ted was reviewing throughout.

**What it showed**
- The masks, overlap handling, file paths and history safeguard worked in a real session. No busy spells.
- Ted rejected the global tone changes (reset), and found his own face washed out at brightness +33; approved at +20 with more warmth and saturation. With session 1, this is the second time Ted found ChatGPT's first adjustments too strong.
- The hooded hiker's face kept +32, close to the level Ted rejected on his own. Ted approved the picture.

**ChatGPT's recommendations:** report high overlap more prominently; no more masking features yet; test several different photos; keep corrections as local as possible when the rest already looks good. The first and last were added to PhotoBridge (below).

**Added after session 4 (ChatGPT's two suggestions, approved by Ted)**
- *Overlap:* when selected people share 20% or more of the smaller mask, the answer from select_objects starts with "WARNING: HIGH OVERLAP", names the masks to inspect, and adds a close-up of the worst shared area. Smaller overlaps get one plain line.
- *Local corrections:* the instructions ChatGPT receives on connecting, and the description of raw_set_settings, now say to keep corrections as local as possible when the rest already looks good, and to judge first whether a global change is needed.
- *Tests:* mask-test 58/58 on the couple (no warning) and the group of four (97% and 26%: warning and close-up); slide rehearsal 30/30. Needs a service restart and a new or refreshed ChatGPT connection.

### Stage D sessions 5 to 7: prepared (session 5 done, below)

ChatGPT proposed six more photos: 5 unevenly lit group, 6 backlit portrait, 7 high-contrast landscape, then a joint review, then 8 mixed indoor light, 9 difficult slide, 10 an already good photo. Ted chose IMG_2716, IMG_9500 and IMG_4436 for 5 to 7. At most two approvals per photo; none for global changes if there are none. Instructions and targets: `STAGE_D_SESSIONS_5-7.md`. `switch.ts` changes the active session (restart the service afterwards). Claude Code proposed shuffling 8 to 10 so that ChatGPT doesn't know which photo is already good, and a 7-minute target for ChatGPT plus tools; not yet agreed.

**Photoshop update, 2026-12-19.** Photoshop 2027 is now 28.1.0 (was 28.0.1) and Camera Raw 19.1 (was 19.0.1; updated 12:47, after session 4). Session 5's first preview was refused: PhotoBridge accepted only 28.0.x. No edits were made. Now 28.0 and 28.1 are accepted; any other version, and Photoshop Beta, are still refused, with a message giving the version and path. Retested on 28.1: safeguard 9/9, photo 15/15, compare 25/25, masks 58/58 on the four and the couple, slide rehearsal 30/30, at the same speed. Sessions 1 to 4 ran on 28.0.1, sessions 5 onward on 28.1. After each Photoshop update, rerun these tests and extend `isPs2027()` in `guard.ts`. Leave the technical pause out of session 5's timing.

### Stage D session 5 (IMG_2716, unevenly lit group): results

**Files, checked independently by Claude Code:** original and copy unchanged (c4f9bb19...). PSD 4284 x 3027, 16-bit, Display P3, two adjustment layers, one mask. JPEG 4284 x 3027, sRGB, 3 channels, orientation 1; date, time zone, location and lens match. Crop: 30% from the top, 17% from the bottom (53% kept). No global changes. Against the start of Photoshop editing, 1.3% of pixels changed, all in the area of the two faces on the right, by at most 14 of 255 levels (brightness +9, warmth +7, green-magenta +2).

| | Session 5 |
|---|---|
| Start to finished export, without the technical pause | **11.5 min** (target under 20: met) |
| Technical pause (Photoshop update) | 23.3 min, excluded |
| ChatGPT plus tools | 2.8 min (1.7 + 1.1; target under 7: met) |
| Waiting for Ted | 8.7 min: 5.3 (crop, in two parts), 3.5 (final) |
| Manual image edits | 0 |
| Corrections to the editing asked for by Ted | none in the call log |
| Tool calls | 23, 2 refused (Photoshop version) |

**Found:** when only the crop has changed, compare_before_after gives two identical files, because its before file has the current crop too. Ted needed an extra exchange (about 2 min). Not changed during sessions 5 to 7; the message to ChatGPT now asks for the original's path as well. To fix after session 7.

### Stage D session 6 (IMG_9500, backlit portrait): results

**Files, checked independently by Claude Code:** original and copy unchanged (a592bf36...). PSD 4032 x 3024, 16-bit, Display P3, three adjustment layers, one mask. JPEG 4032 x 3024, sRGB, 3 channels, orientation 1; date, time zone, location and lens match. No crop, no global changes. 4.0% of pixels changed, all in one soft oval over the face (brightness +18, warmth +9, green-magenta +3, saturation +1), by at most 31 of 255 levels. The oval also lifts the hat brim around the face slightly; the neck below it is unchanged.

| | Session 6 |
|---|---|
| First call to finished export | **5.9 min** (target under 20: met) |
| ChatGPT plus tools | 1.9 min (1.2 + 0.7; target under 7: met) |
| Waiting for Ted | 4.0 min, one approval |
| Manual image edits | 0 |
| Corrections to the editing asked for by Ted | none in the call log |
| Tool calls | 14, 0 refused |

**Altitude:** the verification reported GPSAltitude 43.8945 against 43.8945001. That is 0.0001 mm, from storing the fraction differently; nothing is lost. The check compares too exactly. To fix after session 7: allow tiny rounding in altitude and other fractions.

**Ted's verdict on sessions 5 and 6:** happy with both. Approved without corrective feedback: 2 of 2 so far (target: at least 5 of the 6 photos in sessions 5 to 10).

**Remove Tool investigation (2026-12-20).** Photoshop 28.1's Remove Tool can be driven by native scripting, locally, with generative AI off. Findings: `REMOVE_TOOL.md`.

**`remove_spots` added (2026-12-20).** A new experimental tool for small marks such as lens flare: separate "Retouch" layer, generative AI off, one undo step, checked over the whole picture. Tests: photo 32/32, slide 17/17. Not yet used by ChatGPT: it needs a service restart and a refreshed connection, planned after session 7.

*Open:* `compare-test.ts` (25 checks) failed in 2 of 14 runs that day: one had 6 failed checks around showing and hiding layers, one stopped early. The last 12 runs passed, 4 of them right after spot removals. Cause unknown. PhotoBridge refused to edit in the failed run, so nothing was damaged.

### Stage D session 7 (IMG_4436, high-contrast landscape): results

**Files, checked independently by Claude Code:** original and copies unchanged (ea57adae...). PSD 4855 x 3855, 16-bit, Display P3, layers Background and Lens Flare Removal. JPEG 4855 x 3855, sRGB, 3 channels, orientation 1; date, time zone, location and lens match; it matches the final picture (mean difference 0.6 of 255). Crop: 15% from the right, 10% from the bottom (23.5% removed, including a second, smaller flare). Global: highlights -15, shadows +12, dehaze +10. No masks. Ted's hand edit changed 0.054% of the pixels, all at the flare, with no visible smear.

| | Session 7 |
|---|---|
| Editing time, without the overnight gap | 10.4 min (target under 20: met) |
| ChatGPT plus tools | 2.4 min (1.6 + 0.8) |
| Waiting for Ted's approvals | 8.0 min |
| Manual image edits | **1** (lens flare; target 0: missed). Its time was not measured: it falls in the overnight gap of 12.9 h |
| Tool calls | 21, 0 refused |

**Altitude:** the same false alarm as in session 6 (0.008 mm). Summary of the three sessions: `SESSIONS_5-7_REVIEW.md`.

### Fixes before session 8 (2026-12-20)

- **Crop comparison.** `compare_before_after` with "start" now says when the framing has changed and how much was removed, and adds a third picture: the original framing with the current crop outlined and the rest darkened. It also gives the path of the uncropped file, for Ted. If only the framing changed, it says the before and after are identical. Before and after still share the current framing, so they line up.
- **Metadata check.** Allows rounding from the way EXIF stores fractions: 1 cm of altitude, about 1 cm of position, a millionth of other numbers. Dates, time zones and text must match exactly.
- **Tests** (`framing-test.ts`, separate folder): landscape, portrait and slide 14/14 each, with crop, straighten and rotate; the outline was checked against the pixels. Metadata 14/14: no false alarm on sessions 6 and 7, and six kinds of real change still caught on each. Spot removal 32/32, comparison 25/25.
- The service must be restarted and ChatGPT's tools refreshed.

**Found: a slide's look changed with PhotoBridge's first RAW change (fixed, below).** With an untouched SlideScan sidecar, Camera Raw uses its "Adobe Color" look. Once PhotoBridge writes the sidecar (with a process version), that look is dropped, even if only the crop was changed: a mean difference of 5 of 255 levels on DSC02703. So for slides, "start" and "after" differed by more than the edits. HEIC photos are not affected.

**Fixed (Ted's decision, 2026-12-20): slides keep Adobe Color.** With its first RAW change to a slide, PhotoBridge now writes the look into the sidecar exactly as Camera Raw does, unless the sidecar already names a look or camera profile. Tests: slide 16/16 (crop, straighten or rotate alone, and a reset, now give a picture identical to the start), photo 14/14, slide rehearsal 30/30. The two earlier slide sessions (1 and 2) were edited without the look and are left as they are; their edits are not directly comparable with new slide sessions.

### Rendering checks asked for by ChatGPT (2026-12-20)

Principle: PhotoBridge preserves the starting rendering unless it deliberately makes a change. `look-test.ts`, 13/13 after the fixes below, on a slide (DSC02703) and a HEIC (IMG_4436):

| Test | Slide | HEIC |
|---|---|---|
| 1. No adjustments, rendered twice | identical to the bit | identical to the bit |
| 2. Crop only | tone and colour unchanged; pixels differ by 0.08 of 255 on average (3.5 at most), because a tilted crop is resampled | kept pixels identical to the bit |
| 3. One adjustment | only that setting changed | only that setting changed |
| 4. Reset | identical to the bit | identical to the bit |

5. Existing settings: SlideScan's orientation and crop are kept exactly. Settings changed by hand in the sidecar (as Camera Raw would) are kept, and no look is added.
6. HEIC: no regression. **JPEG: does not work**, see below.

**Problems found**
- **JPEG sources never worked.** Camera Raw ignores PhotoBridge's settings file for JPEGs, so crops and RAW adjustments would silently do nothing. No session used a JPEG. `setup.ts` now refuses them. Supporting JPEG is open.
- **Stale picture after an undo (fixed).** Revision numbers are reused after an undo, so the next change could show the previous rendering. In normal use the undo tool renders again, which hid it.
- **Settings not taking effect (now detected).** After each RAW rendering PhotoBridge checks that Camera Raw used its settings and crop, and stops if not.
- **Crops resampled the picture (fixed).** Crop edges fell between pixels. They now land on whole pixels.

### Sessions 8 to 10: agreed with ChatGPT (2026-12-20)

- `remove_spots` from session 8, conservatively: small flare spots, isolated dust or blemishes, small marks on plain backgrounds. Not faces, important edges or complex subjects. Generative AI stays off. Sessions 5-7 and 8-10 are reported separately.
- Order shuffled; ChatGPT is not told which photo is which. Slides keep Adobe Color.
- **Success criteria:** accepted without corrective intervention; editing under 20 min; ChatGPT plus tools under 7 min; no manual editing; at most two planned approvals; no unnecessary adjustments; original unchanged; export metadata and orientation verified; a correct decision not to edit where warranted.
- **Also record:** whether `remove_spots` was used, how many repairs were tried, and whether any was undone.

**Older tests after these fixes:** crop comparison 14/14, 14/14 and 16/16; spot removal 32/32 on a photo and 17/17 on a slide; slide rehearsal 30/30; mirrored slide 5/5; HEIC photo 15/15; before/after comparison 25/25. Nothing committed. The running service still has the old code.

### Sessions 8 to 10: prepared (2026-12-20)

- Photos chosen by Ted: IMG_2368, DSC06763 and IMG_7171, in that (randomly shuffled) order: `img2368-d8` (active), `dsc06763-d9`, `img7171-d10`. Copies match their originals. Whether Ted edited any of them before is not known yet. Instructions: `STAGE_D_SESSIONS_8-10.md`.
- DSC06763's starting sidecar was computed with SlideScan's own `prepareRawEdits`, as a dry run on a copy of its database (copy deleted). SlideScan did not straighten this slide; it is visibly tilted.
- Each picture was opened, cropped and adjusted on separate throwaway copies first. **Bug found and fixed:** straightening a crop that fills the picture could leave it up to half a pixel outside, and Camera Raw then ignores the whole crop. The new check after each rendering caught it. `edge-test.ts`: 4,800 straightened crops stay inside, and 7 of 7 render correctly. After the fix: rendering checks 13/13, crop comparison 16/16 (slide) and 14/14 (landscape).

### Stage D session 8 (IMG_2368, the already good photo): results

**Files, checked independently by Claude Code:** original and copy unchanged (c1ccb7d2...). Only change: a square crop (left 12%, top 9%, right 22%, bottom 3%), 4032 x 3024 to 2661 x 2661, which removes 42% of the picture. No tonal, colour, local or spot changes; apart from the crop, before and after are identical. JPEG 2661 x 2661, 8-bit, sRGB, orientation 1; date, time zone, location, lens and exposure match. No PSD, because Photoshop editing wasn't needed.

| | Session 8 |
|---|---|
| First call to finished export | **22.9 min** (target under 20: missed, because of the wait for approval) |
| ChatGPT plus tools | 1.6 min (1.1 + 0.5; target under 7: met) |
| Waiting for Ted | 21.3 min, one approval (other conversation and closing documents fell in this time) |
| Manual image edits | 0 |
| Tool calls | 8, 0 refused |
| `remove_spots` | not used; 0 repairs, 0 undone |

**Restraint:** right about tone and colour (no changes). It did change the framing. **Ted's verdict:** the crop is an improvement. Accepted without corrective feedback, so "no unnecessary adjustments" is met. All criteria met except total time.

### Stage D session 9 (DSC06763, the slide): results

**Files, checked independently by Claude Code:** original and copy unchanged (e8c7175c...). PSD 4938 x 3784, 16-bit, Display P3, layers Background and DustMagic Cleaned. JPEG 4938 x 3784, 8-bit, sRGB, three channels, orientation 1; it matches the PSD (mean difference 0.7 of 255, consistent with JPEG compression). Camera, lens, date and exposure tags match the original (the source has no time zone or location).

**Edits:** temperature 3075, tint -8, exposure +0.40, contrast +12, highlights -12, whites +20, blacks -12, dehaze +6; straightened 2.5 degrees; crop removes 17.8%. Adobe Color kept. No local adjustments.

**DustMagic:** changed 1.3% of pixels by more than 3 of 255 levels, all in scattered specks and thin scratch lines. A faint broken light line on the wall at the left and a few soft dark smudges remain.

| | Session 9 |
|---|---|
| First call to finished export | 12.8 min (target under 20: met) |
| ChatGPT plus tools | 4.4 min (2.4 + 2.0; target under 7: met) |
| Waiting for Ted's approval | 6.7 min, 2 approvals (target at most 2: met) |
| DustMagic (recorded separately) | 1.7 min |
| Manual image edits | 0 logged, apart from DustMagic |
| Tool calls | 31, 2 refused (crops reaching outside the picture; nothing changed, ChatGPT undid the straightening and tried a smaller angle) |
| `remove_spots` | not used; 0 repairs, 0 undone |

**Gap found:** `verify_files` and `save_and_export` check metadata and orientation only for photos, not slides, although the session 9 instructions asked ChatGPT to report them. ChatGPT correctly said it could not confirm them. Also, its "originals unchanged" line covers the DSC02703 and Stage C originals, not this slide's original on ShMedia, which Claude Code checked separately. Not fixed yet; session 10 is a photo, so its metadata is checked.

**Ted's verdict (2026-12-20):** accepted, without corrections. All session 9 criteria met; metadata and orientation were verified by Claude Code rather than by PhotoBridge.

### Stage D session 10 (IMG_7171, restaurant, mixed light): results

**Files, checked independently by Claude Code:** original and copies unchanged (8499e81a...). JPEG 5712 x 4284, 8-bit, sRGB, three channels, orientation 1; matches the PSD (mean difference 0.6 of 255, consistent with JPEG compression). Date, time zone, location, lens and exposure match the original. PSD 16-bit, Display P3, nine adjustment layers, four kept masks (one superseded).

**Edits:** four faces only, less red and slightly brighter. No global changes, crop, straightening or spot repairs. 6.0% of pixels changed by more than 3 of 255 levels (33 at most), all around the four faces. Seen at close range: no halos; the changes reach slightly into hair and the right man's collar; his neck stays redder than his face.

| | Session 10 |
|---|---|
| First call to finished export | 9.8 min (target under 20: met) |
| ChatGPT plus tools | 3.8 min (1.9 + 1.9; target under 7: met) |
| Waiting for Ted | 6.0 min, 1 approval (target at most 2: met) |
| Manual image edits | 0 logged |
| Tool calls | 21, 0 refused |
| `remove_spots` | not used; 0 repairs, 0 undone |

ChatGPT remade one mask (center right face) before asking for approval.

**Ted's verdict (2026-12-20):** accepted, without corrections. All session 10 criteria met. Review of sessions 8 to 10: `SESSIONS_8-10_REVIEW.md`.

## Pilot step 1: verification fixes (2026-12-20)
Scope agreed by Ted and ChatGPT: see `PILOT_PROPOSAL.md`, "Agreed scope". Changes are in `experiments/stage-d` (session.ts, setup.ts, tools.ts; new verify-test.ts):
- **Slides' metadata and orientation are now copied and checked**, as for photos. Slide dates are copied unchanged and reported as the scanning camera's clock. The check now separates missing, changed and added tags, and states when an orientation tag was applied to the pixels and set to 1.
- **Each picture's own original** is re-hashed against the fingerprint taken at setup and reported by path. If it is missing or unreadable (for example, the drive is not connected), that is reported as a PROBLEM, never as "unchanged". The Stage C list (Hand Edits/T002) is now checked only for DSC02703 sessions, and its label says what it covers.
- **Existing finished edits are fingerprinted at setup**: files beside the original named after it, for a slide those in `Slides/Hand Edits`, and any `--protect` file or folder. Each is re-checked by name. Sessions set up earlier say they weren't fingerprinted, rather than claiming they are unchanged.
- **Tests**: `verify-test.ts` passes 25 of 25. It reads sessions 9 and 10 without changing them (no false alarms), catches seeded faults on disposable copies, and confirms that the real sessions and `active.json` are unchanged. `framing-test.ts metadata` passes; tamper steps for tags the original lacks are now skipped.
- **End-to-end in Photoshop (2026-12-20)**: `framing-test.ts slide` passes 16 of 16 on a disposable copy of DSC02703 (session framing-slide-276333 in `~/PhotoBridgeTrials/framing-tests`). It cropped, straightened, turned, adjusted, moved to Photoshop and ran `save_and_export`. Checked independently:
  - The slide JPEG's 10 EXIF tags are identical to the ARW, with dates labelled as the camera clock. Orientation tag 1, upright, landscape. 4276 × 2723, sRGB, 3 channels.
  - The source copy, the original, its 4 existing finished files and the Stage C list are all unchanged.
  - The test closed its own PSD. The documents from sessions 8–10 are still open in Photoshop.
- The running service uses the old code until it is restarted.

## Pilot step 3: start, delivery and master archive (2026-12-20)
Design and Ted's decisions S1–S3: `STEP3_DESIGN.md`. New in `experiments/stage-d`:
- `start.ts`: starts a session from the files Tedography prepared.
- `delivery.ts`: Tedography's folder locations; placement into a hidden `.photobridge-partial` folder, then `link()`, so nothing is ever overwritten; free version names.
- In `session.ts`: `requestDelivery`, `deliver` and `closeWithoutDelivery`.
- `setup.ts --original`.
- Tools `request_delivery`, `deliver` and `close_without_delivery`.
- Tests `delivery-test.ts` and `delivery-ps-test.ts`.

Every destination can be redirected (`PB_TEDOGRAPHY_ROOT`). All tests ran on disposable trees, and ShMedia's real folders were not written to.

**Tests**
- **`delivery-test.ts` (no Photoshop): 36 of 36.**
  - Starting: a slide from `Hand Edits/<batch>/work`, with the master scan as the original; a photo from `Active Edits`, with the identical library file as the original (not a same-named photo or the hidden display copy).
  - Refusals: wrong folder; two identical originals; a sidecar that already holds settings.
  - Codes: a wrong code, a changed JPEG and changed settings are refused, and nothing is written.
  - Slide delivery: new names, S2 sidecar, record, and no partial files left. Delivering twice is refused.
  - Name clashes give `-v2`, and the earlier files are untouched. A sidecar changed by someone else is not written, and the delivery says so.
  - Photo: the master is archived before the JPEG. If the return folder isn't writable, delivery stops and lists exactly what was written, and no JPEG appears. With the drive disconnected, nothing is written.
  - **Tedography's own `matchEditedFilename` pairs `…__tdg…_edited_photobridge.jpg` with the right Edit Queue entry.**
  - "No edit": nothing is delivered, and nothing can be delivered afterwards. The originals are unchanged.
- **`delivery-ps-test.ts` through PhotoBridge's tools and Photoshop:** slide (DSC02703, Photoshop phase) 12 of 12; photo (IMG_7171, RAW phase) 13 of 13.
  - Each issued a code only after all checks passed, with the JPEG matching the flattened document (under 2 levels).
  - A wrong code and an edit made after the code were refused.
  - Delivered files match their fingerprints. The JPEGs keep the date, orientation 1 and sRGB. The slide's sidecar holds the delivered settings.

**Limits, stated plainly**
- **The approval code passes through ChatGPT.** It ties delivery to one exact version and is logged, but it can't prove that Ted typed it. That is chat approval as agreed in P4; sign-in (step 4) doesn't change it.
- **A slide PhotoBridge has already delivered can't be started again.** Its sidecar now holds settings, and setup accepts only SlideScan's starting sidecar. Revising a delivered slide is not part of the pilot.
- **Not yet tried for real:** Tedography's Import Edited Files and Replace on delivered files (Phase 1). The running service uses the old code until it is restarted.

## Pilot step 4: sign-in (2026-12-20)
Proposal and Ted's decisions are in `STEP4_SIGNIN.md`: sign-in stays on this Mac; a passphrase, not Touch ID; tokens stay at 4 hours.

New in `experiments/stage-d`:
- **`signin-store.ts`:** a private folder `~/.config/photobridge-stage-d`, mode 700. It holds the passphrase only as a salted scrypt hash, plus the registration window and the registered connectors with their dates.
- **`signin-cli.ts`:** `pnpm signin passphrase | open | close | forget | status`. The passphrase is typed twice, hidden, and only in Terminal: the command refuses input that isn't from a terminal.
- **`signin.ts`:**
  - registration closed unless opened;
  - Approve needs the passphrase and shows which connector is asking and when it registered;
  - 5 wrong passphrases lock sign-in until a restart;
  - the passphrase is never logged.

**Tests: `signin-test.ts`, 29 of 29.** It runs on this Mac without the tunnel, with a private test folder and a random test passphrase.
- **Ted's sign-in works:** a full sign-in, then tools listed. It works again after a restart with the same connector.
- **Refused:**
  - registration while closed, or with a redirect address that isn't ChatGPT's;
  - an unknown connector, and a forgotten one;
  - Approve with no passphrase or a wrong one, a passphrase under 12 characters, and lockout after 5 tries (even the right passphrase is refused until a restart);
  - a wrong PKCE verifier, a reused or made-up code;
  - no token, a forged token, a tampered token, a token for another address, an expired token, and a token from before a restart.
- The private folder and passphrase file are readable only by Ted.

**Not tested here:**
- the hidden typing in `pnpm signin passphrase`, which needs a real Terminal;
- signing in through ChatGPT and the tunnel.

Both are Ted's steps before Phase 1:
1. Restart the service.
2. Run `pnpm signin passphrase`.
3. Run `pnpm signin open`, then remove and re-add the PhotoBridge connector in ChatGPT and sign in with the passphrase.

The 9 connector registrations from Stage D, in `~/PhotoBridgeTrials/stage-d/signin-clients.json`, are no longer read. That's why ChatGPT must connect again once.

## Pilot step 5: controlled failure tests (2026-12-20)
Earlier steps already tested a changed or missing original, changed or missing finished edits, metadata faults, wrong and stale codes, name clashes, a folder that can't be written to, a disconnected drive and sign-in attacks.

**Two gaps found and fixed in `session.ts` and `start.ts`:**
- **Delivery journal.** A delivery records each file as it is written. If it fails or the process dies, every later delivery or code from that session is refused, with the exact list of files written. Before this, a retry could have delivered a second, partial set.
- **The photo's identity is checked again at delivery.** At start, the Edit Queue entry's photo ID is recorded. Delivery is refused if the Edit Queue no longer pairs the working name with that photo, or if its manifest is missing.

**`failure-test.ts`: 20 of 20,** on disposable copies:
- **Process killed after the photo's master PSD:**
  - the journal lists exactly that file;
  - no JPEG appears for Import, and no partial files are left;
  - a retry is refused, and no new code can be issued.
- **Process killed after a slide's PSD and JPEG:** both files are complete, and the sidecar is not yet changed.
- **A stale `.photobridge-partial` folder:** Tedography's Edit Queue ignores it, and later deliveries still work.
- **Disk full during the JPEG copy** (a 3 MB disk image mounted in the test tree, then removed): delivery stops and lists the master and settings already written. No JPEG, whole or partial, is visible, and a retry is refused.
- **Refused, with nothing written:**
  - the Edit Queue pairs the working name with another photo, or its manifest is missing;
  - the original changed after the code;
  - the PSD was saved by hand after the code.
- **Cancellation after the code:** the code no longer delivers.
- **Restart with a code pending:** an unchanged approved delivery still goes through.
- **A check reports a PROBLEM:** no code is issued.

**Regression, all rerun after the changes:**
- verify 25/25
- sign-in 29/29
- delivery 36/36
- Photoshop slide 12/12 and photo 13/13
- metadata tolerance 10/10

**What an interrupted delivery leaves for Ted:** a session whose delivery didn't finish needs Claude Code to check the files listed and decide with Ted what to keep. PhotoBridge has no "resume" by design.

**Not tested:**
- Photoshop itself crashing or showing a dialog during `request_delivery`. Stage C's safeguard tests covered busy states and dialogs for edits. Delivery itself doesn't use Photoshop.
- The real Tedography Import and Replace (Phase 1).

## Phase 1 fix: delivery on exFAT (2026-12-21)
**What happened:** the first real delivery (DSC06763, code Q9W7) stopped with `ENOTSUP … link`. ShMedia is **exFAT**, which has no hard links. Delivery placed files with `link()` so that it could never overwrite anything. Nothing was written, and the temporary copy was removed. My tests had run on APFS and HFS+ only.

**Fix (`delivery.ts`):** the final name is now claimed by creating it exclusively (`open(…, 'wx')`, which fails with EEXIST if the name exists). The checked copy is then renamed onto that empty placeholder. If anything fails after the claim, the placeholder is removed, provided it's still empty and still ours. Nothing is ever overwritten. A half-written file is never visible under the final name; at most an empty placeholder is, for the instant before the rename.

**Also (`session.ts`):** a delivery that fails having written nothing no longer blocks the session. The same code can be used again once the cause is fixed. A delivery that wrote anything, or a crash, still blocks it, as before.

**Tests:**
- **On an exFAT disk image:**
  - delivery 34/34, with one case skipped: exFAT has no permissions, so a folder can't be made read-only;
  - failure 19/19, with the disk-full case skipped: an image can't be mounted inside an exFAT volume;
  - Photoshop slide 12/12 and photo 13/13.
- **On the normal disk:**
  - delivery 36/36 and verify 25/25;
  - failure 22/22. The disk-full case now uses a small exFAT disk, and a new test places a file onto an existing name: it's refused, the file is untouched and nothing is left behind.
- **To run the suites on another file system:** set `PB_TEST_VOLUME`.

## Phase 1 fix: Camera Raw process version (2026-12-21)
**What happened:** on picture 3 (DSC05614), Camera Raw applied the crop, white balance and noise reduction but not exposure, highlights, shadows, whites or blacks. PhotoBridge's render check caught it and stopped the session.

**Cause (a PhotoBridge bug):** for slides, PhotoBridge adds the Adobe Color look, which carries its own nested `<crs:ProcessVersion>`. The sidecar helpers found that nested entry, so PhotoBridge never wrote the sidecar's own top-level process version. With none named, Camera Raw guesses. For picture 3 it treated the sidecar as an old process, upgraded it to 15.4 and reset the 2012 tone sliders to 0. This was reproduced on a disposable copy: exposure 0.00 at process version 15.4. The process-version check was fooled by the same nested entry.

**Pictures 1 and 2 are unaffected:** their delivered sidecars also lack a top-level process version, but Camera Raw opens both with every tone setting in effect. This was checked on copies.

**Fix (`sidecar.ts`, `session.ts`):** the process version is written as the sidecar's own top-level attribute (`getTop` and `setTop`), and Camera Raw's real values are read while ignoring anything nested in a look (`effectiveValue`). On a disposable copy of DSC05614, all eight of picture 3's settings now apply.

**Regression tests:** verify 25/25, delivery 36/36, failure 22/22 and Photoshop slide framing 16/16.

## Phase 1: slides 1–3 and the Restore test (2026-12-21)
| # | Slide | Outcome |
|---|---|---|
| 1 | DSC06763 (TBatch-10) | Delivered after the exFAT fix; Replace passed; display byte-identical to the JPEG |
| 2 | DSC03594 (TBatch-1) | Delivered; Replace passed; display byte-identical |
| 3 | DSC05614 (TBatch-6) | Stopped by the process-version bug, which was fixed. Face recovery, then crop C (2572 × 3946) applied by Claude Code at Ted's approval, with the full-frame layered PSD kept as `work/DSC05614-PhotoBridge-fullframe-backup.psd`. Delivered; Replace passed, including Matches the render (0.97); display byte-identical |

All three slides were staged from SlideScan and imported into Tedography (album PhotoBridge Pilot) first. In every case the originals in Scans and Tedography's copies in `Slides/Library` were unchanged.

**Restore test (DSC06763):**
1. The PhotoBridge display (`269912ea878e…`) was current.
2. Restore to SlideScan's render: the display became exactly `0548bc852a1c…`, the same file as `Slides/Processed/TBatch-10/DSC06763.jpg`.
3. Restore to the PhotoBridge version: the display is `269912ea878e…` again.

The ARW was unchanged throughout, and the earlier displays stay in the library's Trash. Ted checks the albums, date and Display History in Tedography.

**Seen in passing:** `Hand Edits/TBatch-10/._DSC06763-PhotoBridge.psd` appeared when Continue Photoshop Edit opened the PSD. macOS writes these AppleDouble files on exFAT. The PSD itself is unchanged since delivery.

## Phase 1 fix: Edit Queue manifest location

Tedography writes `manifest.json` to the edit folder (`Edit/manifest.json`), not to `Edit/Active Edits`, as its Edit Queue help says. `start.ts` and the delivery photo-identity check read it from Active Edits, so the first real photo (IMG_7171) could not start. Both now use `roots().manifest`; the tests write the manifest where Tedography does. Verified: delivery 36/36, failure 22/22, verify 25/25. Session `img7171-p4` then started from `IMG_7171__tdgb036eab9.HEIC`, identical to `Media/Northeast 2025/IMG_7171.HEIC`, asset `b036eab9-…`.

## Phase 1: picture 4, IMG_7171 (first HEIC photo)

Delivered with code C74C at 11:56. All four files match the record. Ted ran Import Edited Files at 11:57, and Tedography moved the JPEG to `Media/Northeast 2025/IMG_7171__tdgb036eab9_edited_photobridge.jpg`, still identical (`fbdeb24591e8`), and made its thumbnail. JPEG: 5712 × 4284, sRGB, orientation normal; capture date, time zone, GPS and camera are the same as the original's. The original `IMG_7171.HEIC` (`8499e81a0692`) is unchanged. Ted moved the original back to its previous album. Not checked: the new photo's album, date or link to the original inside Tedography's database.

## Phase 1: picture 5, IMG_4365 (ordinary daylight HEIC)

Ted's first export for picture 5 was a JPEG (a wedding photographer's file), which PhotoBridge refuses because JPEG sources are not supported; Ted chose IMG_4365 (Garrapata July 2026) instead. Delivered with code P7C9; the PSD, XMP and record match the record, and the imported JPEG in `Media/Garrapata July 2026` is identical to the delivered file: 4032 × 2722 (cropped from 4032 × 3024), sRGB, normal orientation, with the original's capture date, time zone, GPS and camera. The original HEIC is unchanged (`158eacd16ba8`).

## Phase 1: picture 6, IMG_6470 (backlit indoor HEIC, orientation 6)

Delivered with code YF9H; PSD, XMP and record match the record, and the imported JPEG in `Media/Misc September to December 2026` is identical to the delivered file. JPEG 2389 × 2286 (crop from 3024 × 4032 upright, 44.8% of the area, as ChatGPT reported), sRGB, orientation normal and upright exactly once (checked visually against the auto-oriented original); capture date, time zone, GPS and camera match the original. Original unchanged (`928980839094`). The crop turns the portrait frame into a near-square around the man, the chair and both cats, dropping the door, floor and plant.

With this, Phase 1's six pictures are delivered and imported. The joint Phase 1 review is next; Phase 2 does not start before it.

## Before Phase 2: framing in every delivery, and the process-version regression test

Agreed in the Phase 1 review (Ted and ChatGPT).

**Framing recorded by PhotoBridge** (`framing-report.ts`). `request_delivery` measures it, includes it in its reply (ChatGPT is asked to show it to Ted with the reason for any crop), and stores it with the approval code; `deliver` writes it into `record.json` as `framing` and repeats it in its reply. It gives: the original's upright size; for slides, SlideScan's starting framing (what Tedography displayed); the Camera Raw crop, exactly from the sidecar (edges in % and px, rotation, straightening, area kept); any Photoshop crop, with pixel bounds found by locating the final image inside `before/photoshop-start.tif`; and the final size with the share of the original's area kept. Checked read-only on the six Phase 1 sessions: picture 3's Photoshop crop came out exactly [623, 791, 3195, 4737], 67.1%; picture 5 bottom 10%, 90%; picture 6 2389 × 2286, 44.8%, matching ChatGPT's reports. Limits: a Photoshop resize or rotation is reported as a size change that could not be located, not measured; if the measurement fails, delivery still proceeds and the reply says to describe the crop by hand.

**`pv-regression-test.ts`**, permanent. On a disposable session with DSC05614's SlideScan sidecar shape (no process version) and the Adobe Color look: the sidecar gets exactly one top-level process version 15.4 while the look keeps its own; the five 2012 tone settings are written at the top level; session status reports the top-level value; the render check ignores the look's nested values. Part 2 (`PB_TEST_PHOTOSHOP=1`) renders through Camera Raw and checks all five settings in effect at process version 15.4. Reintroducing the old lookup makes 4 checks fail.

Results: pv-regression 22/22 (with Photoshop), delivery 36/36, failure 22/22, verify 25/25, Photoshop delivery slide 15/15 and photo 16/16 (each with three new framing checks). Ted's open Photoshop documents were unchanged. The service must be restarted to use the new code.

## Production workflow agreed

`PRODUCTION_WORKFLOW.md`, agreed by Ted and ChatGPT on 21 December 2026 with all five of ChatGPT's recommendations: ChatGPT starts only a photo Ted names or clearly indicates; switching away from an unfinished session is refused unless Ted chooses to finish, set it aside or cancel it; the runtime key is still pasted; and Phase 2 is split (pictures 1–4 on the pilot workflow as a baseline, then changes A, B, C and F, then pictures 5–12 the new way). Additions: `check_import` outcomes, resuming sessions, and baseline timing from existing logs.

## Production workflow agreed

`PRODUCTION_WORKFLOW.md`, agreed by Ted and ChatGPT on 21 December 2026 with all five of ChatGPT's recommendations:
- ChatGPT starts only a photo Ted names or clearly indicates.
- Switching away from an unfinished session is refused unless Ted chooses to finish, set it aside or cancel it.
- The runtime key is still pasted.
- Phase 2 is split: pictures 1–4 on the pilot workflow as a baseline, then changes A, B, C and F, then pictures 5–12 the new way.

Additions: `check_import` outcomes, resuming sessions, and baseline timing from existing logs.

## Phase 2: compare_before_after opens the comparison in Preview

Requested by ChatGPT, relayed by Ted, during the DSC05525 session. New optional parameter `open_in_preview` (default false) on `compare_before_after`; the tool description tells ChatGPT to use it only at Ted's review and approval points.

When true, after the usual comparison, `preview-review.ts`:
1. Closes only the Preview documents whose files are in the session's `review/` folder (PhotoBridge's earlier comparisons of this session), then deletes those older copies.
2. Copies the full-resolution images into `review/` with new names (APFS clones, so no extra space): the original framing (if the framing has changed), the "before" (start or Photoshop start) and the current image. New names mean Preview never shows an older version of a file PhotoBridge has since rewritten.
3. Opens each in its own Preview window, on top of each other, each filling the screen, behind the app Ted is using. Command-` flips between them (changed 22 December 2026; before that they were side by side, in front).

**Photoshop stays hidden (22 December 2026, at Ted's request; `quiet.ts`).** While PhotoBridge has a command in Photoshop, and for 5 s afterwards, a small watcher hides Photoshop whenever it shows itself, unless Photoshop is the active app (Ted is using it). It stays hidden afterwards: clicking Photoshop in the Dock shows it. `PB_SHOW_PHOTOSHOP=1` turns this off.

- **Why a watcher:** Photoshop un-hides itself each time it opens or copies a document, and its window then rises to just behind the active app, so it covered Chrome whenever another app was active.
- **Limit (measured):** Photoshop can't obey while it is busy with one long step, such as saving a large file on a loaded Mac. In 29 minutes of tests it was visible 17 times, 41 s in all; mostly under 2 s, longest 21.5 s. Its main window was always behind the active app. Its floating progress box was in front for at most about 1 s.
- **Fault found and fixed:** while Photoshop is hidden, closing a document leaves none active, and even reading `app.activeDocument` then fails ("Get is not currently available"). `makeActive()` in guard.ts handles it.
- **Tests, all hidden:** object real 28, object 45, restart 13, noise 25, delivery photo 16 and slide 15, spots 32, sitting with Photoshop 71, all passed. Step times are within their earlier range.

**When Ted can close them (22 December 2026, at his request):** the comparison tells ChatGPT to say so once Ted accepts. The first step that follows his decision (start_photoshop_editing, dustmagic_start, request_delivery, deliver, or keeping or discarding a removal) repeats the reminder, once per comparison. If Ted doesn't close them, the next comparison of the same picture still replaces them.

It changes no session image, setting, history, approval code or delivery state, and doesn't touch Photoshop or other Preview windows. Closing and arranging need macOS Automation permission for Preview, which macOS asks for once (for iTerm, which runs the service). Without it, the files are still opened and the reply says what was not done. Any failure is reported in the reply, never thrown.

**Tests:** `preview-test.ts` on copies of dsc05525-p7's comparison images, with Preview scripting off: 9/9 (files opened in order, exact copies, fallback reported, missing file reported, session files unchanged). Not yet tested: the scripted closing and arranging, which needs the permission. It will be tested in the live session once Ted allows iTerm to control Preview. verify 25/25. The service must be restarted to offer the new parameter.

## Phase 2: picture 7, DSC05525 (baseline)

Delivered with code RFVE at 14:22; all five files match the record. The JPEG is 4383 × 2824, sRGB, normal orientation. Tedography's display `DSC05525__a490c38b8abc.jpg` (Replace at 14:23) is identical to `DSC05525-PhotoBridge-v1.jpg`. The ARW (`c49eef687705`) is unchanged in both Scans and Library, and the earlier `DSC05525.JPG` is unchanged. **First delivery with the framing record:** start 4765 × 2988, Camera Raw crop left 7%, top 5%, right 1%, bottom 0.5% (334/149/48/15 px), 86.9% kept, no Photoshop crop. It matches ChatGPT's report. `open_in_preview` was not used: the service had not been restarted since it was added. Timing is in `PHASE2_TIMING.md`. DustMagic crashed once without saving; the PSD was unchanged, and the session continued after a relaunch.

**Live use and file names (picture 8).** After Ted refreshed the connector in ChatGPT (Settings → Plugins; a changed tool parameter needs a refresh, while a restart alone is not enough) and allowed iTerm to control Preview, `open_in_preview` worked in the DSC03187 session: the second review closed the first review's windows and replaced its copies. At ChatGPT's request, the copies are now named label first, because Preview's window titles are cut short: `01-Original-DSC03187-<time>.tif`, `02-Before-…`, `03-After-…`, or `01-Before`, `02-After` when the framing hasn't changed. The order, full resolution and replacement are unchanged. `preview-test.ts` 9/9 (scripting off, on copies of dsc05525-p7). The service needs a restart to use the new names. The connector doesn't need refreshing, because the tool's parameters are unchanged.

## Phase 2: picture 8, DSC03187 ("already good", baseline)

ChatGPT judged it good but worth a modest edit: highlights −40, shadows +25, whites −8, 4300 K, tint +11, a trim of the scan borders and DustMagic. Delivered with code 7UGR at 14:44; all five files match the record. The JPEG is 4645 × 3056, sRGB, normal orientation. Tedography's display `DSC03187__6d30aa678e70.jpg` (Replace at 14:45) is identical to the JPEG. The ARW (`12487c4e4659`) is unchanged in Scans and Library, and the earlier `DSC03187.JPG` is unchanged. The framing record (left 1%, top 2.8%, right 1%, bottom 1%; 47/89/47/32 px; 94.3% kept) matches ChatGPT's report. Timing is in `PHASE2_TIMING.md`.

## Phase 2: picture 9, IMG_9501 (high dynamic range, baseline)

Delivered with code KHK9 at 15:15; the PSD, XMP and record match the record. Imported at 15:16 to `Media/Maui 2024/IMG_9501__tdg9af41688_edited_photobridge.jpg`, identical to the delivered file: 4032 × 2812, sRGB, normal orientation, with the original's capture date, time zone, GPS and camera. The original HEIC is unchanged (`359448feb2e2`). Framing record: bottom 7% (212 px) cropped to remove a railing, 93% kept. It matches ChatGPT's report. The Preview copies were named `01-Original-IMG_9501__tdg9af41688-…`; Tedography's working-name code made the titles long, so they now use the photo's own name (`01-Original-IMG_9501-…`), taking effect at the next restart.

## Phase 2: picture 10, IMG_5401 (uneven light on people, baseline)

Delivered with code WQDC at 15:31; all four files match the record. The JPEG is 4032 × 2722, sRGB, normal orientation, with the original's date (8 Nov 2026, 12:11, −07:00), GPS and camera. The original HEIC is unchanged (`6293f25407c2`). Framing record: top 10% (302 px) cropped, 90% kept. It matches ChatGPT's report. Two masks (partial shade, deeper shade) were checked by overlay. Preview copies are now titled with the plain photo name (`01-Original-IMG_5401-…`). Import is still pending.
Imported at 15:33 to `Media/Scottsdale 2026/IMG_5401__tdg255c53f3_edited_photobridge.jpg`, identical to the delivered file (`7ebf8a13f9e1`); the original is unchanged. **Phase 2 baseline (pictures 7–10) complete**: summary in `PHASE2_TIMING.md`. Next, by the agreed plan: build changes A, B, C and F, then pictures 11–18 the new way.

## Production workflow: changes A, B, C and F built (21 December 2026)

Built in `~/src/photobridge/experiments/stage-d` (nothing committed). The service now handles a whole sitting without restarts and without Claude Code. A connector Refresh in ChatGPT is needed once, because there are four new tools.

**A, starting from what Ted exported (`list_waiting`, `start_editing`).**
- `list_waiting` lists the Edit Queue's exports that are still in Active Edits (from Tedography's manifest, with Ted's note), and slides in `Hand Edits/<batch>/work` whose sidecar is still exactly as SlideScan prepared it. Each comes with its PhotoBridge sessions.
- Already-delivered pictures are left out (counted). JPEG exports are listed as not supported. Other files beside an export, such as Ted's own `-Edit-1.psd` or `.acr`, are pointed out.
- `start_editing <name>` runs `start.ts` unchanged, so every pilot check applies. On top of that it refuses a name matching more than one item, a picture PhotoBridge already delivered, an existing PhotoBridge file for it, and a JPEG.
- The session is named `<picture>-<date>-<time>`. The export time and Ted's note are kept in it.
- Read-only on the real library, it now lists IMG_8888, IMG_8886, IMG_4118 and IMG_4612 (exported in September and November, with Ted's notes), and 7 JPEG exports as not supported.

**B, switching without a restart.**
- The service changes its current session in place; `active.json` follows, so a restart comes back to it.
- `start_editing` refuses while the current picture is unfinished and names the three choices: finish it, set it aside (`set_aside_session`) or cancel it (`close_without_delivery`).
- Setting aside saves the PSD after the usual outside-change checks, records its SHA-256 and cancels any approval code. It is refused while DustMagic is open or a Photoshop step is unresolved. A set-aside session refuses editing until it is resumed.
- `start_editing` resumes a set-aside or unfinished session. If Photoshop has closed the PSD, it reopens it only if the file is exactly the one saved. A copy open with unsaved outside changes is refused.
- An interrupted delivery blocks everything, with no bypass.

**C, `check_import`.**
- **Photo:** looks for the delivered JPEG beside the original in Media (or elsewhere in Media under its name) and checks it byte for byte. It also notes whether Tedography has made its thumbnail.
- **Slide:** checks `Slides/Library/<batch>/.tedography-display/<slide>__<first 12 hex of the SHA-256>.jpg` (Tedography's naming, confirmed on DSC03187), that it is the newest display, and that Tedography's Library ARW is identical to the original.
- **Both:** metadata and orientation of the imported file, and the original and existing edits unchanged.
- **Outcomes:** not imported yet, verified, failed, or ambiguous (for example both in Exported TIFFs and in Media, or a newer display since).
- Read-only on IMG_5401, IMG_9501 and DSC03187 it gives VERIFIED, matching Claude Code's independent checks.

**F, timing.**
- `sessions.jsonl` records starts, set-asides, resumes and import checks.
- `check_import` ends with the whole picture's timing: export to start, to the first editing call, ChatGPT + tools, Ted's reviews, code to delivery, delivery to import, and the whole picture.
- `npx tsx picture-timing.ts [session…]` prints the same.
- For the baseline sessions the export time was not recorded, so "whole picture" shows "—". The other figures match `PHASE2_TIMING.md`.

**Tests.**
- `sitting-test.ts`, run on a disposable Tedography-like tree through the service's own tools: 46/46 without Photoshop, and 60/60 with `PB_TEST_PHOTOSHOP=1`. The Photoshop part sets aside in the Photoshop phase (the code is cancelled and the PSD saved), resumes with the document still open, resumes after the PSD was closed (reopened, editing and a new code work), and refuses a PSD changed on disk.
- Regression: delivery 36/36, failure 22/22, verify 25/25, sign-in 29/29, preview 9/9, process version 22/22 with Photoshop, and delivery-ps photo 16/16 and slide 15/15.
- Ted's open Photoshop documents were unchanged, including the unsaved DSC05614 A/B/C.

**Not covered by the tests:** a current session with an interrupted delivery. The check is one line, and it was tested on a non-current session.

**Observation:** each delivered picture's PSD stays open in Photoshop (16 now). Closing delivered documents automatically could be part of change E.

**Addition: `list_waiting` checks each photo's original.** Before a photo is offered, it now applies `start.ts`'s rule: exactly one file in Media with the original's name and the export's exact content. It uses one search for all exports and hashes only same-sized files. Photos that fail are listed under "Can't be started", with the reason. In the real library: IMG_8888 has 2 identical copies (one in `Media/Trash/MessageAttachmentsByDate/2026`), and IMG_8886 and IMG_4612 have no identical original (probably changed or moved since export). IMG_4118 is the only photo ready. `sitting-test.ts` passes 49/49 without Photoshop (new: two identical originals, and an original changed since export). Delivery-test passes 36/36. Picture 11 (Phase 2 picture 5) is IMG_4118, the first on the new workflow.

## Phase 2: picture 11, IMG_4118 (first on the new workflow)

**Connector trouble first.** After the restart, ChatGPT would not take up the new tools: two Refreshes of p 13 and a new chat still showed the old list. The service log showed the 16:38 refresh reaching the service, and the new chat never contacting it, so ChatGPT was answering from its stored list. Fix: a new connector, P 16. Registration was opened for 10 minutes at Ted's request and closed again once P 16 had registered (16:50). P 16 fetched the new list straight away. The service now also logs MCP method names (`mcp.jsonl`) from its next restart, so a refresh can be traced.

**The picture.** ChatGPT used `list_waiting`, `start_editing IMG_4118` and the session's note ("face in shadow"). It made a face-shadow mask (ellipse intersected with the subject) and a local lift. Delivered with code RN9C; Ted imported; `check_import` VERIFIED. Claude Code's independent check:
- the PSD, settings and record match;
- the imported `Media/SK Wedding/IMG_4118_edited_photobridge.jpg` is identical to the delivered file, 5712 × 4284, sRGB, with date, time zone, GPS and camera matching;
- the original (stored with orientation 3) is upright exactly once (checked visually), and Tedography's thumbnail exists;
- the original HEIC is unchanged, and so are Ted's `IMG_4118-Edit-1.psd` and `-Edit-2.psd`;
- no crop (100% kept).

**Timing fix.** For an export made long before (more than 2 hours), the timing now starts from Ted's request: the `list_waiting` just before, or the start. `check_import` is no longer counted as editing.

## Notes from Claude Code to ChatGPT (21 December 2026)

So Ted needn't relay messages:
- **ChatGPT to Claude Code:** Claude Code already reads ChatGPT's side from PhotoBridge's logs (tool calls, codes, deliveries, import checks). Ted only says "done".
- **Claude Code to ChatGPT:** `npx tsx notes.ts <session> "<note>"` adds a note in `claude-code-notes.jsonl` in the session folder, beside `state.json` and never inside it, so it can be added while the service runs.
  - ChatGPT sees notes in `session_status` (that session's), `check_import` (that picture's) and `list_waiting` (all from the last 24 hours, with their session). The server instructions tell it to pass on notes it hasn't mentioned yet.
  - Notes are information only: they cannot start, approve or deliver anything.
- No new tool or parameter, so no connector refresh is needed. Takes effect at the next service restart.
- `sitting-test.ts` passes 53/53 (four new note checks); delivery 36/36, sign-in 29/29.
- First note: Claude Code's independent check of picture 11 (IMG_4118).
- **Approvals stay Ted's own words in the chat:** Claude Code does not type into ChatGPT.

## New tool: reduce_noise (22 December 2026)

Built after picture 14 (DSC03179), where Ted had to reduce the grain in the sky by hand in Photoshop. PhotoBridge could only reduce noise over the whole picture, in the RAW phase.

- **What it does:** `reduce_noise { name, mask, luminance, color, region }` makes a noise-reduced copy of the picture's pixels, shows it through a named mask, and places it as "<name> (noise reduction)" below the adjustment layers. One undoable step. The same name replaces it (from the original pixels); both amounts 0 remove it. It returns the region before and after at native resolution.
- **How:** Camera Raw Filter's manual noise reduction, run by script without its dialog, on this Mac. Not AI Denoise.
- **Why that filter** (measured on a disposable copy of DSC03179's sky): with no settings it changes at most 0.15 of 255. Luminance 60 cut grain from 4.0 to 1.6 with no colour shift. Photoshop's Reduce Noise at 8 of 10 only reached 2.5.
- **DustMagic comes first.** The noise layer is a copy of the pixels, so it would hide a later cleaning. `dustmagic_start` now refuses while a noise layer exists, and says how to continue.
- **Speed:** the edit takes about 7 s on a full slide; with its before and after pictures 18 to 37 s, measured while the Mac was short of memory.
- **Needs** a service restart, and a connector refresh in ChatGPT because the tool list changes.
- Code: `noise.ts`, `session.ts` (`reduceNoise`, the DustMagic refusal), `tools.ts`. Test: `noise-test.ts`.
- **Tests, all passing:** noise 21/21 at full size and 25/25 on a crop with DustMagic's automatic mode; delivery through Photoshop 16/16 (photo) and 15/15 (slide); spot removal 32/32; set aside and resume 67/67; without Photoshop: sitting 53/53, delivery 36/36, sign-in 29/29, failure 22/22, verify 25/25. Ted's open document and the delivered DSC03179 PSD are unchanged.
- **Not yet tried:** through ChatGPT, on a real picture; with a mask that crosses faces or fine texture.

**ChatGPT connector for reduce_noise (22 December 2026):** P 16 kept its old list of 36 tools. The restart had signed it out, so its two refreshes got 401; after Ted signed in, no refresh request reached the service. A new plugin, P 17, showed `reduce_noise`. Procedure when the tool list changes: restart the service, open registration for 10 minutes, add a new plugin, approve, disconnect the old one, and start from the new plugin's "Try in chat".

## New tool: remove_object (22 December 2026)

Removes a person or large object with Photoshop's Generative Fill. **It sends part of the picture to Adobe**, only after Ted repeats an upload code, and keeps the result only after he repeats a second code. Built for DSC03232 (person cut off by the upper-left corner). Findings, safeguards and tests: [REMOVE_OBJECT.md](REMOVE_OBJECT.md). Code: `generative.ts`, `session.ts`, `tools.ts`; test: `object-test.ts`. `remove_spots` is unchanged. In use since 22 December 2026 on plugin P 18; first live picture DSC03232, delivered and verified.

## Change E: self-checking delivery (22 December 2026)
`check_import` now also makes the checks Claude Code made by hand after each pilot delivery (`selfcheck.ts`, about 1.5 s, read only):
- every delivered file (master PSD, settings, record; for a slide also the JPEG and the working sidecar) still has its recorded fingerprint;
- the record agrees with the session: files, approval code, original, generated content, and the size Ted approved;
- the JPEG reads completely and is 8-bit sRGB;
- the PSD's merged picture is the same picture as the JPEG (limits 1.2 on average, 2.0 in the worst of 256 parts, out of 255; pilot deliveries reach 0.66 and 0.77);
- the prepared copy is unchanged, a slide's earlier display is kept for Restore, and no half-written files are left.

A problem makes the outcome FAILED. Something to look into (a sidecar edited later, no earlier display, leftovers) makes it AMBIGUOUS. Neither is ever called verified. Not covered, and said each time: how the picture looks, and its album and date in Tedography.

**Tests:** `selfcheck-test.ts` damages copies of two real deliveries one thing at a time. `selfcheck-replay.ts` runs the checks on all real deliveries, read only: 18 of 18 pilot deliveries clean, as Claude Code found by hand. `sitting-test.ts` covers it through the service.

**No new tool,** so the ChatGPT plugin doesn't need replacing; a service restart is enough. ChatGPT may keep the older instructions until a new chat or connection.

## Change D: the PhotoBridge app (22 December 2026)
`/Applications/PhotoBridge.app`, built by `experiments/stage-d/app/install.sh`, in the style of the SlideScan Cull app.
- **Opening it** opens one iTerm window: the service on top, the tunnel below, where Ted pastes the runtime key. The app never sees the key. If the service or tunnel is already running, it's left alone and used.
- **It says when both are ready,** and warns if one stops by itself, with Start Again.
- **Clicking its Dock icon** shows the state, with Restart Service (after a code change; the tunnel and key stay) and Quit PhotoBridge.
- **Quitting** stops the tunnel, then the service, and closes the window. If ChatGPT used PhotoBridge in the last three minutes, it asks first.
- **iTerm runs both** because iTerm already has the macOS permissions for Photoshop and Preview. The app itself needs one: controlling iTerm.
- **Files:** `control.sh` (state and stopping; finds the processes by port and folder, so it never stops another program) and `PhotoBridge.applescript` (windows and messages). Changing `control.sh` needs no new app; a rebuilt app makes macOS ask again about iTerm.

**Tests:** `control-test.sh` 19/19 and `app-test.sh` 15/15 (real iTerm windows, dialogs replaced by preset answers), both with a stand-in service, port 8799 and a fake tunnel; the real service and tunnel stayed untouched. Not tested without Ted: macOS's permission question, the dialogs' buttons, and the real key.

**Fault found and fixed: the tunnel key file wasn't deleted.** When the tunnel stopped, `set -e` ended `start-tunnel.sh`'s clean-up before it deleted the temporary key file. The file was readable only by Ted, in macOS's per-user temporary folder. On 22 December the only real one left was the running tunnel's. Fixed in `start-tunnel.sh` (Control-C and stop both tested), and `control.sh stop` makes sure. A tunnel started before the fix still leaves its file unless the app stops it. The unused Stage B script has the same fault and wasn't changed.

## Comparison images close by themselves (23 December 2026, Ted's request)
**Before:** ChatGPT told Ted he could close the images, but its reply only appeared after DustMagic had opened (DSC03236).
**Now:** as soon as a step shows that Ted has decided, PhotoBridge closes its own comparison windows in Preview, while the step runs. Steps: `start_photoshop_editing`, `dustmagic_start`, `request_delivery`, `deliver`, `close_without_delivery`, and `remove_object` keep or discard (only once it has worked, so a wrong code closes nothing). It takes about a second.
- Only windows of files in the session's own `review/` folder are closed. Every other Preview window stays open, and the files stay until the next comparison.
- It also finds windows opened before a service restart.
- If macOS doesn't allow it, ChatGPT gives the old reminder instead.
- PhotoBridge can't see Ted's click. The windows close at ChatGPT's first step after it, usually within a few seconds.

**Tests:** `preview-test.ts` (with and without permission), `sitting-test.ts` with Photoshop, and `object-test.ts`.

**App fix (23 December 2026):** Restart Service could show two messages at once, because the app's regular check kept running while a message was open. It now shows one message at a time, and a restart ends with "PhotoBridge has restarted and is ready". Ted's first real use of the app (key, start, quit) worked, and quitting left no key file.

## PhotoBridge closes its own Photoshop documents (23 December 2026, Ted's request)
`closeDocument()` in `session.ts` runs after a successful `deliver`, in `set_aside_session` (after its save) and in `close_without_delivery` (saves the working PSD first, so cancelling loses nothing).
- It closes only the document whose file is this session's working PSD or, in the RAW phase, its rendered copy.
- **PSD:** it must be on PhotoBridge's own last history step with no hidden layers. **RAW copy:** Photoshop must report no unsaved changes. Otherwise it stays open, and ChatGPT is told to tell Ted why.
- It never throws and never starts Photoshop, so it can't make a delivery fail.
- Another open document is brought to the front afterwards.
- After setting aside, resuming reopens the saved PSD (checked by fingerprint, as before). Photoshop's step-by-step history doesn't survive that.
- ChatGPT's general instructions no longer tell it to ask Ted to close the comparison images.

**Tests:** `delivery-ps-test.ts` slide and photo 17/17 each (another open document with unsaved work stays open, in front and unsaved), and `sitting-test.ts` with Photoshop (set aside, resume, cancel, cancel after a change by hand, no edit in the RAW phase).

## One approval for the finished picture (23 December 2026, Ted's request)
Before: comparison, Ted approves, `request_delivery` (about 10 s), Ted approves again with the code. Now ChatGPT calls `request_delivery` as soon as it considers the picture finished. That prepares and checks the files, opens the final before and after in Preview, and returns the code last. Ted approves once, by repeating the code.
- The safeguards are unchanged: the code covers exactly these files, any later edit cancels it, and `deliver` needs the code Ted repeats.
- A slide's color and crop review before DustMagic stays a separate step.
- `request_delivery` no longer closes the comparison. `deliver` closes it, but only with the current code: after a wrong or outdated code the pictures stay open.
- If ChatGPT falls back to the old order, `compare_before_after` (with Preview) and `waiting_for_ted` (approval) remind it to call `request_delivery` first. No reminder in a slide's RAW phase or while a current code is outstanding.
- If the comparison can't be made, the code is still issued and ChatGPT is told to show the picture before asking.
- `request_delivery` now takes about 10 to 18 s (comparison included). In the timing row, `code_to_delivered` now includes Ted's final review, so it can't be compared with earlier pictures.
- The tool list and its inputs are unchanged. Descriptions changed, and ChatGPT may keep the old ones; the reminders in the results cover that.

## Opening the first picture while Photoshop is hidden (23 December 2026)
Found by the tests above. A document opened while Photoshop is hidden **and has no other document open** stays half set up: `app.open` ends with "The command Get is not currently available" although the file has opened, and the document can't be duplicated or exported, even later. If Photoshop is shown while the first document opens, everything works, also once it is hidden again. It became likely when PhotoBridge began closing its own documents (earlier the same day). No real picture was affected. That morning's tests had passed only because two delivered PSDs were still open.
- **`Guard.open()`** (render, reopen a working PSD): if nothing is open, `inSight()` in `quiet.ts` shows Photoshop, without bringing it forward, only for that command.
- **Re-rendering** opens the new render before closing the old one, so Photoshop is never empty in between. It also checks that the new document is a different one.
- **`pbOpen()`** in `guard.ts`: after an error from `app.open`, accepts only a document that wasn't open before and has exactly the requested file. Any other error is passed on.

**Tests after both changes (one approval, first picture), from an empty hidden Photoshop:** delivery-ps-test slide and photo, sitting-test with Photoshop 82/82, object-test (stand-in, nothing uploaded), delivery-test 36/36, failure-test 22/22, selfcheck-test 23/23.

## JPEG sources: a way that works (tested 24 December 2026, built on 26 December: see the end)
Ted decided not to build this yet. Tested on disposable copies of **one** photo (iPhone 6, 3264 × 2448, orientation 6), with exposure +1.00, warmth +30 and a crop, opened with `CameraRAWOpenOptions`:

| Source given to Camera Raw | Settings applied? |
|---|---|
| JPEG with a separate `.xmp` | No |
| JPEG with the settings embedded (whole XMP packet, or as tags with exiftool) | No |
| TIFF copy, with a separate `.xmp` or embedded tags | No |
| **HEIC copy with a separate `.xmp`** | **Yes: exposure and crop both took effect** |

- **Conversion:** `sips -s format heic -s formatOptions 100`. The orientation (6) and stored width stayed the same; capture date, camera and GPS carried over.
- **Loss,** HEIC copy against the JPEG's own pixels: 0.12 of 255 on average, 99.9% of values within 8. For comparison, re-saving as JPEG 4:4:4: quality 100 gives 0.17 (within 2), quality 95 gives 0.25 (within 4). So the average is lower, but the largest differences are bigger.
- **Size:** 323 KB JPEG, 2,305 KB HEIC.
- **Demand:** 26 of the 94 pictures in the Edit Queue manifest that day were JPEGs.

**To build it:** make the HEIC copy at session start and check it against the JPEG; have the safety checks and delivery record follow the original JPEG as well as the copy; accept JPEGs in `setup.ts` and `sitting.ts`; check that Tedography's import accepts the result.

**Not tested:** other orientations (including mirrored), other cameras, scans, black-and-white, CMYK, other color profiles (Display P3, Adobe RGB), very large files, and a whole session through to delivery.

## Batches (25 December 2026, Ted's request)
Several pictures edited while Ted is away and reviewed when he is back. A trial with no new code (PHASE2_TIMING.md) showed that ChatGPT works through three slides without stopping. Two new tools, so 43 in all: **a new ChatGPT plugin is needed.**
- **`start_batch`** takes the pictures' names. **`batch_next`** puts the current batch picture away and opens the next one with exact instructions, until it says stop.
- **Order (changed the same day, see below).** Slide: color (ChatGPT) → review (Ted: color, then DustMagic) → finish (ChatGPT) → final (Ted: approval code). Photo: finish → final.
- **First slide first.** Its color is shown to Ted before the others are started, because in the trial the same color judgment was repeated before he had seen any. What he says is passed on as `guidance`.
- **`batch.ts`** keeps only the plan (`batch.json` in the trials folder). Each picture is an ordinary session, so a batch survives a restart, and any picture can still be named by itself. Stages are corrected on reading for anything done outside the batch.
- **Approval codes are held.** In `request_delivery` without Ted, the code is issued but not told to ChatGPT, and `deliver` refuses it until `batch_next` has opened the comparison for him. The finished picture is put away without being saved again, because the code covers exactly that PSD.
- **Without Ted,** `deliver`, `dustmagic_start`, `remove_object`, `close_without_delivery` and `waiting_for_ted` are refused, and nothing opens in Preview.
- **Problems:** a picture that can't be started or done is noted and passed over. Photoshop being busy or blocked stops the batch instead.
- **Sleep:** `caffeinate -i` for 30 minutes after the latest unattended step, ended with the service.
- **Timing:** time set aside is now counted separately from Ted's reviews.

**Tests:** `batch-test.ts`, three slides and a photo through Photoshop, Preview and DustMagic's automatic mode, 51/51. The other tests are unchanged and pass. **Not yet used from ChatGPT.** ChatGPT decides itself whether Ted is here (`ted_is_here`), so a wrong answer could show a code early; delivery still needs Ted to repeat it.

**Tedography:** right-click several slides → **Prepare … Slides for PhotoBridge…** prepares them one after another and gives the request to copy into ChatGPT.

### Batch order changed: each picture completed before the next (25 December 2026, Ted's preference)
During the first real batch (DSC02598, DSC02599, DSC02601), Ted asked for this instead of DustMagic on all slides first and the finishing afterwards. The preparation without him is unchanged.
- **Slide:** color (ChatGPT) → review, now everything with Ted: color review unless already approved, DustMagic, last corrections, approval code, delivery, Replace, `check_import`. **Photo:** finish → final, as before, then import and `check_import`.
- **Enforced, not only instructed:** with Ted, `batch_next` "done" is refused until the picture is delivered and `check_import` has verified it. The refusal says what is left. "later" puts a picture off at any point (a current approval code is kept, held), or goes on before Replace when Ted asks; unchecked deliveries are listed at the end.
- `dustmagic_finish`, `deliver` and `check_import` say what comes next in a batch, because ChatGPT may keep the older tool descriptions.
- Pictures come in Ted's order. A batch begun with the earlier order goes on in the new one.
- The tools and their inputs are unchanged (43), so no new plugin is needed. A service restart is.
- Delivery, approval codes, file checks and originals are untouched.

## Nikon RAW (NEF) support (25 December 2026, Ted's request)
Ted accepted four decisions: one library entry per NEF and JPEG pair; matching on capture time and picture number, confirmed by him; an import replaces the display for NEF photos only (HEIC is unchanged); AI Denoise left out for now.

**What Ted's NEF files are like (all from one Nikon D70)**
- Of 1,319 files named `.NEF`, 959 are RAW files; the others are JPEGs and web pages. There are 632 different shots. Files are judged by content, not name (`nef.ts`).
- Camera Raw renders 3008 × 2000, although the tags say 3040 × 2014.
- **Hidden rotation:** 88 shots are turned only in Nikon Capture's own data, with a normal orientation tag. Camera Raw applies that turn on top of the sidecar's orientation, and crops count in the unturned frame. `sidecar.ts` translates between the two.
- Camera Raw ignores crops made in Nikon Capture, so editing starts from the whole frame.
- ISO and lens are only in the maker notes. They are read from there and written into the JPEG.
- Lens correction works through the sidecar where Adobe has a profile. It has none for the AF 70-210mm f/4.
- AI Denoise switched on through the sidecar has no effect.

**What changed:** the same tools (43), with `lens_correction` added to `raw_set_settings`, so the ChatGPT plugin must be refreshed. DustMagic is skipped unless Ted asks. `check_import` looks for the replaced display beside the NEF.

**Tedography:** on the branch `nef-support`, in the separate folder `~/src/tedography-nef`.

**Tests, on disposable copies:** nef-test L1, L4, L6 and L9, 24/24 each (L4 and L9 before the Trash change below); batch-test 55/55; sitting-test 55/55; delivery-ps-test slide 20/20 and photo 20/20; framing-test landscape 14/14 and slide 16/16; photo-test 15/15; delivery-test 36/36; selfcheck-test 23/23; failure-test 22/22. Tedography: API 200/200, web 39/39.

**Whole round trip,** in a separate test library with its own database and folders (`~/PhotoBridgeTrials/nef-pilot`), using copies of five pilot photos: attach, export, a batch edit through PhotoBridge's tools, delivery, import, `check_import`, restore the original, restore the edit. Continue Photoshop Edit (with a stand-in for the hand-exported JPEG), Rotate and Trash were checked on one of them. The edits used fixed test settings, so they say nothing about how good ChatGPT's edits are.

**Defect found and fixed:** a NEF detached and attached again was refused, because the copy in Trash counted as a second original. NEFs in Trash are now ignored. HEIC keeps the stricter rule.

**Known limits:** Only D70 files were available, so other Nikon cameras are untested.

**Pilot (25 December 2026):** Ted and ChatGPT completed all five photos in the test library, one alone and four as a batch. See PHASE2_TIMING.md.

**Real library:** _DSC4106 completed and verified the same day, after `nef-support` was merged into Tedography.

**Not yet done:** no version made by hand has been imported (Continue Photoshop Edit).

### The library JPEG shown to ChatGPT (25 December 2026, Ted's request)
All six NEF edits so far were darker than the JPEG they replaced, because ChatGPT never saw it. `reference.ts`:
- **Finds the JPEG** beside the library's NEF when the session starts: the same name, or else the one JPEG with the same picture number and capture time. A NEF imported by itself has none, and works as before.
- **Shows it** with `start_editing`, `start_batch` and `batch_next`, asking ChatGPT to match what is good in it before improving on it.
- **Measures every whole preview and the finished JPEG** against it. The two pictures are lined up first, so that different crops don't distort the result, and only the area both show is compared. At 2.5 or more darker (Lab lightness, 0 to 100) it says CLEARLY DARKER. It is advice: it never blocks an edit or a delivery.
- **Measured on the six finished edits:** _DSC1302 -3.3, _DSC1612 -7.2, _DSC1299 -2.9, _DSC4430 -3.5, _DSC1561 -3.8, _DSC4106 -5.6.
- The average can miss one dark face in a picture that is otherwise bright; ChatGPT is told to judge faces by eye.
- The tools and their inputs are unchanged (43), so no new plugin is needed. A service restart is.

**Tests:** nef-test L1 and L4 32/32 each (with a JPEG) and L6 (without one); a NEF batch 4/4; batch-test 55/55; delivery-ps-test slide 20/20 and photo 20/20; sitting-test 55/55. **Not yet used from ChatGPT.**

## JPEG and TIFF sources (26 December 2026, Ted's request)
Built from the method tested on 24 December. **`flat.ts`** makes a HEIC copy of the JPEG or TIFF when the session starts, because Camera Raw applies PhotoBridge's settings file to HEIC but ignores it for JPEG, TIFF, PNG and JPEG XL (all tried; `probe-formats.ts` compares HEIC copies). Everything after that is the HEIC route.

- **The copy:** macOS's `sips` at quality 100. 8-bit pictures become 8-bit HEIC; 16-bit TIFFs become 10-bit HEIC, with full color detail (4:4:4) and the original's own color profile. HEIC made with `heif-enc` at 12 bits did not open.
- **Checked before editing starts:** size, turn and colors against the original, read by macOS and again by other software. On 92 varied JPEGs and the 39 TIFFs in Ted's library, the copies differ by 1.5 of 255 on average at most, usually about 0.5. The second reader can't read some large Lightroom TIFFs; the session then says "checked by macOS only".
- **The original stays the reference.** The session also keeps an exact, read-only copy (`original/`). Metadata comes from it, and the fingerprints in the approval, the delivery record and the self-check are the original's.
- **Metadata fields the original lacks are removed from the finished JPEG:** Photoshop filled in fractions of a second from Lightroom's notes inside a TIFF, which the metadata check refused.
- **Refused, with the reason:** CMYK, multi-page TIFFs, more than 16 bits, transparent parts, and files whose content is not what the name says.
- **Import** adds a second photo beside the original, as for HEIC. A JPEG with an attached NEF is still edited from the NEF. Copies in Trash are ignored when looking for the original, as for NEF.
- **Tools:** the same 43, with the same inputs. Some descriptions now mention JPEG and TIFF. `start_editing` also tells ChatGPT that the picture is a JPEG or TIFF and what that means, so it works before the plugin is refreshed. **A running service must be restarted.**

**Tests, on disposable copies:** `flat-test.ts` (a turned JPEG and a 16-bit ProPhoto TIFF through to a verified import; Adobe RGB, black-and-white and mirrored JPEGs up to the approval code; four kinds of refusal; a changed original).

**First real JPEG:** DCP_0675.jpg, 26 December 2026, edited by ChatGPT, delivered, and imported by Tedography; the import was verified. The original has no date inside it, so Tedography dated the edit by Photoshop's creation date; Tedography now keeps the original's date in that case. A real TIFF has not been through ChatGPT yet.

## Exported copies that Lightroom has written into (26 December 2026)
**Problem:** `start_editing` refused DCP_0675.jpg with "no identical original in the library", also after another export. The same went for img074.jpeg, IMG_8886.heic and IMG_4612.HEIC.

**Cause:** Lightroom Classic had saved its settings inside the working copies in Active Edits (the first three on 8 August, IMG_4612 on 29 November). The picture data and the decoded pixels were identical to the originals; only metadata differed. Tedography's Export copies files unchanged and, by design, never replaces a working copy that is already there, so exporting again changed nothing. PhotoBridge had the right originals in view but accepted only an identical file. Its advice to export again was wrong.

**Fix (`original.ts`, used by `sitting.ts`, `start.ts` and `setup.ts`):**
- An identical file is still looked for first. Only if there is none, a library file with the original's name that holds **the same picture** counts (SHA-256 of the stored picture data, from exiftool). There must be exactly one. Files in Trash don't count here. NEF still needs an identical file.
- The Lightroom copy only identifies the original. **The session is made from the untouched original**, and every fingerprint, check and delivery record uses the original's. The copy's own fingerprint is kept as `preparedSha`.
- `list_waiting` and `start_editing` say that Lightroom adjustments are not included.
- A photo already delivered stays "already delivered" even if Lightroom writes into its copy afterwards. Before, it would have been listed as having no original.
- The refusal now says to move the copy out of Active Edits before exporting again.

**Tests:** `rewritten-test.ts` 50/50 (JPEG, HEIC, TIFF; another picture, a re-saved picture, a damaged byte, two originals, an original only in Trash; originals and copies unchanged). `flat-test.ts` 107/107, now with a Lightroom-altered JPEG through Photoshop to a verified import. The four real photos started in a disposable session folder; DCP_0675 also through `start_editing` and Photoshop, then closed without delivery. No Tedography change was needed. **A running service must be restarted**; no tool inputs changed.

## Ted adjusts the picture himself in Camera Raw (26 December 2026, Ted's request)

ChatGPT straightens, then pauses with Camera Raw open so that Ted can change the angle, then goes on. Tool: `adjust_in_camera_raw`, step `open` and step `finished`. Only when he asks, only in the RAW phase, and not while a batch runs without him.

**What Camera Raw 19.1 does** (seen on disposable copies, Ted changing the angle in two of them):

- `open -a "Adobe Photoshop 2027" <file>`, as Finder does, shows its window with the sidecar's settings. From a script, `DialogModes.ALL` shows a file chooser and `ERROR` opens the picture without the window.
- **A HEIC without real adjustments opens without the window**, even with a crop. An exposure of +0.01 is enough to get the window; PhotoBridge adds it when the exposure is 0 and takes it out again.
- **Where Done saves** (corrected 27 December 2026, see "A scan's settings are saved beside it" below):
  - RAW: the sidecar. The file is left alone.
  - HEIC whose EXIF names a camera maker: into the picture file, and the sidecar is deleted. The orientation goes into the EXIF, not the settings. The picture data is unchanged.
  - HEIC that names no camera maker, such as PhotoBridge's copy of a scan: the sidecar. The file is left alone.
- Cancel changes nothing.
- The Delete key marks the picture for the Trash; Done then moves the file and its sidecar there.
- While the window is open Photoshop answers nothing. Its buttons do nothing unless Photoshop is the front app, and a hidden Photoshop must be unhidden first.

**So:** Camera Raw gets a throwaway copy in `<session>/hand/<n>`, never the session's own file. Afterwards the settings are read from the copy, become one revision (one undo), and are rendered and checked as always. If that fails, the session is put back as it was. Everything else is refused while the window is open (`hand` in state.json, which survives a restart). `quiet.ts` doesn't hide Photoshop meanwhile (`asIs`).

Also fixed: if the session's own HEIC is ever opened in Camera Raw by hand, PhotoBridge now stops and says so. Before, it would have written its old settings back without a word.

Code: `handedit.ts`, `session.ts` (`openForTed`, `finishForTed`), `tools.ts`, `quiet.ts`.

**Tests:** `handedit-test.ts` 75/75: turned JPEG, 16-bit TIFF, NEF and slide, the window imitated so that nothing appears in front of Ted. The real window: Done on a JPEG and a slide, Cancel and a deleted copy on a TIFF, each through the tool; the angle itself changed by Ted on a HEIC and a NEF before the tool existed. First live use, IMG_3161 the same day: ChatGPT set 2.5°, Ted changed it to 2.25° in Camera Raw, and it was taken over exactly. ChatGPT offered the tool only after a plugin refresh. Not yet tried: masks made in the window.

### A scan's settings are saved beside it (img074, 27 December 2026)

Ted changed luminance noise reduction from 43 to 90 in the window and clicked Done. PhotoBridge answered "Camera Raw left no settings of its own". His 90 was in the sidecar beside the throwaway HEIC; for a HEIC, PhotoBridge looked only inside the picture.

**What decides it** (real window, the same 43 to 90 on disposable copies each time):

| HEIC copy | Camera named in EXIF | Saved |
|---|---|---|
| img074, a scan | none | sidecar |
| img074, smaller, or with other XMP | none | sidecar |
| img074 with "Apple iPhone 6" added | Apple | in the picture |
| img074 with "Canon EOS 5D" added | Canon | in the picture |
| IMG_3161, an iPhone photo | Apple | in the picture |
| IMG_3161 with its camera and maker notes removed | none | sidecar |

Returning from Photoshop and the kind of setting have nothing to do with it. Every picture tested before had a camera name, so the first scan was the first failure.

**Fix** (`handedit.ts` `savedWhere`, `session.ts` `finishForTed`): PhotoBridge goes by which file Camera Raw changed, the settings file or the picture, for every file type. It does not rely on the rule above. After an unexplained failure the throwaway copy is now kept, because Ted's change may be in it.

**Tests:** `handedit-test.ts` now also has a scanned JPEG and a scanned TIFF (no camera named) and a phone's HEIC. For all seven pictures: noise reduction after returning from Photoshop; exposure, color, crop and angle together; every other setting unchanged; Cancel. The imitated window follows the table above. A full run takes longer than ten minutes; name pictures to run some of them (`npx tsx handedit-test.ts NIKON DSC06763`).

**Camera Raw's real window**, on disposable copies through the tool:

| Picture | Fresh: exposure, color, noise reduction, angle | Back from Photoshop: noise reduction | Cancel after a change |
|---|---|---|---|
| Scanned JPEG, turned | taken over, also a crop | taken over | nothing changed |
| Scanned TIFF | taken over | taken over | nothing changed |
| Phone HEIC, turned | taken over | taken over | nothing changed |
| Nikon NEF | taken over | taken over | nothing changed |
| Slide ARW | taken over | taken over | nothing changed |
| Camera JPEG, turned | not repeated | taken over, with exposure | not repeated |

Settings not touched stayed the same, each picture passed the delivery checks, and the originals were unchanged. When something was changed, Cancel first asks "Cancel all changes and dismiss Camera Raw?"; until Yes is clicked, PhotoBridge says the window is still open.

**Clipboard:** `dustmagic_finish` left the full picture on Photoshop's clipboard. When Photoshop lost focus it showed "Could not export the clipboard because it is too big" and answered nothing until that was closed. The clipboard is now emptied after pasting.

## Working files cleared after a verified import (27 December 2026, Ted's request)

Each picture left about 500 MB in `~/PhotoBridgeTrials/stage-d`; the Mac was down to 16 GB free. Claude Code cleared 51 delivered sessions by hand that day, with Ted's approval. Now `check_import` does it (`tidy.ts`), only when the outcome is **verified**.

- **Deleted:** images in `work/`, `before/`, `dustmagic/`, `out/` and `review/`, including the source copy and the PSD that is identical to the delivered master.
- **Kept:** `state.json`, settings, records, `previews/`, `original/`, `hand/`, and any PSD that is not identical to the delivered master, or that was left open in Photoshop.
- **Checking again later still works:** the metadata is then compared with the original itself. The editing tools say that the picture is finished.
- `check_import` is no longer marked read-only for ChatGPT, since it deletes PhotoBridge's own files.

**Tests:** `sitting-test.ts` 66/66 (without Photoshop), `selfcheck-test.ts` 23/23, `delivery-test.ts` 36/36, `preview-test.ts` 10/10. The metadata check, read-only, passes for all 53 real deliveries, 51 of them already cleared. Not run: the tests that need Photoshop, and a live picture.

## Revising delivered photos (28 December 2026, Ted's request)

Ted wanted his shadow removed from IMG_6303 after it was delivered, and PhotoBridge refused: a delivered picture could not be revised. Now "revise IMG_6303" works for digital photos (`revise.ts`).

- **A revision is a session of its own.** `start.ts` makes it with every usual check, then the delivered settings and a copy of the master PSD are put into it. The delivered files and the earlier session are only read. A photo delivered without a Photoshop phase starts in the RAW phase with its delivered settings.
- **It must be asked for.** "Edit IMG_6303" is still refused, and the refusal tells ChatGPT how to revise. "revise" is part of the name given to `start_editing`, not a new parameter, because ChatGPT's connector refresh is unreliable.
- **Compared with the delivered version** at approval, unless Ted returns to the RAW phase. Framing is still counted from the original. Earlier generated content stays in the record, which also names the version revised.
- **Names:** delivery looked for a free name only in Exported TIFFs, which is empty again after an import, so a second delivery would have reused v1's name and Tedography would have refused it. It now also looks beside the original and at earlier deliveries.
- **NEF:** Import takes `…_v2.jpg` before `….jpg`, so an earlier version still waiting would have ended up as the display. The revision is not delivered until that one is imported.
- **A master PSD Ted changed himself** is used as it now is, and ChatGPT says so.
- **Not covered:** slides. Their delivered settings are in SlideScan's working sidecar, which `setup.ts` then refuses.

**Tests:** `revise-test.ts` 48/48, in Photoshop, with a JPEG and a HEIC, including an object removal with a stand-in for Adobe's server. Existing tests: `sitting` 93/93 (with Photoshop), `delivery-ps` 20/20 photo and 20/20 slide, `nef` 106/106, `flat` 107/107, `batch` 55/55, `delivery` 36/36, `failure` 22/22, `rewritten` 50/50, `selfcheck` 23/23, `signin` 29/29, `tone` 14/14, `pv-regression` 15/15 (without Photoshop). `verify-test.ts` stops at a session that no longer exists (`dsc02703-d1`); without that line, 24/24. Not tested: a real NEF revision from start to import, a real Generative Fill upload in a revision, and a live picture through ChatGPT.

## Starting from any saved version (29 December 2026, Ted's request)

A Nikon photo can be edited from any version in Tedography's Display History, not only from its latest PhotoBridge delivery. Tedography's **Prepare for PhotoBridge** exports the NEF as usual and gives Ted the request to copy (`version.ts`):

- **`<name>-original`:** again from the untouched NEF, although the photo has been delivered.
- **`<name>-version-<8 hex>`:** from that version, named by the start of its JPEG's SHA-256. If PhotoBridge delivered it, this is a revision (`revise.ts`) of that delivery, the latest or not. Any other version (an old edit, one made by hand, a rotation) is a finished JPEG and goes the JPEG route (`flat.ts`).

As with "revise", the choice is part of the name, because ChatGPT's connector refresh is unreliable. A name that doesn't match anything is refused, never guessed.

- **The photo stays the same one.** The NEF is the original that is re-checked, gives the metadata (date, camera, ISO, lens) and names the delivery; Import replaces the display. Only the picture comes from the JPEG. `state.startedFrom` records it, and so does `record.json`.
- **The version is read from the library** (`.tedography-display`), checked against the fingerprint in its name, never written, and re-checked before delivery. No copy of it goes into Active Edits.
- **One unfinished edit per photo.** The same name resumes it. Another starting point is refused, and Ted decides.
- **Waiting edits:** nothing is delivered while any finished JPEG of the photo, PhotoBridge's or made by hand, still waits in Exported TIFFs. This now also applies to revisions of NEFs.
- **Revising an edit that began from a JPEG** starts from that JPEG again, so `return_to_raw` doesn't put its settings on the NEF.
- **Tedography's own `-version-….jpg` copies** in Active Edits (Edit This Version, for work by hand) are no longer reported as Ted's work in progress, nor protected.
- **Not covered:** slides, photos without a NEF, and batches.
- **A running service must be restarted.**

**Tests:** `version-test.ts` 53/53 (37 without Photoshop), with three edits of one NEF through to a verified import: from a finished JPEG, from the untouched NEF, and from a PhotoBridge version that is not the latest. Existing tests: `revise` 48/48, `nef` 106/106, `flat` 107/107, `sitting` 93/93 (with Photoshop), `delivery-ps` 20/20 photo and 20/20 slide, `handedit` 154/154, `batch` 55/55, `delivery` 36/36, `rewritten` 50/50, `failure` 22/22, `selfcheck` 23/23, `signin` 29/29, `tone` 14/14, `pv-regression` 15/15 (without Photoshop), and `verify` 24/24 without its missing session. Not tested: a real photo through Tedography's own Import and ChatGPT.

## One-step sending and automatic import (30 December 2026, Ted's request)

**Tedography, sending:** **Edit with ChatGPT** (toolbar, right-click menu and Edit Queue) queues and exports the selected photos and copies a request that names only those photos, split into batches of 20. **Add to Edit Queue** now exports too. Two waiting photos with the same name are named by their working names. A note changed later is written to `manifest.json`, where PhotoBridge reads it.

**Tedography, automatic import** (`apps/api/src/photoBridge/autoImport.ts`): every 2 seconds the server looks in Exported TIFFs for `…_edited_photobridge.jpg`. It imports a file only if its SHA-256 matches the finished JPEG in one of PhotoBridge's delivery records, which are written last. It is marked Manual. Anything else stays, and the Edit Queue says why. Off switch: `TEDOGRAPHY_PHOTOBRIDGE_AUTO_IMPORT=false`.

**PhotoBridge:** ChatGPT calls `check_import` in the same turn as `deliver` for a photo. It waits up to 45 seconds for the import (`PB_IMPORT_WAIT_MS`), then says it was not imported. Slides are unchanged: Ted still clicks Replace. For "everything that is waiting", ChatGPT says how many and asks first.

**A running service must be restarted. Tool descriptions changed, so the ChatGPT plugin needs a refresh.**

**Tests:** end to end with Tedography's real server and page, on a disposable library with its own database: a HEIC became a new photo and a NEF's display was replaced, each imported by itself and verified, with the originals unchanged. A PhotoBridge-named file without an approval record, and an ordinary edit, were left alone. The edits were stand-in files. Tedography: 242 server and 54 web tests. PhotoBridge: `sitting` 68/68 and `version` 37/37 (both without Photoshop), `batch` 55/55, `nef` 106/106, `revise` 48/48, `delivery` 36/36, `selfcheck` 23/23. Not tested: slides through the new button, and more than 20 photos at once.

**First real use (30 December 2026):** ten NEF photos in two ChatGPT batches (three, then seven sent with **Edit with ChatGPT** from Chrome). `check_import` finished 3 to 9 seconds after each delivery, the batches went on without Ted reporting an import, and Exported TIFFs was empty afterwards.

**Tedography, search:** a **PhotoBridge** filter (Edited, Waiting, Not edited) follows the same information as the badges. With **RAW File: Has a NEF**, **Not edited** lists the Nikon photos still to send.

## Faster hand-over between the photos of a batch (30 December 2026, Ted's request)

Measured over 8 real hand-overs, Ted waited 36 s on average (30 to 44) between approving a photo and seeing the next: about 14 s to open its PSD in Photoshop, 9 s for the comparison and Preview, 2 s to deliver and check, and 11 s of ChatGPT's pauses between three calls. Clearing the working files took 0.1 s, so postponing it would gain nothing.

- **The PSD stays closed.** When a finished photo is put away, `pending.kept` records the full-size picture exported from it after its code was issued, with its SHA-256, and the document's layers. `Session.resume(true)` then leaves the PSD closed (`ps.parked`) and the comparison uses that picture. It does so only if the picture and the PSD are byte for byte what was saved, the code still covers them, and the PSD isn't open in Photoshop. Otherwise the PSD is opened as before.
- **Opened when needed.** Any tool that needs the document opens it first (`openParked`, with resume's checks); tools that don't are listed in `WITHOUT_DOCUMENT`. The first change to a photo therefore takes about 14 s longer.
- **One step.** For a batch photo with Ted, `deliver` also waits for the import (up to 20 s), checks it exactly as `check_import` does and, only if VERIFIED, opens the next picture. Otherwise the batch stops and says what was done. A failure after delivery never reads as a failed delivery. `go_on: false` stops after the check.
- **Log:** `deliver`, `check_import` and `batch_next` are still recorded separately, the last two with `args.after: "deliver"`.
- `batch_next` shows a photo again if something failed between opening it and showing it.
- **Unchanged:** slides, single photos, and what a code covers.
- **A running service must be restarted. Tool descriptions changed, so the ChatGPT plugin needs a refresh.**

`verify-test.ts` needs the session `dsc02703-d1`, which is no longer on the Mac.

**Tests:** new `handover-test.ts` 42/42: five NEFs through Photoshop and Preview with an imitated import, including no import, a damaged import, altered saved files, a change asked for, a photo put off, and a photo that could not be shown. In its five runs that got that far, approval to the next photo in Preview took 4.5 to 5.4 s, without ChatGPT's pauses or a real import. Existing tests: `batch` 56/56, `sitting` 95/95 (with Photoshop), `nef` 58/58 (L1, L4), `revise` 48/48, `version` 53/53, `delivery-ps` 20/20 photo and 20/20 slide, `flat` 107/107 (three checks reworded for the automatic import), `handedit` 154/154, `object` 46/46 (nothing uploaded), `compare` 25/25, `delivery` 36/36, `failure` 22/22, `selfcheck` 23/23, `signin` 29/29, `tone` 14/14. Not yet used with ChatGPT.

**First real hand-over, and a slow lookup removed (30 December 2026).** _DSC1219 to _DSC1215 took 22.5 s from the start of the delivery to the next photo in Preview (deliver 0.9 s, import check 3.8 s, next photo 17.8 s). About 13 s of the last was the lookup of the next photo: `resolve` went through everything waiting (107 items), including a `find` over the whole library, although the batch already knew the session. A session's own full name now returns that session at once: 13 s became 0.03 s on the real data, with the same answer. Lookups by a picture's name were made faster next (below). Tests: handover 45/45, batch 56/56, sitting 95/95, revise 48/48, version 53/53. Measured in real use the same day: from the start of the delivery to the next photo in Preview 8.1 s (_DSC1215 to _DSC1214) and 6.7 s (_DSC1214 to _DSC1213); ChatGPT's message with the approval code followed 4 s later. The time ChatGPT takes between Ted's approval and the start of the delivery is not in the log.

**Starting a batch checked everything, once per photo (30 December 2026, Ted's request).** Real batches of 3, 4 and 7 photos took 46, 62 and 94 s to start: each name went through all 107 waiting photos (12 to 15 s), and so did the opening of each photo while Ted was away. Of one such pass (profiled at 15 s), 9.5 s was ExifTool started once per NEF to confirm it is a Nikon file, about 2.3 s reading and hashing, about 1 s the `find` over the library (named above as the cause; it is only a small part). Now `waitingItems(known, want)` examines only the pictures with the name asked for, each with every check as before, and `nefProblem` remembers ExifTool's answer per file, size and times. On the real data all 311 names of the 107 photos give exactly the old answer, in 0.12 s on average (0.36 at most). The whole list (`list_waiting`) still takes about 15 s the first time after a restart, then 2 to 3 s once the Nikon check is remembered (corrected the same day: the 4 s first given for a fresh start was measured after other lookups had already filled the memory). Two photos with the same name are still both found, so an ambiguous name is still refused. Tests: handover 48/48, batch 56/56, sitting 95/95, revise 48/48, version 53/53, nef 56/56 (L1, L6), rewritten 50/50. Measured in real use the same day, a batch of 5: `start_batch` 3.3 s; opening each later photo while Ted was away 3.4 to 4.8 s (14.5 to 18 s before); approval to next photo in Preview 6.0 to 8.5 s over 4 hand-overs; `list_waiting`, the first since the restart, 15.5 s. All five delivered and verified.

## NEFs saved by Nikon Capture Editor (30 December 2026)

`nefShape` took the photo's size from the JPEG inside the NEF. After Nikon Capture Editor saved a file, that JPEG is only a 384 × 255 preview, so `raw_set_settings` refused ("Camera Raw did not apply PhotoBridge's settings"). A JPEG much smaller than the RAW picture is now ignored; the size then comes from the camera and sensor size (measured for the D70), or for another camera from the sensor size, which the first render corrects. Crops and corrections made in Nikon Capture are not applied by Camera Raw; the turn is.

All 243 NEFs in `Media/NEFs` are now read as 3008 × 2000; 33 were wrong before. No existing session had the wrong size. `nef-test.ts` now includes two such files by default: L7 and L8 54/54, L6 and L9 again 54/54. **A running service must be restarted.**

## NEFs whose inner JPEG Capture NX cropped (31 December 2026)

A batch of 10 stopped on _DSC5193: "it rendered 3008 × 2000 px, expected about 3008 × 2318". Camera Raw was right. The NEF (D70, sensor 3040 × 2014, saved by Capture NX 1.0.1) holds Capture NX's own cropped version of the photo as its full-size JPEG, enlarged to 3008 on the long side, and `nefShape` took that JPEG's size for the RAW picture's. Its check only rejected JPEGs smaller than the sensor, not larger or reshaped ones. Nikon's crop data in the file still says 3008 × 2000. Seven of the ten photos would have stopped the same way.

- `nefShape` uses Camera Raw's measured size for the camera and sensor first (D70: 3008 × 2000; all 181 waiting NEFs are D70 files of this size); for other cameras the inner JPEG counts only if it is within 64 px of the sensor both ways.
- `ensureRender` is as strict as before: the render must agree within 64 px with the size read from the file, then exactly with what is noted. Only if a size not yet confirmed by a render disagrees is it read again from the NEF, so that a session started with the wrong size goes on (recorded in `fixes.jsonl`).
- Capture NX's crop is not in Camera Raw's picture, which is the whole frame.
- Tests: `nx-size-test` (new) 9/9: recovery of such a session, and three refusals or checks of the safeguard; `nef-test` N1 N2 N3 (copies of _DSC5193, _DSC5164, _DSC5141) 78/78 up to a verified import, with a new comparison that finds Capture NX's crop inside the render; nef L4 L7 56/56, handover 48/48, sitting 95/95, version 53/53.
