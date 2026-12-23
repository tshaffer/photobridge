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
- Changes more than 40 px outside the selection: the result is taken back automatically. (Photoshop's own mask reaches about 11 px outside, to blend the edge.)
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
