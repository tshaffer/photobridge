# remove_object: removing people and large objects with Generative Fill (22 December 2026)

**Result: it works from a script in Photoshop 28.1, without the mouse or a dialog.** It is the only PhotoBridge tool that sends picture data to Adobe. `remove_spots` is unchanged and stays on the Mac.

## Steps, as ChatGPT sees them

| Step | What happens | Sent to Adobe |
|---|---|---|
| `propose` | An existing mask, or a polygon that may run past the picture's edges (up to 35% of the picture). Shows the selection on the whole picture and close up, and gives an **upload code** | nothing |
| `generate` | Needs the upload code, repeated by Ted. Makes a new layer "Removed: name" below the adjustments, then checks every alternative over the whole picture | the selected area and its surroundings, once |
| `result` | Waits for a generation that takes longer than one call; shows before and after | nothing |
| `alternative` | Shows another of the (three) alternatives, with a new keep code | nothing |
| `keep` | Needs the **keep code** of the alternative shown, repeated by Ted | nothing |
| `discard` | Back to exactly how the picture was | nothing |

The selection is refined with the usual mask tools (`refine_mask`, `combine_masks`) and proposed again.

## Safeguards

- An upload code covers one selection, once. Any edit after the proposal cancels it.
- Until a result is kept or discarded, no other edit, save, delivery, set-aside, DustMagic, return to RAW or close is possible.
- Any change more than 40 px outside the selection, however small, at the document's full precision (16 bit): the result is taken back automatically. (Photoshop's own mask reaches about 11 px outside, to blend the edge.)
- Any failure takes the picture back to the step before. If that can't be done, it says so.
- **Model.** Photoshop uses the model last chosen in its own Generative Fill bar, whatever the script asks for. Before sending, PhotoBridge reads that choice from Photoshop's preferences and refuses another company's model; afterwards it checks the model Photoshop reports. *Limit:* the preferences are only as recent as Photoshop's last save of them, so a partner model chosen since then is caught only after the upload.
- The delivery report and `record.json` name the generated content. The JPEG itself carries no tag about it (checked).
- Log: `log/generative.jsonl` (proposed, sent, generated, checked, kept, discarded, failed).

## How it works

Photoshop's `syntheticFill` command, in the form used by the action Adobe ships (`Required/Essentials.atn`), with an empty prompt. The result is one smart object with a mask, marked `isSyntheticFill`, holding all alternatives; `selectGeneratedVariation` with an integer `index` switches between them locally, also after the PSD is closed and reopened. The command is undocumented: rerun `object-test.ts` after a Photoshop update.

The model used was `me_md`. In Photoshop's program its address is on Adobe's Firefly servers (`di-me.ff.adobe.io`), and it is listed apart from the partners' models.

Going back in Photoshop's history does not undo layer visibility set by a script, so after a failure the adjustment layers stayed hidden. The roll-back now shows them again. `reduce_noise` and `remove_spots` hide layers in the same way; if one of them fails partway, PhotoBridge would refuse to continue and name the hidden layers. Not seen in practice, and not changed.

## Credits and privacy

- Adobe's pages: paid Firefly plans are not charged for standard fills; single-app plans bought since June 2025 get 25 credits a month. Ted's plan, and what these tests cost, are not known to PhotoBridge; Adobe's account page shows it.
- Adobe says it does not train Firefly on subscribers' personal content. How long it keeps an uploaded picture was not found.

## Order of tools

DustMagic, `remove_spots` and `reduce_noise` first, then `remove_object`: those tools put their layers below the generated one, so they can't change the generated area.

## Tests (22 December 2026)

Four of the ten generations Ted approved were used: one on a synthetic picture, three on disposable full-size copies of DSC03232 with the live session's settings.

