# PhotoBridge: Design

**Status:** agreed by Ted and ChatGPT on December 17, 2026, except items marked **Open**. Evidence is in [PHASE0_DESIGN_REVIEW.md](PHASE0_DESIGN_REVIEW.md).

## Decisions

| ID | Decision |
|---|---|
| D1 | The first release starts from an existing layered PSD, after Camera Raw and any DustMagic work. Geometry tools and DustMagic automation come later. |
| D2 | T002/DSC02703 is the first round-trip slide, starting with a disposable copy. |
| D3 | One approval on the Mac covers saving the PSD, exporting the JPEG, validation and cleanup of eligible temporary files. |
| D4 | TypeScript. It passed the local tests, and ChatGPT reached it through the tunnel (T2). |
| D5 | Sign-in served by PhotoBridge on this Mac works through the tunnel (E1b), so no outside provider is needed. It works only from a browser on this Mac. The production design is **open**, pending Phase 2 review. |
| D6 | Ted is the only member of the linked ChatGPT workspace. This isn't a substitute for caller authentication. |
| D7 | Production repository: `~/src/photobridge`. The proof of concept is preserved. |
| D8 | Ted uses Tedography's **Use Finished Edit as Display…** and **Replace** for real slide edits. The prototype's photos were separate from Tedography. |
| D9 | Scratches are fixed with DustMagic, before PhotoBridge starts. PhotoBridge doesn't repair them. ChatGPT may point out any that remain, so Ted can return to DustMagic. (Ted, December 17, 2026) |

## Requirements

- **General purpose.** The core works on any photograph. SlideScan rules belong only in the slide adapter.
- **Analysis modes.** Hybrid, ChatGPT-only, or selective, with each local measurement switched on or off separately. Identity, security, file integrity and export checks are always on.
- **Few interruptions.** Reversible edits inside a session need no approval.
- **Comparison.** Compare each revision with the baseline as well as the previous revision, with important subjects at native resolution where possible.
- **Restraint.** Avoid excessive shadow recovery, unnatural skin, amplified scan artifacts and unnecessary changes. Leaving the photo unchanged is a valid result.
- **Masks.** Simple gradient and soft-edged masks are the first priority after the initial release.
- **No changes to SlideScan or Tedography** unless a blocker is found and discussed with Ted.

## Architecture

- **Recipes.** ChatGPT sends the complete set of PhotoBridge adjustments and the revision it expects. PhotoBridge rebuilds only its own layer group. Rollback rebuilds an earlier recipe.
- **Identity.** The document's full path and Photoshop document ID are checked inside the script that makes the change.
- **One edit at a time.** After a timeout, read the actual state before doing anything else.
- **Views.** Previews, native regions and measurements come from one full-resolution export per revision, converted to sRGB. The master PSD is never converted. **Open:** speed (E3) and useful region size (E2).
- **Photoshop.** AppleScript with fixed ExtendScript. UXP only if the experiments justify it.
- **Storage.** Sessions and checkpoints go on the internal drive, never in Hand Edits. ShMedia is exFAT, so files written there are written under a temporary name, reopened, checked and then renamed to an unused name.
- **Slides.** Use SlideScan's `display-update <slide> --check --json` and never its registering form.
- **No** arbitrary script, shell or unrestricted file tools.

## Finalization

After Ted's one approval:

1. Save a checkpoint, then the PSD, and verify it.
2. Export the JPEG under a temporary name outside the folders SlideScan searches.
3. Check the JPEG, then publish it under a new, unused name.
4. Run SlideScan's check, for slides.
5. Only if everything passed, delete temporary files listed in the session's journal.

If any step fails, stop, keep every file and report exactly which steps were completed. A failed check is never reported as success. Replacing the display stays a separate action by Ted in Tedography.

**Starting checkpoint:** kept until Ted has accepted and verified the replacement display in Tedography. Recipes and revision history are small and are kept separately, so deleting a checkpoint never removes them.

## Security

- Sessions start on the Mac, expire, and can be stopped without ChatGPT.
- Every request must come from Ted's verified identity before production use. Method **Open** (E1).
- Approval happens on the Mac; a statement in the chat doesn't count.
- Photo content, metadata and layer names are data, not instructions.
- PhotoBridge runs as its own local HTTP service, started separately from the tunnel client, so it never receives the tunnel key (E7).
- Keys are never written to files, logs or documents.
