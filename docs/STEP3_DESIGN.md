# Pilot step 3: start, delivery and master archive (design)

**Ted accepted S1, S2 and S3 as recommended (2026-12-20). Built and tested the same day: see STATUS.md, "Pilot step 3".**

Nothing in this document has been built. It is based on reading Tedography's Edit Queue code, its "Editing Scanned Slides" help, and SlideScan's `raw-edit` code. Neither of them changes.

## A correction first
Earlier I said slide PSDs shouldn't go in `Hand Edits` because Tedography scans that folder. **That was wrong.** Tedography scans `Slides/Library`; `Slides/Hand Edits` is a separate folder. Your own slide workflow already keeps the **master PSD permanently in `Hand Edits/<batch>/`**. SlideScan records it there as a working file, and **Continue Photoshop Edit** opens it from there.

So, for slides, the right master location is your existing one, not a new archive. **PhotoBridge Masters** is needed only for digital photos, because the Edit Queue has no place for a master.

## How a session starts
PhotoBridge still edits a disposable copy in `~/PhotoBridgeTrials`. It starts from the files Tedography prepares:

| | Ted does in Tedography | PhotoBridge starts from | Original checked |
|---|---|---|---|
| Slide | **Prepare RAW for Lightroom**. This makes the working ARW and sidecar without opening Photoshop; **Edit RAW in Camera Raw** would open a Camera Raw window that blocks PhotoBridge. | `Hand Edits/<batch>/work/<slide>.ARW` and its `.xmp` | `Slides/Scans/<batch>/<slide>.ARW`, which must match the working ARW byte for byte |
| Photo | **Export** in the Edit Queue | `Edit/Active Edits/<name>__tdg<code>.HEIC` | The library file in `Tedography/Media` with the name in the Edit Queue's manifest and identical content; refused if none or more than one |

Existing finished edits are fingerprinted at the start, as built in step 1. For a slide these are its files in `Hand Edits/<batch>/`. For a photo they are the files beside its original and its earlier returned edits.

## How approval works (P4)
1. ChatGPT asks for delivery. PhotoBridge saves the PSD, exports the JPEG and runs every check. It replies with a short summary and an **approval code**, such as `K7Q2`. The code is tied to this session and to the exact PSD and JPEG (their fingerprints).
2. You approve in the chat by repeating the code ("approve K7Q2").
3. ChatGPT calls deliver with the code. PhotoBridge re-checks both fingerprints. If anything changed since the code was issued, delivery is refused and a new code is needed.

A wrong or old code delivers nothing.

## Delivery: where files go, and their names
Nothing is ever overwritten. If a name is taken, the next version number is used.

| | Finished JPEG | Master | Camera Raw settings |
|---|---|---|---|
| Slide | `Hand Edits/<batch>/<slide>-PhotoBridge-v1.jpg`; you then use **Use Finished Edit as Display… → Replace** | `Hand Edits/<batch>/<slide>-PhotoBridge.psd`, with the bottom layer `DustMagic Cleaned` as in your workflow | see decision S2 |
| Photo | `Edit/Exported TIFFs/<name>__tdg<code>_edited_photobridge.jpg`; you then use **Import Edited Files** | `PhotoBridge Masters/Digital Photos/<name>__tdg<code>/` holding the PSD, settings and record | in the master folder |

- **JPEG names:** the photo name follows the Edit Queue's matching rules, so Import pairs it with the right photo. The `_photobridge` after `_edited` is a version suffix those rules allow.
- **Safe writing:** each file is first written to a hidden `.photobridge-partial` folder at its destination. Tedography and SlideScan both ignore folders starting with `.`. The file is then checked and moved into place under its final name. A file is never visible half-written, and if a name is already taken the move fails rather than replacing anything.
- **Record:** every delivery keeps a record (`record.json`). For a slide it goes in `PhotoBridge Masters/Slides/<slide>/`; for a photo, in the photo's master folder. It holds:
  - the original's path and fingerprint, and the prepared source's;
  - each delivered file's path and fingerprint;
  - the session, the Camera Raw settings revision, and the approval code and time.
- **After writing,** each master and record is read back and checked against its fingerprint.
- **No edit, cancellation or failure:** nothing is delivered. The session's record says why. A failure partway through reports exactly which files were written, and leaves them in place.

## Decisions for Ted
| # | Question | Recommendation |
|---|---|---|
| S1 | Keep slide masters in `Hand Edits/<batch>/`, your existing place, instead of PhotoBridge Masters? | Yes. Continue Photoshop Edit and Display History then work as for your own edits. PhotoBridge Masters keeps only each slide's record. |
| S2 | Should PhotoBridge write its final Camera Raw settings into the slide's working sidecar (`work/<slide>.xmp`), so **Reopen RAW in Camera Raw** shows them? | Yes, but only if the sidecar is still exactly as SlideScan prepared it. If anything else changed it, PhotoBridge writes nothing there, reports it, and keeps the settings in the record only. |
| S3 | Start slides with **Prepare RAW for Lightroom** rather than **Edit RAW in Camera Raw**? | Yes. The name is misleading, but it prepares the same files without opening Photoshop. |

## How it will be tested (before Phase 1)
Every destination folder can be redirected. All tests run on disposable folder trees laid out like Tedography's, never on ShMedia's real folders. They will cover:
- approval with a correct, wrong, old and changed code;
- name clashes;
- a delivery interrupted partway, and a missing drive;
- "no edit" and cancellation.

Tedography's Import and Replace are tested for real only in Phase 1, by you.
