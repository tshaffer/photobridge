# Revised plan: Camera Raw and the real editing workflow

December 17, 2026. Replaces Stages C and D in [STATUS.md](STATUS.md). Stage C's safety tests stay.

**Status:** Ted and ChatGPT approved this direction in principle on December 17, with the decisions below. ChatGPT approved the detailed plan, with the amendments now included, later on December 17. No further plan review is needed before Stage C. Nothing has been run.

**Objective:** reduce Ted's manual work in the editing process he already uses. This is not an autonomous restoration system.

## Decisions agreed December 17

1. **Masks:** Photoshop masks by default; Camera Raw AI masks when needed. Compare a Photoshop facial adjustment with the original Facial Skin adjustment, and investigate the Camera Raw Filter on a Smart Object.
2. **Preview speed:** measure the whole adjustment-to-preview cycle. Under 10 seconds is good; under 20 is acceptable. Verify that changed settings are applied, that crop, straighten and masks survive, and that the ARW is never modified.
3. **DustMagic:** support interactive and automatic runs, with **interactive as the default**. PhotoBridge resumes after DustMagic finishes. No further dust or scratch detection work.
4. **Full resolution on the Mac:** ChatGPT receives whole-image previews and native-resolution regions from anywhere in the photo. Verify coordinate mapping, dimensions, bit depth, color profiles, PSD layers and final JPEG quality.
5. **DSC02703 trials use a disposable copy.** The finished `Hand Edits/T002` version is never modified.
6. **Baseline and Stage D targets:** about 20 manual operations and 44 minutes (provisional). Target 7 or fewer operations, under 20 minutes if practical, and quality at least equal to the existing JPEG. Count creative decisions separately from mechanical operations.

**Labels:** *verified* means seen on this Mac; *documented* comes from vendor documentation or script source; *expected* is untested.

## The target

Repeat the DSC02703 session with far fewer manual steps from Ted, and at least the same quality.

## What the DSC02703 session involved

Reconstructed from the files' timestamps, Camera Raw settings and edit history, all read without changes (*verified*).

| Time (Dec 15) | Step | Ted's manual work |
|---|---|---|
| 05:08 | Tedography **Edit RAW in Camera Raw**. SlideScan copied the ARW to `Hand Edits/T002/work/` and wrote a sidecar with its crop and a −5.09° straighten | 1 click |
| 05:08–05:35 | Camera Raw: temperature 4500, tint +25, highlights −60, shadows +40. An AI **Facial Skin** mask with exposure +0.075 and shadows +0.2. Then **Open** into Photoshop | About 10 adjustments, plus any trial and error |
| 05:35–05:44 | Photoshop: 16-bit Display P3, 3150 × 4678. DustMagic via its Photoshop script (**File > Automate > DustMagic Batch**), returning a "DustMagic Cleaned" layer | About 3 |
| 05:44–05:50 | PSD saved in `Hand Edits/T002/` | About 2 |
| 05:52 | JPEG export: 3150 × 4678, sRGB, 9.2 MB | About 3 |
| Later | Tedography **Use Finished Edit as Display…** and **Replace** | 2 |

**Baseline (provisional, agreed):** about 44 minutes and about 20 manual operations, not counting trial and error.

**Notes**

- The saved PSD has a single layer, "DustMagic Cleaned". The PSD in `~/Pictures` is a copy from December 17.
- The adjustments were global sliders, a crop and straighten, and one AI face mask. There was no Photoshop retouching beyond DustMagic.

## Can PhotoBridge control Camera Raw?

**Camera Raw has no programming interface.** No supported way exists to drive its window from another program, and while the window is open, Photoshop accepts no scripts. So PhotoBridge would **never operate the Camera Raw window**. It would work through the two things Camera Raw does expose.

### 1. The settings sidecar (`.xmp`)

Camera Raw reads its settings from the `.xmp` file beside the ARW, and writes them back there.

- **Already proven:** SlideScan writes the crop and straighten this way, and Camera Raw applied them for DSC02703 (*verified*).
- **Global settings:** exposure, contrast, highlights, shadows, whites, blacks, temperature and tint are plain values in the sidecar. PhotoBridge can read, change, reset and keep a history of them (*expected*; that Camera Raw renders them is test R1).
- **Crop, straighten and rotation** use the same fields SlideScan already writes.

