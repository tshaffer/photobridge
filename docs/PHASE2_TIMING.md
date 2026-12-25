# Phase 2 timing: baseline pictures (pilot workflow)

Pictures 7–10 use the pilot workflow, to measure the whole sitting before changes A, B, C and F (see `PRODUCTION_WORKFLOW.md`). Sources: PhotoBridge's logs (`calls.jsonl`, `deliveries.jsonl`, `signin.jsonl`, `environment.jsonl`), Tedography's manifest, and file creation times. Times are local (PST).

## Picture 7: DSC05525 (slide, TBatch-5, challenging exposure)

| Time | Step | Who | Gap |
|---|---|---|---|
| (not recorded) | Staged in SlideScan Cull | Ted | |
| 13:55:11 | Imported into Tedography (Library ARW created) | Ted | |
| about 13:58 | Prepare RAW for Lightroom (Hand Edits folder created) | Ted | about 3 min |
| 13:58:26 | Session started (`start.ts`) | Claude Code | |
| 14:00:35 | Service restarted | Ted | 2.2 min |
| 14:01:30 | Signed in | Ted | 55 s |
| 14:01:40 | ChatGPT's first call | ChatGPT | 10 s |
| 14:03:08 → 14:16:38 | Waiting for Ted's RAW approval | Ted | **13.5 min**, mostly the `open_in_preview` request and its implementation, not review |
| 14:17:42 → 14:19:39 | DustMagic, two passes: the first crashed without saving, the PSD unchanged, and it was relaunched | Ted | 2.0 min |
| 14:20:16 | Approval code RFVE issued | ChatGPT | |
| 14:22:40 | Delivered | Ted approved | 2.4 min |
| 14:23:18 | Use Finished Edit as Display → Replace | Ted | 38 s |

