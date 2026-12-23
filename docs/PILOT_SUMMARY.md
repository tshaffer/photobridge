# PhotoBridge pilot: summary

For Ted and ChatGPT. Prepared by Claude Code, 22 December 2026, from PhotoBridge's logs and independent checks of every picture. Details: PHASE1_TIMING.md, PHASE2_TIMING.md, STATUS.md.

**Result:** 18 of 18 pictures were finished, accepted by Ted and put into Tedography (10 slides, 8 HEIC photos). No original was changed and nothing was overwritten. Three targets were missed or not tested as written, and Ted and ChatGPT should decide on those.

## Against the agreed targets

| Criterion | Target | Result | |
|---|---|---|---|
| Accepted without corrections | at least 16 of 18 | 14 of 18 (see below) | **Missed** |
| Manual image edits (DustMagic excluded) | at most 2 | 2: a crop on picture 3, sky noise on picture 14 | Met |
| "No editing needed" | at least one real case | none: the likely candidate (8) got modest corrections | **Not tested** |
| ChatGPT + tools, per picture | under 7 min | 16 of 18; the others 7.8 (picture 3) and 12.5 (15) | Met, for ordinary sessions |
| ChatGPT + tools, median | under 5 min | 4.75 (photos 3.5, slides 5.1) | Met |
| Planned approvals | at most 2 | often 3 on slides (RAW stage, final result, delivery code), and 3 or more with Generative Fill | **Missed** |
| Originals, identity, metadata, orientation | 100% | 18 of 18 | Met |
| Unauthorized overwriting | none | none | Met |
| Faults in delivered pictures that PhotoBridge missed | none | none found | Met |

**The four pictures with corrections** (Claude Code's reading of the logs; Ted's judgment decides):
- 3, DSC05614: face revised and a different crop chosen
- 14, DSC03179: grainy sky, fixed by Ted by hand
- 15, DSC03232: SlideScan's framing restored; another generated alternative chosen
- 17, DSC03250: color revised

All four are slides. All eight photos were accepted without corrections (on IMG_4337 Ted chose alternative 2 over ChatGPT's first choice).

## ChatGPT + tools, minutes

| Slides | | Photos | |
|---|---|---|---|
| 1 DSC06763 | 4.7 | 4 IMG_7171 | 4.6 |
| 2 DSC03594 | 4.8 | 5 IMG_4365 | 3.1 |
| 3 DSC05614 | 7.8 | 6 IMG_6470 | 2.7 |
| 7 DSC05525 | 5.2 | 9 IMG_9501 | 2.1 |
| 8 DSC03187 | 5.0 | 10 IMG_5401 | 3.9 |
| 12 DSC02826 | 3.4 | 11 IMG_4118 | 2.7 |
| 13 DSC02954 | 2.7 | 16 IMG_4337 | 6.0 |
| 14 DSC03179 | 5.7 | 18 IMG_8888 | 6.7 |
| 15 DSC03232 | 12.5 | | |
| 17 DSC03250 | about 6 | | |

Pictures 1–6 are partly estimated; 17 is estimated from the call log.

## What the pilot changed
- **Workflow:** since picture 11 Ted names a picture in ChatGPT, and no terminal or Claude Code is needed to edit it.
- **Tools added because a picture needed them:** noise reduction in one area (14), object removal (15), shadow tools (18).
- **Comparisons:** full-screen and stacked in Preview; Photoshop stays out of the way; ChatGPT says when to close them.

## Limits of this evidence
- Quality rests on Ted's judgment, on 18 pictures.
- The tools kept changing during the pilot. Object removal has been used on two real pictures, local noise reduction, the shadow tools and `remove_spots` on one each.
- Several sessions included building time, so whole-picture times aren't typical.
- Claude Code still checked every delivery by hand. PhotoBridge verifies most of the same things itself, but that hasn't been proven without the second check.

## Still open
1. **E, self-checking delivery:** built on 22 December 2026 after this summary was written (STATUS.md), and it agrees with Claude Code's findings on all 18 pictures. Not yet used on a new delivery.
2. **D, the PhotoBridge app:** built on 22 December 2026 after this summary was written (STATUS.md). Not yet used by Ted.
3. **Adding a plugin whenever the tool list changes.** Rare once the tools settle.
4. JPEG sources; revising a delivered slide; closing delivered PSDs automatically; an interrupted real delivery.
5. Nothing in `~/src/photobridge` is committed to git yet.

## For Ted and ChatGPT to decide
1. Is 14 of 18 good enough? All four corrections were on slides. One came from a missing tool that now exists (local noise reduction); the rest were choices of color, face and framing.
2. Change the approvals target? Suggested: one review and one delivery code for a photo; a RAW review as well for a slide; two more for Generative Fill.
3. Next step. Recommended: commit the work, then E, then D, while Ted uses PhotoBridge normally.