### 2. Opening the ARW in Photoshop from a script

A script tells Photoshop to open the working ARW with dialogs off. Camera Raw should then apply the sidecar without showing its window, producing a normal Photoshop document (*expected*).

From that document, PhotoBridge can:

- make previews: a whole-image view of about 2,000 px, and full-size detail regions;
- save a 16-bit TIFF;
- continue in Photoshop.

Each preview would mean opening the raw file again, so speed matters (test R2).

### Masks: the main obstacle

The DSC02703 face mask is an **AI mask**. The sidecar holds only its name, its adjustments and a fingerprint. The mask itself is a picture that Camera Raw computed and stored in a separate `.acr` file beside the sidecar (*verified*: the `.acr` begins with the mask's fingerprint).

So PhotoBridge:

- **can change the settings of an AI mask that already exists** (*expected*, test R3);
- **probably can't create a new AI mask**, because only Camera Raw can compute one (*expected*, test R3);
- can likely describe simple shapes (gradient, radial, brush) in the sidecar, but the format isn't publicly documented (test R3).

**Three ways to handle masks**

1. **Ted makes the AI mask in Camera Raw**, one or two clicks. PhotoBridge then tunes its strength. This is the smallest change from today.
2. **Mask in Photoshop instead.** Photoshop can make subject, face and skin-tone selections from a script (*expected*, test R4). PhotoBridge would then add an adjustment layer with that mask, and the PSD keeps it as a separate, editable layer.
3. **A shape mask in the sidecar.** Not suitable for faces.

**Agreed:** 2 by default, and 1 when needed.

### The Camera Raw Filter on a Smart Object

ChatGPT asked whether this offers a better route. What's known (*documented* unless marked):

- In Photoshop, the Camera Raw Filter can be applied to a Smart Object layer. It stays re-editable, and Photoshop records its settings with the layer.
- A script can run the filter with a settings descriptor and dialogs off (*expected*; recorded actions replay it this way). That would let PhotoBridge apply or change global settings **inside the PSD**, without reopening the ARW.
- It works on already-rendered pixels, not the raw data. White balance and highlight recovery are therefore weaker than in the raw conversion (*documented*). So it suits final touches, not the main raw adjustment.
- An ARW opened **as** a Smart Object keeps the raw data, but changing its settings appears to need the Camera Raw window (*expected*).
- AI masks in the filter still need the Camera Raw window to create.

Test R3b settles which of these work from a script.

### Other limits

- **Workflow settings:** bit depth, color space and image size for raw files come from Camera Raw's own preferences. A script may not be able to choose them each time (*expected*, test R1). Ted's are 16-bit Display P3.
- **Ted's own Camera Raw window:** while it's open, PhotoBridge must wait, as the existing E5 test plans. If Ted changes settings there, the sidecar changes. PhotoBridge detects this by checking the file's fingerprint, and never overwrites Ted's changes.
- **Lightroom Classic** has a documented programming interface for development settings and export. It uses the same engine, but it isn't part of Ted's workflow, so it's only a fallback.

## DustMagic: better than expected

DustMagic 1.5.1 installs a Photoshop script, **DustMagic Batch**. That script declares a fixed event ID and its settings (*verified* in the script's source):

- mode: automatic, which runs without DustMagic's window, or interactive;
- images, profile and resolution;
- output: a new layer or flattened.

So PhotoBridge can likely start DustMagic from a script with set choices, wait for it, and get the cleaned image back as a new layer (*expected*, test R5). **Interactive is the default**: DustMagic's window opens for Ted, and PhotoBridge resumes when Ted finishes. Either way, PhotoBridge never removes dust itself.

## Files

**Locations**

- **Originals are never written.** PhotoBridge uses SlideScan's working copy, or its own copy on the internal drive for trials.
- Sidecar changes go only beside that working copy.

**Checks after every save:** width and height, bit depth, color profile, layer count and file fingerprint, using exiftool and sharp (*expected*, test R6).

**Mapping previews to the full image:** after Camera Raw renders, crop and straighten are already applied, so preview positions map to the Photoshop document by simple scaling. ChatGPT can ask for a native-resolution region anywhere in the photo. A test document with markers proves the mapping (test R7).

**Full resolution stays on the Mac.** Only previews and regions sent to ChatGPT are reduced or cut out. Every edit applies to the full-size document or the sidecar.

**Image sizes:** whole-image previews of about 2,000 px, and regions of 1,000–1,500 px. Each response stays under 3 MiB, per Stage B.

## Revised experiment sequence

### Stage C: Camera Raw, Photoshop and DustMagic on copies

Claude Code runs the tests. Ted is at the Mac for R4's comparison, R5 and E5.

**Before Stage C starts**

- Ted resolves the open Photoshop documents. PhotoBridge never saves, discards or closes Ted's documents.
- **Test folder:** a new folder on the internal drive, `~/PhotoBridgeTrials/stage-c/`. Claude Code **copies** into it the DSC02703 ARW, its `.xmp` and `.acr` from `Hand Edits/T002/work/`, and the December 15 JPEG for reference. The originals are only read.
- **Fingerprints first:** SHA-256 of every original and every copy, recorded before any test. Each test ends by checking them again.
- **Stop immediately** on any unexpected change to original files, Ted's documents or image integrity. Keep all files, and report exactly which steps completed.
- **Record and continue:** an unsupported capability or a performance limit is recorded as a result, and independent tests continue where that is safe.
- No new software is installed. Scripts run through Photoshop's existing scripting, with the Automation permission it already has.

**Safety (from the old Stage C):** app identification, performance, timeout recovery, busy states including Ted's open Camera Raw window (E5), and protection of Ted's open documents.

#### R1. Camera Raw settings applied without its window

**Steps**

1. Open the test ARW with dialogs off. Record the document's width, height, bit depth and color profile.
2. Compare a downsized render with the December 15 PSD (*see note*).
3. In the sidecar, change each of the eight global settings in turn, one at a time: exposure, contrast, highlights, shadows, whites, blacks, temperature and tint. Open again after each change.
4. **Change geometry, not just preserve it:** rotate 90°, change the straighten angle, and change the crop. Open again after each change and check the size and orientation.
5. Then reset to the original sidecar and open again.

**Passes when**

- No Camera Raw window appears.
- The document is 3150 × 4678, 16-bit, Display P3, matching Ted's workflow settings. If the workflow settings can't be chosen per open, the report says so.
- Each of the eight settings moves the image in the expected direction (for example, mean brightness rises with exposure, the blue–yellow balance shifts with temperature), and the reset returns the original pixels within a small tolerance.
- Rotation, straighten and crop changes give the expected dimensions and orientation, and the crop lands on the expected area.
- The settings embedded in the opened document match the sidecar.
- Crop, straighten and the Facial Skin mask fields are byte-identical in the sidecar before and after; the `.acr` file is unchanged; the ARW's fingerprint and date are unchanged.

*Note:* the December 15 PSD already has DustMagic applied, so the comparison is approximate. It confirms the same crop, straighten, size and overall color, not identical pixels.

#### R2. The adjustment-to-preview cycle

**Steps:** 10 cycles of: write a changed sidecar → open with dialogs off → whole-image preview of about 2,000 px plus one native-resolution region → encode both as JPEG → close without saving.

**Measures:** each stage's time and the total, from sidecar write to the preview being ready to send, on the Mac. The end-to-end time until ChatGPT has received the preview is measured in Stage D. Median and slowest are reported. Also: memory use, and whether Ted's other documents stay untouched.

**Passes when**

- Median total is under 20 seconds (acceptable); under 10 is good.
- Every cycle's preview reflects that cycle's settings.
- The ARW, `.acr` and unrelated sidecar fields stay unchanged.

If cycles are too slow, R2 also measures two faster variants: keeping a downsized working document for previews only, and the Camera Raw Filter route from R3b.

#### R3. Camera Raw masks

**R3a. Existing AI mask:** change the Facial Skin mask's exposure and shadows in the sidecar, then open.

- Passes when the change shows only within the face, and the mask's fingerprint and `.acr` stay unchanged.

**R3b. Camera Raw Filter on a Smart Object:** in a test document, convert a layer to a Smart Object and run the Camera Raw Filter from a script with settings and dialogs off. Then change the settings and run it again. Also try opening the ARW as a Smart Object and changing its settings from a script.

- Answers whether each works without the Camera Raw window, how long it takes, and whether the PSD keeps it re-editable.

**R3c. Limits:** confirm that a new AI mask can't be created from the sidecar. Try one simple radial mask in the sidecar.

- Answers which works. No pass or fail.

#### R4. Photoshop masks, compared with the original face adjustment

**Steps**

1. On a copy opened without the Facial Skin mask's effect, make a face or skin selection from a script (subject selection, then a skin-tone range or face-aware selection).
2. Add a Curves or Levels adjustment layer through that mask, tuned to match the original's lift (exposure +0.075, shadows +0.2) as closely as possible.
3. Save a layered PSD.

**Compare** against the same copy rendered with the original Camera Raw Facial Skin mask:

- **Mask coverage:** an overlay showing where each mask applies, at whole-image and native face resolution.
- **Result:** mean color and brightness inside the face, and the difference in the surrounding area.
- **Ted's judgment:** both face regions side by side, labeled A and B at random.

**Passes when** the selection covers the face and skin without spilling noticeably onto hair, clothing or background, the adjustment layer stays editable in the PSD, and Ted rates the Photoshop version as good as the original or names what's missing.

#### R5. DustMagic handoff

**Steps**

1. **Interactive (default):** start DustMagic from a script on a copy. DustMagic's window opens; Ted cleans and accepts.
2. **Automatic:** same, with automatic mode and the output set to a new layer.
3. **Cancel:** Ted cancels the interactive run once.

**Passes when**

- PhotoBridge waits while DustMagic runs, then resumes on its own.
- The "DustMagic Cleaned" layer is present, the same size, bit depth and profile as the document, and the original layer is kept.
- A cancel or error leaves the document as it was and is reported, not treated as success.
- Times are recorded.

#### R6. Output files

**Steps:** from the R5 document, save:

- a layered 16-bit PSD;
- a 16-bit TIFF for DustMagic handoff, with the same pixels;
- a full-size sRGB JPEG at the quality Ted used on December 15.

**Passes when**

- Each file is re-opened and checked: width and height, bit depth, layer names and count (PSD), with exiftool and sharp.
- **Embedded color profiles** are present and correct: Display P3 in the PSD and TIFF, sRGB in the JPEG.
- **TIFF fidelity:** the TIFF's pixels equal the Photoshop composite, compared over the whole image and in several native regions, including fine detail.
- **Previews change nothing:** the working document's size, bit depth, profile and pixel fingerprint are the same before and after generating previews.
- **Full resolution throughout:** the JPEG is 3150 × 4678, and a native region of the JPEG matches the same region of the PSD (allowing for the sRGB conversion and JPEG compression), so nothing was scaled down along the way.
- **JPEG quality:** the December 15 quality setting is unknown. Its compression tables and file size are examined, and the new JPEG aims for comparable quality. The exact Photoshop setting may not be recoverable.
- Temporary files are removed, and nothing outside the test folder changed.

#### R7. Mapping previews to full-size regions

**Steps**

1. Make a 16-bit test document the size of DSC02703, with numbered markers at known pixel positions: corners, center, edges and random points.
2. From the whole-image preview, request native-resolution regions around 10 markers, including ones at the edges and corners. Use the same procedure on the cropped and straightened DSC02703 render with a few named features.

**Passes when**

- Each requested region contains its marker at the expected position, within 1 px. This tests the arithmetic of converting coordinates.
- ChatGPT's own accuracy in choosing a region by eye is a separate question, tested in Stage D.
- Regions at edges are clipped correctly, not shifted.
- Regions are full resolution, not enlarged previews: one image pixel per output pixel.
- Each response stays under 3 MiB.

### Stage D: repeat real sessions with ChatGPT

ChatGPT approved Stage D on December 17, with the requirements below. It may start once the experimental service is built and the delayed-command safeguard has been tested.

**D1, DSC02703:** on a fresh disposable copy, with ChatGPT through the tunnel and local sign-in. DSC02703 isn't a fully blind test, because ChatGPT knows Ted's December 15 values. Later sessions include at least one slide that hasn't been edited before.

#### Requirements agreed for Stage D

**Delayed-command safety.** Every Photoshop edit carries:

- the target document's identity (its Photoshop ID and file path);
- the document state PhotoBridge expects (the name of its current history step);
- an expiry time;
- a unique operation ID, which names the single history step the edit creates.

Photoshop checks identity, state and expiry immediately before changing anything. Only one edit may be outstanding. After a timeout, editing is blocked until PhotoBridge establishes whether the edit ran. Each edit is verified afterwards by a separate read.

**Editing approach**

- Global adjustments, crop, rotation and straightening go through the RAW sidecar.
- Face adjustments use Photoshop masks, limited to ellipses ChatGPT places on the faces. The mask is shown as an overlay and refined before any adjustment is applied.
- Ted creates Camera Raw AI masks by hand, only when needed.
- DustMagic uses PhotoBridge's own interactive handoff by default.
- No more dust detection or artificial-defect tests.

**Rules, with ChatGPT's clarifications**

- Check the `.acr` file's integrity whenever an active AI mask depends on it.
- Keep saved selections and alpha channels out of previews and delivered exports. Keep useful masks and channels in the working PSD.
- Moving from RAW development to Photoshop editing is an explicit step. Re-rendering the ARW must never silently discard DustMagic or Photoshop work.

**The experimental service:** narrowly scoped photographic tools rather than general scripting:

- session status;
- reading, changing and resetting RAW settings;
- geometry;
- whole-image previews, native-resolution regions and before-and-after views;
- the transition to Photoshop;
- masks with overlays and refinement, and local adjustments;
- the DustMagic handoff;
- undo, save and export, and file verification.

**Also measured:** end-to-end preview time, manual operations, elapsed time, tool calls and adjustment iterations.

**Starting point:** the original ARW with SlideScan's initial settings only (orientation, crop and straightening), not Ted's December 15 adjustments or the Facial Skin mask. ChatGPT decides the adjustments independently, and the reference JPEG isn't supplied during editing.

**During the session**

- The December 15 JPEG is not shown to ChatGPT until the new edit is finished.
- ChatGPT gets intermediate before-and-after views to judge its own progress.
- **Region selection:** ChatGPT picks an approximate region from a whole-image preview, gets native-resolution detail, and refines the selection. The report records how close its first choice was.
- **End-to-end timing:** from ChatGPT's adjustment request to ChatGPT receiving the new preview.

**Ted's expected operations (target 7 or fewer)**

1. Start the session.
2. Approve the global adjustment, or ask for changes (creative).
3. Approve the face adjustment (creative).
4. Clean and accept in DustMagic's window.
5. Approve the final result (creative).
6. Tedography **Use Finished Edit as Display…**
7. **Replace**.

**Counting rules**

- **Creative decision:** Ted judges a photographic result, such as "warmer" or "approved". Counted, but expected to stay.
- **Mechanical operation:** a click, menu, dialog, save, export or file action that doesn't involve judgment. These are what PhotoBridge should remove.
- Each request to ChatGPT counts as one creative decision, however many changes it leads to.
- Elapsed time runs from starting the session to the JPEG being ready for Tedography.

**Quality:** Ted compares the new JPEG with the December 15 JPEG blind, whole image and native regions, labeled A and B at random.

**Passes when** Ted's operations are 7 or fewer, the time is under 20 minutes if practical, and Ted rates the quality at least equal.

**D2:** repeat with two to four more slides needing different work, such as faces, landscapes, deep shadows and color casts.

**Restore test:** stays in the production pilot, as agreed.

### Dropped or deferred

| Item | Status |
|---|---|
| Automatic dust and scratch detection | Dropped |
| Identifying what caused a defect | Dropped |
| Artificial-defect tests | Dropped |
| Detecting editing artifacts | Deferred |
| Before-and-after comparison | Kept, as Ted's side-by-side judgment |

## Decided

1. The test folder `~/PhotoBridgeTrials/stage-c/`, approved. Stage D uses `~/PhotoBridgeTrials/stage-d/`.
