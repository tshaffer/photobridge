# Automating Photoshop's Remove Tool (investigation, 2026-12-20)

**Result: yes.** PhotoBridge can drive the Remove Tool in Photoshop 28.1 with native scripting: no mouse, no screen control, in the background. It is now the tool `remove_spots` (last section).

## How it works

Turning on *Allow Tool Recording* in the Actions panel and recording one stroke gives the step "Use remove tool". Underneath it is Photoshop's `toolRecording` command on `removeTool`, with: `useGenerativeAIMode` (auto, on, off), `useGenerativeAIProcessing` (cloud, device), `removalArea`, `sampleAllLayers`, `outputToNewLayer`, and `toolRecordingData`.

`toolRecordingData` is a binary block: an 80-byte header, a 4-byte count and 63 bytes per point (last-point flag at 0, not-first flag at 1, time at 12 and 55 as doubles, x and y at 20 and 24 as floats, big-endian). **x and y are image pixels.** A block generated from scratch is accepted. The brush size is not in the block: it is set separately through the current brush's `masterDiameter`.

## Privacy: the deciding point

| Route | Sent during one removal | Time |
|---|---|---|
| `toolRecording`, generative AI **off** | 3 to 9 KB (also for a 700 px area, and on the real photo) | 0.4 to 1.6 s (7.4 s for 700 px) |
| `toolRecording`, generative AI on (control, synthetic picture) | 4.6 MB | 15 s |
| `removeButton` (works from a selection) | 4.5 MB, **even when told "off" or "device"** | 15 to 17 s |

Traffic was measured per connection for the Photoshop process only. `removeButton` must not be used on Ted's photos. Ted's own Remove Tool is set to "Auto (may use generative AI)", so using it by hand can upload part of the photo. On-device generative AI needs 24 GB of memory; this Mac has 16 GB.

## Tests

Synthetic picture (2400 x 1800, 16-bit) and a disposable copy of IMG_4436 (5712 x 4284, 16-bit, Display P3).

| Requested test | Result |
|---|---|
| Changed coordinates and brush sizes | Pass: brushes of 10, 20, 24, 30, 45 and 80 px at five places; 120 px for the large area (timing and traffic only) |
| Small spots and lens flare | Pass: five synthetic spots; two green flares and a tiny boat in IMG_4436 |
| Several strokes | Pass: one command and one history step ("Remove Tool") each |
| Sample All Layers on a separate layer | Pass: the Background is identical to the bit |
| Zoom and screen position | The cleaned area is the same at 8% to 600%. The fill texture differs slightly with zoom (up to 10 of 255 levels). Identical when repeated at one zoom, so set 100% first. |
| Undo and retry | Pass: undo restores every pixel; a retry is identical |
| Native-resolution before and after | Pass |
| Unrelated pixels and originals | Nothing changed more than 2 px outside the brush; original files unchanged |

## Alternatives tried

- **Stroking a path with the Remove Tool:** refused (`removeTool`), or does nothing (`removeBrushTool`).
- **Scripted mouse, in the background:** Photoshop ignores the drags.
- **Scripted mouse, full screen:** draws a stroke (used once, to record the sample), but takes over the screen and depends on window layout and zoom. Not recommended.

## Limits and risks

- The data format is undocumented. A Photoshop update may change it; a wrong format is refused with "the recording format is incorrect or outdated", without changing the picture. Include it in the tests after each update.
- The command leaves the tool set to "Generative AI off" and changes its brush size. The mode could only be changed by running the command, not set on its own.
- Not tested: people or complex objects, removal across important edges, real blemishes on slides, other Photoshop versions. Non-generative results on hard subjects may be worse.

## The PhotoBridge tool: `remove_spots` (added 2026-12-20, approved by Ted)

One to ten ellipses (percent of the image) per call; each at most 12% wide and high, together at most 3% of the image.

- **Where:** a pixel layer "Retouch", below every adjustment layer and above the photo, reused by later calls. The Background is never changed.
- **Adjustment layers are hidden while the tool samples**, then shown again. Otherwise the repair would be adjusted twice.
- **AI is always off**, with no setting to change it.
- **One undoable step**, under the usual safeguard. The view is set to 100% for the work, then to "Fit on Screen".
- **Checked over the whole picture:** if anything changed more than 3 px outside the spots, nothing visibly changed, or the check failed, the step is undone and reported.
- **Answer:** before and after, side by side, at native resolution, one picture per spot.
- **Refused:** before Photoshop editing starts, with hidden or clipped layers, after unacknowledged changes by hand.
- **Not for scratches on slides** (decision D9: DustMagic). The "short strokes" of the proposal were left out for that reason. Faces, people, complex objects and marks across important edges are left to Ted.

**Tests** (`spots-test.ts`, on disposable copies through the MCP tools): photo 32/32, slide 17/17.

- Three spots in about 11 s including checks and pictures; ten large ones in 21 s (2.7 MB answer).
- Photoshop sent 17 to 18 KB during a call.
- Undo restores every pixel. Repeating a removal gives the same picture: identical on the photo; on the slide, 40 colour values differed by about a hundredth of one level.
- The slide's grain shows no visible smears at three places. They were ordinary areas, not real blemishes.
- **Bug found and fixed:** Photoshop put the new layer above the adjustments, not below them.

**Side effects:** Ted's Remove Tool is left at "Generative AI off" with a different brush size, and the view at Fit on Screen.

**After each Photoshop update:** rerun `npx tsx spots-test.ts photo` and `npx tsx spots-test.ts slide`. They include the traffic measurement.

Code: `experiments/stage-d/remove.ts`, `session.ts` (`removeSpots`), `tools.ts`. Investigation: `remove-lib.mts`, `remove-test.mts`. Files: `~/PhotoBridgeTrials/remove-tool/`.