**Totals:**
- **Tedography import to Replace:** 28.1 min, or about 14.6 min without the 13.5-minute detour.
- **ChatGPT + tools:** 5.2 min (tools 1.7 min, ChatGPT about 3.5 min). 24 calls, none failed, 1 approval code.
- **Setup overhead** (Prepare RAW → ChatGPT's first call): about 3.2 min, of which 2.2 min was the wait for the service restart.

**Observation:** DustMagic crashed once without saving. PhotoBridge detected that the PSD was unchanged, and the session continued after a relaunch. It's worth watching whether this recurs.

## Picture 8: DSC03187 (slide, T005, "already good")

Imported into Tedography together with DSC05525, at 13:54.

| Time | Step | Who | Gap |
|---|---|---|---|
| 14:26:28 | Prepare RAW for Lightroom | Ted | |
| 14:26:45 | Session started | Claude Code | 17 s |
| 14:27:29 | Service restarted | Ted | 44 s |
| 14:28:15 | Signed in | Ted | 46 s |
| 14:28:26 | ChatGPT's first call | ChatGPT | 11 s |
| 14:29:58 → 14:38:52 | Waiting for Ted's RAW approval | Ted | **8.6 min**, including finding Settings → Plugins, refreshing the connector and allowing Preview control (a one-time setup) |
| 14:40:29 → 14:41:20 | DustMagic | Ted | 51 s |
| 14:41:58 | Approval code 7UGR issued | ChatGPT | |
| 14:44:09 | Delivered | Ted approved | 2.2 min |
| 14:45:10 | Replace | Ted | 1.0 min |

**Totals:**
- **Prepare RAW to Replace:** 18.7 min, including the one-time connector refresh.
- **ChatGPT + tools:** 5.0 min (tools 1.7, ChatGPT about 3.3). 17 calls, none failed, 1 approval code.
- **Setup overhead** (Prepare RAW → ChatGPT's first call): 2.0 min.
- **Previews:** two of the three comparisons opened in Preview (`open_in_preview`), at the RAW approval and the final approval.

## Picture 9: IMG_9501 (HEIC, Maui 2024, high dynamic range)

| Time | Step | Who | Gap |
|---|---|---|---|
| 14:58:34 | Export from the Edit Queue | Ted | |
| 14:58:52 | Session started | Claude Code | 18 s |
| 15:04:57 | Service restarted | Ted | 6.1 min |
| 15:05:35 | Signed in | Ted | 38 s |
| 15:05:44 | ChatGPT's first call | ChatGPT | 9 s |
| 15:07:45 | Approval code KHK9 issued, comparison opened in Preview | ChatGPT | 2.0 min |
| 15:15:52 | Delivered | Ted approved | 8.1 min |
| 15:16:54 | Import Edited Files | Ted | 1.0 min |

**Totals:**
- **Export to import:** 18.3 min.
- **ChatGPT + tools:** 2.1 min (tools 1.0, ChatGPT about 1.1). 14 calls, none failed, 1 approval code, one review point.
- **Setup overhead** (export → ChatGPT's first call): 7.2 min, mostly the 6-minute wait before the service restart.

Most of the time was Ted's: 6 minutes before restarting and 8 minutes reviewing before approving. The logs can't say how much of that was review and how much was time away. Change A removes the restart step entirely.

## Picture 10: IMG_5401 (HEIC, Scottsdale 2026, uneven light on people)

| Time | Step | Who | Gap |
|---|---|---|---|
| 15:20:55 | Export from the Edit Queue | Ted | |
| 15:21:16 | Session started | Claude Code | 21 s |
| 15:21:53 | Service restarted | Ted | 37 s |
| 15:22:20 | Signed in | Ted | 27 s |
| 15:22:29 | ChatGPT's first call | ChatGPT | 9 s |
| 15:26:22 | Approval code WQDC issued, comparison opened in Preview | ChatGPT | 3.9 min |
| 15:31:42 | Delivered | Ted approved | 5.3 min |
| 15:33:29 | Import Edited Files (the JPEG in `Media/Scottsdale 2026` is identical to the delivered file) | Ted | 1.8 min |

**Totals:**
- **Export to import:** 12.6 min.
- **ChatGPT + tools:** 3.9 min (tools 1.4, ChatGPT about 2.5). 20 calls, none failed, 1 approval code.
- **Setup overhead** (export → ChatGPT's first call): 1.6 min.
- **Mask inspection:** every `make_mask` returned its red overlay, and "Faces in deeper shade" was remade three times before the adjustment.

## Baseline summary (pictures 7–10, pilot workflow)

| # | Picture | Setup: prepare/export → ChatGPT's first call | ChatGPT + tools | Ted's final approval (code → delivery) | Delivery → Replace/Import | Whole picture* |
|---|---|---|---|---|---|---|
| 7 | DSC05525 (slide) | 3.2 min | 5.2 min | 2.4 min | 0.6 min | 25.3 min (11.8 without the 13.5-minute `open_in_preview` detour) |
| 8 | DSC03187 (slide) | 2.0 min | 5.0 min | 2.2 min | 1.0 min | 18.7 min (including about 8 min of one-time connector refresh and Preview permission) |
| 9 | IMG_9501 (photo) | 7.2 min | 2.1 min | 8.1 min | 1.0 min | 18.3 min |
| 10 | IMG_5401 (photo) | 1.6 min | 3.9 min | 5.3 min | 1.8 min | 12.6 min |

*From Prepare RAW or Export to Replace or Import. Not included: staging and importing slides in Tedography (both slides together, about 5 min before picture 7), choosing the photo, and Ted's look at the result afterwards.

**Findings:**
- **ChatGPT + tools: 2.1–5.2 min,** all under the 7-minute target, with one approval code each and no failed calls.
- **Setup took 1.6–7.2 min per picture,** in this order: Ted tells Claude Code, `start.ts` runs, Ted restarts the service, signs in, and pastes the prompt. The steps themselves take under 2 minutes when Ted moves straight on (pictures 8 and 10). Picture 9's 7.2 minutes was a wait before the restart. These are the steps changes A and B remove, along with the need for Claude Code to be present.
- **Ted's final approval took 2.2–8.1 min.** This is review time, which the new workflow doesn't aim to shorten.
- **Delivery → Tedography step: under 2 min** each time.
- **What Ted does in the pilot workflow, per photo:** export, tell Claude Code, restart the service, sign in, paste the prompt, review, approve, import, report. That's 9 steps, 4 of them only because of the pilot. In the agreed production workflow it's export, "Edit IMG_…", review, approve, import, "Imported": 6 steps, all part of the job.
- **One-time costs seen:** the connector refresh after a tool parameter changed, and the macOS permission for Preview.
- **Reliability:** DustMagic crashed once (picture 7) without harm.

## Picture 11: IMG_4118 (HEIC, SK Wedding, "face in shadow"): the first on the new workflow

No terminal steps and no Claude Code. Ted asked ChatGPT in a new chat with the new connector P 16. The export was from 26 November and was already waiting in the Edit Queue.

| Time | Step | Who | Gap |
|---|---|---|---|
| 16:52:40 | `list_waiting` | ChatGPT | |
| 16:53:26 | `start_editing IMG_4118`: session started with every pilot check, Ted's note read | ChatGPT | 46 s |
| 16:53:45 → 16:55:42 | Evaluation, mask (face ellipse ∩ subject), two lifts of the shaded face, comparison in Preview | ChatGPT | 2.3 min |
| 16:55:42 → 16:56:56 | Ted's review | Ted | 1.2 min |
| 16:56:56 | Approval code RN9C | ChatGPT | |
| 16:57:40 | Delivered | Ted approved | 44 s |
| 16:59:30 | Import Edited Files | Ted | 1.8 min |
| 17:00:33 | `check_import`: VERIFIED | ChatGPT | 1.1 min |

**Totals:**
- **Asked → imported:** 6.8 min. The baseline photos took 12.6 and 18.3 min from export to import.
- **ChatGPT + tools:** 2.7 min. 14 editing calls, none failed, 1 approval code.
- **Setup** (Ted's request → first editing call): under 1 min. The baseline took 1.6–7.2 min, with Claude Code and a restart.
- **Steps for Ted:** ask, review, approve, import, "Imported".

Not counted: the one-time connector trouble before it, about 15 minutes. ChatGPT kept the old tool list after a Refresh, and a new connector (P 16) fixed it.

## Picture 12: DSC02826 (slide, T003): the first slide on the new workflow

Ted's only words to ChatGPT: "Edit DSC02826", the approvals, and "Replaced". There was a DustMagic pass.

| Time | Step | Who |
|---|---|---|
| 17:12:12 | Prepare RAW in Tedography | Ted |
| 17:13:05 → 17:13:15 | `list_waiting`, `start_editing T003/DSC02826` | ChatGPT |
| 17:13:28 → 17:14:39 | RAW tone and colour, 2.8% top border crop, comparison in Preview | ChatGPT |
| 17:15:35 → 17:16:42 | DustMagic: Ted's pass about 1 min, the cleaned image returned saved | Ted |
| 17:16:49 → 17:17:57 | Mask on the couple's faces, a slight lift, comparison in Preview | ChatGPT |
| 17:18:29 | Approval code YK7G | ChatGPT |
| 17:21:36 | Delivered | Ted approved |
| 17:23:09 | Use Finished Edit as Display → Replace | Ted |
| 17:25:15 | `check_import`: VERIFIED | ChatGPT |

**Totals:**
- **Prepare → replaced:** 10.9 min. The baseline slides took longer, with Claude Code and terminal steps.
- **ChatGPT + tools:** 3.4 min. 20 calls, none failed.

**Claude Code's independent check:**
- all five files match the record;
- the new display `DSC02826__a9b70e76e6a0.jpg` is identical to the JPEG;
- the earlier display was moved by Tedography to `Slides/Library/Trash/T003/.tedography-display/`, where Restore can use it;
- the ARW is unchanged in Scans and Library.

## Picture 13: DSC02954 (slide, T004)

Ted named it directly ("Edit DSC02954"); ChatGPT called start_editing without list_waiting. No DustMagic pass. ChatGPT removed a large sky blemish (probably mould) and nearby marks with two remove_spots calls.

- dsc02954-20261221-174126 (DSC02954): Timing: prepared → session started 3.0 min; → ChatGPT's first call 0.1 min; ChatGPT + tools 2.7 min (16 calls); Ted's reviews and other waits 4.6 min; approval code → delivered 0.3 min; delivered → replaced 0.6 min. Whole picture: 10.9 min.
- Calls: 17, none failed. Delivered with code EG33 at 17:48:47; replaced at 17:49:22; check_import VERIFIED at 17:49:46.

**Claude Code's independent check:**
- all five files match;
- the new display `DSC02954__07d59f9e1e7b.jpg` is identical to the JPEG;
- the earlier display `DSC02954__23044eaae34f.jpg` is in `Slides/Library/Trash/T004/.tedography-display/`;
- the ARW is unchanged in Scans and Library;
- border crop 1.3–1.5% each side, 94.5% of SlideScan's framing kept;
- the blemish repair is clean at full view and in a close crop.

**DustMagic:** Ted asked ChatGPT to try without DustMagic, so `remove_spots` on this slide was his choice, not a departure from the rule. It handled one large blemish well; a test of `remove_spots` on a slide, at Ted's request.

## Picture 14: DSC03179 (slide, T005): one manual step

22 December 2026. Named directly; DustMagic pass about 1 min. Delivered with code P7WJ at 05:14:09, replaced, `check_import` VERIFIED at 05:16:10.

- **Prepare → replaced:** 24.9 min. ChatGPT + tools 5.7 min (27 calls, none failed); Ted's reviews and other waits 16.2 min.
- **Manual step, about 11 min (05:01:03 → 05:12:20):** at the final review Ted found the sky grainy. PhotoBridge reduces noise only for the whole picture, in the RAW phase, so Ted made a `Sky` layer in Photoshop with Camera Raw Filter noise reduction. ChatGPT took it in with `adopt_outside_changes`, logged it, compared again and delivered.
- **Counts as a manual edit** against the pilot target (at most 2 of 18).

**Claude Code's independent check:** all five files match; the new display `DSC03179__61fd29190959.jpg` is identical to the JPEG; the earlier display is in Trash for Restore; the ARW is unchanged in Scans and Library; 96.9% of the framing kept; the sky is clean at 100% with sharp branches.

**Gap found:** no local (masked) noise reduction in the Photoshop phase.

## Picture 15: DSC03232 (slide, T006): first live use of remove_object

22 December 2026. The session started at 06:19, then paused from 06:25 to 09:36 while `remove_object` was built. Resumed on P 18, delivered with code 9HHV at 10:07:24, replaced at 10:08:04, `check_import` VERIFIED at 10:08:20.

- **Working time:** about 39 min: 7.4 min before the pause (Prepare 06:18:21 → 06:25:43) and 31.3 min after it (09:36:46 → replaced). PhotoBridge's own figure of 229.7 min includes the pause.
- **ChatGPT + tools:** 12.5 min (PhotoBridge's figure, both parts), none of the calls failed.
- **DustMagic:** 2.7 min, before the removal.
- **Object removal, 20.0 min (09:41:52 proposed → 10:01:54 kept):** 4.2 min until the upload was sent, 54 s to generate, then 14.9 min from the generated result to the KEEP code. During that time Ted compared the three alternatives, finally as standalone TIFFs in Photoshop, and chose alternative 3; ChatGPT had recommended 1. One generation, model `me_md` (Adobe's own).
- **Not a manual edit:** the alternatives were only viewed in Photoshop.

**Claude Code's independent check:**
- all five files match the record, which names the generated content (alternative 3, code KGPM);
- the new display `DSC03232__30e9498780e9.jpg` is identical to the JPEG; the earlier display is in `Slides/Library/Trash/T006/.tedography-display/`, identical to SlideScan's processed JPEG;
- the ARW is unchanged in Scans, Library and Hand Edits; 100% of SlideScan's framing kept;
- PhotoBridge's check found no pixel changed outside the allowed area, for all three alternatives;
- the man and his shadow are gone and the join is clean at 100%. In the dark area at the far left, Generative Fill invented a fence post and a short row of faint marks, a little like characters. They are hard to see unless the shadows are strongly brightened.

**Gaps found:** choosing between alternatives is slow, because they couldn't be compared directly; fixed the same day (stacked full-screen windows, see REMOVE_OBJECT.md). ChatGPT also called `save_and_export` just before `request_delivery`, which exports again itself (about 25 s; the two JPEGs have identical pixels).

## Picture 16: IMG_4337 (HEIC, Garrapata July 2026): the photographer's shadow removed

22 December 2026, on P 18. The only edit was `remove_object` on the shadow (10.1% of the picture); no RAW changes, no crop. Exported 12:26:35, session started 12:29:26, delivered with code DNHX at 12:39:04, imported 12:39:43, `check_import` VERIFIED at 12:40:03.

- **Export → imported:** 13.1 min. ChatGPT + tools 6.0 min (17 calls, none failed); Ted's reviews and other waits 3.6 min.
- **Object removal, 7.2 min (proposed 12:30:56 → kept 12:38:07):** 36 s to generate. From the generated result to KEEP: 4.3 min, against 14.9 min for picture 15. This was the first picture with the stacked alternatives in Preview. ChatGPT recommended alternative 1; Ted chose 2.

**Claude Code's independent check:**
- the PSD, settings and record match, and the imported JPEG is identical to the delivered one (Import moved it out of Exported TIFFs);
- the original HEIC is unchanged in Media and Active Edits; capture date, time zone, location and camera are kept; upright, full framing;
- PhotoBridge's check found no pixel changed outside the allowed area, for all three alternatives;
- no trace of the shadow, and no visible join. At 100% the invented twigs look slightly softer and more painted than the real ones beside them; at normal size it isn't noticeable.

## Picture 17: DSC03250 (slide, T006): first real use of reduce_noise

22 December 2026, on P 18. Prepared 13:53:41, session started 13:55:39, delivered with code DK43 at 14:25:46, replaced at 14:26:16. ChatGPT did not call `check_import`; Claude Code's check below stands in for it.

- **Prepare → replaced:** 32.6 min. This includes about 13 min (13:57:41 → 14:10:26) during which Ted reported the side-by-side comparison, Claude Code changed it, and the service was restarted.
- **ChatGPT + tools:** about 6 min (25 calls, none failed; estimated from the call log, since PhotoBridge computes it only in `check_import`).
- **Edits:** RAW tone and color (color revised once at Ted's request: sky and water closer to the slide), border crop, DustMagic (4.9 min), `reduce_noise` on the sky (luminance 55, color 32). The large hair-like blemish went in DustMagic, so the planned `remove_object` wasn't needed. No manual edit.

**Claude Code's independent check:**
- all five files match the record; the new display `DSC03250__807a535c9cb0.jpg` is identical to the JPEG;
- the earlier display is in `Slides/Library/Trash/T006/.tedography-display/`, identical to SlideScan's processed JPEG;
- the ARW is unchanged in Scans, Library and Hand Edits; 94.3% of SlideScan's framing kept;
- in the part of the sky checked at 100%: the blemish left no trace, the grain is much smoother, and the tree line stays sharp with no halo. A few tiny specks remain, visible only at 100%.

**Photoshop above Chrome:** the window recorder shows that when Photoshop opens a file, its window moves to just behind the active app. With Claude in front, it covered Chrome several times. Agreed change, NOT started, waiting for Ted's go-ahead: keep Photoshop hidden while PhotoBridge works, unless Ted is using it.

## Picture 18: IMG_8888 (HEIC, "This will likely be difficult"): hard cast shadows

22 December 2026. Started 15:35 on P 18, set aside 15:46 while Claude Code built range_mask, polygon_mask and match_area (SHADOWS.md), resumed 17:12 with the new tools after a Mac restart. Delivered with code FREN 17:19:10, imported 17:19:37. ChatGPT's import check: verified.

- **ChatGPT + tools:** 6.7 min (30 calls, none failed), under the 7-minute target.
- **Resume → imported:** 7.4 min. The whole picture took 107.7 min including the building and testing of the new tools; that isn't normal editing time.
- **Edits:** four shadows softened, each with its own outline, shade mask and match: Ted's shirt 65%, Lori's hat 65%, Lori's face 45%, Lori's shirt 55%. No RAW, framing or generative change. No manual edit. Approved on the first comparison.
- **Speed:** range_mask took about 10 s and match_area about 7 s, against 15 to 30 s before the restart.

**Claude Code's independent check:** the imported JPEG is identical to the delivered one; 4032 × 3024, sRGB, orientation normal, capture date and location kept; the original HEIC is identical to before; the PSD, settings and record match. The untouched right side of the picture differs only by the conversion to sRGB JPEG (1.2 of 255 on average). At 100%, Lori's face shows no line or halo; a faint trace of the shadow remains by her mouth, as intended.

## After the pilot: DSC03236 (slide, T006): first delivery with the app and the self-check

23 December 2026. Prepared 04:47:39, session started 04:48:08, delivered with code 4A3D 04:57:19, replaced 04:57, `check_import` VERIFIED 04:58:06.

- **Prepare → replaced:** 10.2 min. ChatGPT + tools 3.8 min (25 calls, none failed); Ted's reviews and other waits 5.4 min.
- **Edits:** RAW color and tone, crop 0.2–1.8% per side (95.7% of SlideScan's framing kept), DustMagic, slight lifts on the baby's face and the eye shadows. No manual edit.
- **Self-check against Claude Code's check by hand:** both found everything in order, with separate tools (`shasum`, `cmp`, `exiftool`). This is the first agreement on a new delivery.
- **Found:** the reminder to close the comparison images came only after DustMagic had opened. PhotoBridge now closes them itself (STATUS.md).

## After the pilot: DSC03256 (slide, T006)

23 December 2026. Session started 05:12:00, delivered with code FAJK 05:19:02, replaced, `check_import` VERIFIED 05:19:45.

- **Prepare → replaced:** 7.9 min. ChatGPT + tools 4.2 min (25 calls, none failed); Ted's reviews and other waits 2.9 min.
- **Edits:** RAW color and tone, crop 0.7–1.1% per side (96.1% of SlideScan's framing kept), DustMagic, noise reduction and color correction in the water only. No manual edit. First use of `polygon_mask` and `range_mask` on a slide.
- **Self-check against Claude Code's check by hand:** both found everything in order (second agreement on a new delivery).
- First picture with comparison images that close by themselves: none were left open afterwards.

## After the pilot: DSC02592, DSC02593, DSC02594 (slides, T001)

24 December 2026, one at a time. First real pictures with one final approval and with PhotoBridge closing its own Photoshop documents. All three delivered, replaced and `check_import` VERIFIED (DSC02594 at 17:15:04).

- **ChatGPT to the first review:** 41 to 60 s each (session start → waiting for Ted).
- **DSC02594, prepare → replaced:** 9.6 min; ChatGPT + tools 3.0 min, Ted's reviews and other waits 4.4 min.

## Batch trial: DSC02595, DSC02596, DSC02597 (slides, T001)

25 December 2026. No new code: Ted's prompt asked ChatGPT to do the color and crop on all three, set each aside and start the next without asking.

- **Unattended part: 05:07:30 → 05:09:22, 1.9 min for three slides.** ChatGPT didn't stop or ask, and no call failed. The first review comparison of the batch was ready at 05:10:47.
- **Then one at a time, resume → delivered:** 7.5, 7.5 and 9.0 min, each with review, DustMagic, local shadow recovery and one final approval.
- **ChatGPT + tools per slide:** 4.1, 4.2 and 3.7 min. Of this, the unattended part was only about 0.6 min each; most of the rest came after DustMagic (1.6 to 2.7 min to the first final comparison).
- **Color:** DSC02595 and DSC02597 had their RAW tint revised after Ted's review, both from about -5/-10 to +11, to restore the violet cast. The same judgment was repeated across the batch before Ted saw the first one.
- PhotoBridge's "Ted's reviews and other waits" (17.4 and 28.2 min for the second and third) includes the time set aside, so it isn't comparable.

**Claude Code's independent check, all six slides:** all five delivered files match the record; each display is identical to the JPEG; the earlier display is in Trash for Restore; the ARW is identical in all three places; sRGB, orientation normal, capture date present. PhotoBridge's self-check agrees: 6 of 6 clean.

## First real batch: DSC02598, DSC02599, DSC02601 (slides, T001)

25 December 2026, with the batch tools as first built (`start_batch`, `batch_next`), started from Tedography's request. During it Ted asked for each slide to be completed before the next, and had ChatGPT work that way from DSC02599 on.

- **Start → first color check:** 14:22:05 → 14:23:13 UTC, 1.1 min. Ted approved it; the other two slides were ready 1.2 min after that (14:24:58 → 14:26:07), without a stop or a failed call.
- **Whole batch, start → last replacement verified:** 44.3 min (14:22:05 → 15:06:23).
- **Taken up with Ted → delivered:** DSC02599 17.4 min (its highlight recovery was undone after his review; long waits), DSC02601 6.9 min, DSC02598 6.5 min.
- **ChatGPT + tools per slide:** 1.8, 2.2 and 3.6 min (DSC02599, DSC02601, DSC02598). Lower than the trial's 3.7 to 4.2 min.
- **Changes after review:** DSC02599's sky in RAW. DSC02598's horizon color at the final approval; the first code (YUA7) lapsed and a new one was issued.
- **Putting off worked:** DustMagic on DSC02598 was postponed, the slide kept, and taken up again last.

**Claude Code's independent check:** all delivered files match the record; each display is identical to the JPEG; the ARW is identical in all three places; sRGB, orientation normal. PhotoBridge's self-check agrees, 3 of 3 clean, and found the earlier displays kept for Restore.

## Nikon NEF pilot: _DSC1299, then _DSC1302, _DSC1612, _DSC4430, _DSC1561 (test library)

25 December 2026, from ChatGPT with a new plugin, in the separate test library.

- **One photo (_DSC1299):** start to delivered 22:21:50 → 22:33:10 UTC, 11.3 min, including Ted's reviews. `check_import` followed at 22:34:07.
- **Batch, unattended part:** 22:42:30 → about 22:48, under 6 min for four photos, without a stop or a failed call.
- **Batch, with Ted:** first final review 22:53:56, last import verified by 23:04:03. All four were approved at the first code, with no revisions.
- **ChatGPT + tools, as ChatGPT reported it:** 1.0, 1.0, 0.8 and 2.0 min.

**Claude Code's independent check, 33/33:** NEFs and previous JPEGs identical to the copies made before the pilot; each display is identical to a delivered JPEG; masters and settings match their records; masters 16-bit and the same size as the JPEG; sRGB, upright, ISO and dates present; still five photos, dates and album kept.

**Against the existing JPEGs:** all five edits are cropped, and all five are darker on average. _DSC1561, chosen as already good, came out noticeably redder. ChatGPT isn't shown the existing JPEG. _DSC4430 has less noise than its JPEG with ordinary noise reduction, so nothing here calls for AI Denoise.

## First NEF in the real library: _DSC4106

25 December 2026. Attached to its existing JPEG, edited from ChatGPT, imported, `check_import` VERIFIED.

- **Export → imported:** 5.7 min. ChatGPT + tools 1.7 min (12 calls, none failed), Ted's reviews and other waits 0.6 min.
- **Claude Code's independent check:** the library's NEF, the exported copy and the one in My Negatives are identical; the display is identical to the delivered JPEG; master (16-bit) and settings match the record; sRGB, upright, ISO, lens and date present.
- **Against the existing JPEG:** darker again, faces included, although ChatGPT raised exposure and both faces. All six NEF edits so far are darker than the JPEG they replaced. ChatGPT isn't shown that JPEG.