| Requested | Result |
|---|---|
| Reliable automation | 4 of 4 generations worked; 20 to 35 s each, about 7 MB sent and 21 MB received |
| Masks, polygons, objects cut off by the edge | Pass: the man at the upper left, with his shadow, right to the left and top edges |
| Separate, undoable layer | Pass: keep, then undo gives the earlier picture to the bit |
| Alternatives | Pass: three, switched in 2 to 4 s with nothing sent |
| Pixels outside the area | Pass: none changed more than 40 px outside, for every alternative; the layers underneath are identical to the bit |
| Approval | Pass: no code, a wrong code, an old code or a code for another alternative does nothing; eight other operations refuse while a result waits |
| Failures (local stand-in for Adobe's server) | Pass: server error, change outside the area, partner model, service restarted while a result waits and during a generation, document closed without saving |
| Resuming | Pass: set aside, closed, reopened, pixel for pixel the same; delivered to a test folder with the record naming the generated content |

`object-test.ts`: 44/44 (no upload; includes the stacked view) and 28/28 (`real`: one real upload, only with Ted's approval). Existing suites, all passing: spots 32/32, noise 25/25, delivery through Photoshop 16/16 and 15/15, sitting 67/67 and 53/53, framing (slide) 16/16, delivery 36/36, sign-in 29/29, failure 22/22, verify 25/25.

In DSC03232 all three alternatives removed the man and shadow cleanly at the sizes checked. Alternative 1 also continued the fence; it invented a fence post and some foliage. Generations differ, so the live session will get new ones.

**Comparing the alternatives (added 22 December 2026, at Ted's request):** step "result" opens the original and every alternative in Preview, whole and at full resolution. The windows fill the screen and lie on top of each other, with the original in front. Command-` flips to the next, Shift-Command-` goes back; the window title names the alternative. Loading takes 10 to 30 s, and the answer to ChatGPT doesn't wait for it. PhotoBridge's earlier comparison windows for the session are closed first; any other Preview windows Ted has open join the same Command-` cycle. Zoom is separate in each window. Code: `stacked` in `tools.ts`, `stack` in `preview-review.ts`. No new tool or parameter, so a service restart is enough.

**Fault found and fixed (22 December 2026):** if the service was restarted during a generation, Photoshop could answer while the step was already in the history but not finished. PhotoBridge then checked too early and reported a failure. Now a removal counts as finished only when its layer is there and nothing is hidden, or after about three minutes; "discard" waits the same way. Tested with restarts 3, 8 and 15 s into a simulated generation (`object-test.ts restart`).

**Windows staying behind ChatGPT (22 December 2026, at Ted's request):**
- **Every comparison is stacked**, not only the alternatives: `compare_before_after` opens Before, After and (if the framing changed) Original on top of each other.
- **Preview** no longer comes forward: comparisons and alternatives open behind the app Ted is using. ChatGPT says when they are ready.
- **Photoshop:** Generative Fill's progress box floats above every app for about 20 s. Since 22 December (afternoon) PhotoBridge keeps Photoshop hidden during all its work, which covers this box too (seen for 0.09 s in a real generation). See "Photoshop stays hidden" in STATUS.md.
- **DustMagic** still comes forward, because Ted works in it, and returning from it brings Photoshop forward.

**First live use (22 December 2026):** DSC03232 through ChatGPT on P 18. One generation (54 s), Ted kept alternative 3, delivered and verified. See picture 15 in [PHASE2_TIMING.md](PHASE2_TIMING.md).

Not yet tried: an object in front of a face or person; a very large area at full size.

## Two good results refused by mistake (IMG_3161, 26 December 2026)

Firefly was asked twice to remove people. Both results were refused: "Alternative 1 changed 583 (then 572) pixels more than 40 px outside the selection".

**Cause: the check, not Firefly.** The check compared 8-bit copies. Photoshop's conversion from 16 to 8 bit is not repeatable for some picture sizes.

| Evidence | Result |
|---|---|
| The 572 pixels of attempt 2 (its files were kept) | all exactly 1 level of 255, up and down about equally, all in one block of 9 x 112 px in the bottom right corner (x 3072 to 3080, y 2048 to 2159); the walkers were at the top left |
| Nothing between the edge of the fill and that block | the fill itself ended within 20 px of the selection's box |
| Three 8-bit exports of that session with no fill in the picture | differ from each other in 546 to 577 pixels, in the same block, by 1 level |
| The same file exported five times in a row, 8 bit | about 1,000 color values differ each time, same block, 1 level |
| The same, 16 bit | 0 differ |
| Two earlier real Firefly layers (DSC03232, kitties), 16 bit, with and without the layer | nothing at all changed more than 16 px from the selection |

Attempt 1's pictures were overwritten by attempt 2, so its pixels can't be examined. Its count fits: 583, against 546 to 577 without any fill. The picture is 3081 px wide, so the last column of Photoshop's 1024 px tiles is only 9 px wide. At 3101 and 2600 px wide the noise did not appear. Why Photoshop does it is not known.

**Fix:** `remove_object` and `remove_spots` now compare the document's own pixels, unconverted, in 16 bit (`exact.ts`). The limits (40 px and 3 px) are unchanged, and any difference beyond them is refused, however small; 8 bit could not see changes under half a level. The message gives the size and place of the change, and the compared pictures are kept after a refusal.

**Not needed: limiting the layer further.** Photoshop's own mask on the generated layer already ends 12 to 16 px outside the selection. A harder limit would only spoil the blending there.

**Test:** `exact-test.ts`, on a copy of IMG_3161 at the size that failed, with a stand-in for Adobe's server (nothing uploaded): 16/16. It accepts the walkers and four separate areas, and still refuses a 2% strong change in the very block that has the noise. Rerun: spots 32/32, object 46/46 and restart 13/13, delivery through Photoshop (slide) 20/20, noise 22/22. Not yet tried: a new real Firefly removal with the corrected check.
