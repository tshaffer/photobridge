# PhotoBridge: Design Review

**Date:** December 17, 2026
**From:** Claude Code
**For:** Ted and ChatGPT
**Reviews:** `PHOTOBRIDGE_PROJECT_INITIATION.md` (December 17, 2026), called "the proposal" below
**Status:** Review only. Nothing has been implemented.

Evidence labels:

- **Verified:** I read it in code, files or installed software.
- **Documented:** a vendor's documentation says so; not tested here.
- **Assumption:** my judgment or general knowledge; needs a test before we rely on it.

---

## 1. Executive assessment

**PhotoBridge is feasible, and the first usable release can be smaller than proposed.** The prototype proved the hard part, a closed editing loop between ChatGPT and Photoshop. SlideScan and Tedography already provide the slide preparation, JPEG checks, replacement and recovery that PhotoBridge would otherwise need.

**Recommended first release:** ChatGPT resumes a slide's existing layered PSD, adjusts tone and color on PhotoBridge's own layers, inspects the result at full resolution, and can return to any earlier step. With Ted's approval it saves the PSD and exports a JPEG that passes SlideScan's checks. Ted then uses **Use Finished Edit as Display…** as he does today. Neither SlideScan nor Tedography needs a code change.

Five findings change the plan:

1. **The slide workflow changed on December 14.** DustMagic now runs *before* the layered PSD exists. PhotoBridge can start after DustMagic, so the first release doesn't need a DustMagic handoff.
2. **Slides from `raw-edit` already have the right rotation, straightening and crop.** The first release needs no geometry tools, and offering them for slides would risk applying the correction twice.
3. **The test document, `DSC02705.psd`, isn't in the slide workflow.** It's in `~/Pictures`, and the slide has no working RAW and no copy in Tedography's library. It can't be the acceptance slide as it stands.
4. **A file name is not a safe identity.** There are two different `DSC02703.psd` files on this Mac now, and the prototype's check would accept either.
5. **UXP isn't needed for the first release.** One full-resolution export per edit step can supply previews, regions, comparisons and histograms.

**Main blocker for production:** nothing currently identifies who is calling PhotoBridge (section 5).

---

## 2. Findings from the code and files

### 2.1 Prototype (`~/src/photobridge-poc/server.py`, 368 lines)

| # | Finding | Evidence | Consequence |
|---|---|---|---|
| P1 | Identity is the document's base name, fixed in the code. `photoshop_document_info` has no check at all. | Lines 42, 80, 116, 151, 192, 242, 346 | Verified risk: `~/Pictures/DSC02703.psd` (163,178,500 bytes) and `Hand Edits/T002/DSC02703.psd` (163,178,522 bytes) are different files with the same name. |
| P2 | Crop uses Photoshop's `width` and `height`, which are returned in the current ruler units. | Lines 196–204; Photoshop's scripting dictionary, `ruler units` | If the rulers are set to inches, the rounded bounds would be wrong. Units must be set to pixels and then restored. |
| P3 | A timeout stops `osascript`, not necessarily Photoshop. | `subprocess.run(timeout=…)` throughout | Assumption: Photoshop may finish an edit that was reported as failed. Retrying `rotate_180` or `straighten` would then apply it twice. |
| P4 | Previews stay in the document's own color profile. | The leftover `/tmp/photobridge-preview-test.jpg` is Display P3 | ChatGPT may have judged color from an image it interpreted incorrectly. Previews should be converted to sRGB. |
| P5 | Replacing Curves deletes the old layer, found by name, and searches only top-level layers. | Lines 246–331 | Loses masks, opacity and position, as the proposal suspected. It also misses a layer inside a group. |
| P6 | The new Curves layer goes wherever the current selection puts it. | Line 319; no layer is selected first | The result depends on what Ted last clicked. |
| P7 | No locking, revision numbers or tool annotations. The tunnel client allows 10 concurrent requests by default. | `server.py`; `tunnel-client run --help` | Two edits could overlap. |
| P8 | No Git repository, dependency list or tests. | Folder listing | Expected for a proof of concept. Keep it unchanged as a reference. |

`photoshop_create_test_layer` is also still exposed to ChatGPT. It shouldn't carry over.

### 2.2 Slide workflow: what the proposal has out of date

| Proposal says | Current state |
|---|---|
| Original scans are in `/Volumes/ShMedia/Tedography/Slide Scans/` | They're in `/Volumes/ShMedia/Tedography/Slides/Scans` (`slidescan.config.json`). The old folder no longer exists on that drive. |
| DustMagic happens partway through PhotoBridge editing (§7, steps 6–7) | The order is now Camera Raw → temporary TIFF in `Slides/DustMagic Temp/` → DustMagic → **PSD made from the cleaned TIFF** → retouching on layers → JPEG. Proven on DSC02591 on December 14. |
| Canonical sources are the SlideScan documents | The current procedure is Tedography's Help topic, `packages/shared/src/help/topics/editingScannedSlides.ts`. SlideScan's workflow guide and `PROPOSED_INTEGRATED_EDITING.md` describe an older order. |
| Integrated open, replace and restore actions are partly untested | `display-update` has since registered DSC02588, DSC02589, DSC02591 and DSC02703 (December 13–15). I can't tell from the records whether Ted used the Tedography button or the command line. **Please confirm.** I found no evidence of a real Restore. |
| Working files are ARW, XMP and PSD | There may also be an `.acr` file, holding Camera Raw's AI mask data. It must be kept with the `.xmp` (SlideScan commit `0f86d7a`). |

### 2.3 SlideScan and Tedography rules PhotoBridge must follow

All verified in code.

- **JPEG location and name.** SlideScan offers only JPEGs that start with the slide's stem and sit directly in `Hand Edits/<batch>/` or its `work/` folder. The newest is suggested (`displayUpdate.ts`, `jpegCandidates`). **PhotoBridge must never put a preview or test JPEG there.**
- **Working files are found automatically.** Any PSD, TIFF, ARW, XMP, ACR or DNG starting with the stem, anywhere under the batch folder, is recorded unless its folder name starts with `.` or `_` (`findWorkingFiles`). **Checkpoints must be stored elsewhere.**
- **JPEG checks** (`inspect`, `compareWithRender`):
  - decodes completely, with a long side of at least 1,000 pixels
  - EXIF orientation 1 or absent
  - sRGB; a missing profile passes with only a warning, so PhotoBridge must be stricter
  - no larger than SlideScan's render in either direction
  - similarity to the render of at least 0.85
- **A registered JPEG must never be saved over.** Its SHA-256 is recorded.
- **Save the PSD before Ted replaces the display.** A working file changed after registration shows as **Edit in progress**.
- **Tedography protects identity.** It accepts only an asset ID, checks that the manifest is for exactly that photo and JPEG, then reads the photo back (`editService.ts`, `importAndVerify`). PhotoBridge shouldn't duplicate any of this.

### 2.4 The current test documents

| | DSC02703 | DSC02705 |
|---|---|---|
| Working RAW and sidecar | Yes, `Hand Edits/T002/work/` | None |
| PSD in Hand Edits | Yes | No, only `~/Pictures/DSC02705.psd` |
| ARW in Tedography's library | Yes | No |
| Registered finished JPEG | `DSC02703-Export.jpg`, 3150 × 4678 | None |

**DSC02703 suits the first round trip.** DSC02705 remains a good test of shadows and faces, but it would first need to be staged, imported and prepared with **Edit RAW**. Its current geometry was redone by hand from the uncorrected frame.

### 2.5 Storage

ShMedia is an **exFAT** drive (verified). It has no journaling and no Unix permissions. Publishing a file safely therefore means: write to a temporary name, flush, reopen and check it, then rename only if the final name is still unused. Session data and checkpoints should live on the Mac's internal drive.

---

## 3. Recommended architecture

```
ChatGPT ── OpenAI tunnel ── PhotoBridge service (local)
                              ├─ session + journal      (internal drive)
                              ├─ Photoshop adapter      (AppleScript → fixed ExtendScript)
                              ├─ image analysis         (from one full-resolution export)
                              └─ slide adapter          (SlideScan CLI, --check --json only)
Ted ── local approval (start session, save and export)
Ted ── Tedography: Use Finished Edit as Display…        (unchanged)
```

### 3.1 Describe the whole edit, not each step

This is my most important design recommendation. ChatGPT sends the **complete set of PhotoBridge adjustments** it wants, called a *recipe*, along with the revision it's based on. PhotoBridge rebuilds its own layer group to match.

- **Rollback:** going back to revision 4 means rebuilding recipe 4. It doesn't depend on Photoshop's History and works after a restart.
- **Safe retries:** sending the same recipe twice gives the same result.
- **Ted's layers stay untouched:** PhotoBridge changes only its own group, identified by layer ID and a stored marker.
- **Recovery after a timeout:** the revision is written into the group's name, so PhotoBridge can read what actually happened.
- **Ted's changes are noticed:** if he edits a PhotoBridge layer, the settings no longer match the journal. PhotoBridge stops and asks instead of overwriting.

This covers adjustment layers and simple masks. It doesn't cover changes to pixels, such as rotation or healing; those need a saved checkpoint first.

### 3.2 Tools

About nine, instead of one per Photoshop command:

| Tool | Changes anything? |
|---|---|
| `get_status` | No |
| `attach_session` | Session record only |
| `get_view` (whole image or region; current, baseline or any revision) | No |
| `measure` (histogram, clipping, region statistics) | No |
| `apply_recipe` (recipe, expected revision) | PhotoBridge's layer group |
| `revert_to` (revision) | PhotoBridge's layer group |
| `request_save` (PSD) | Yes, after local approval |
| `request_export` (JPEG) | New file, after local approval |
| `end_session` | Session record only |

There is no tool for arbitrary scripts, paths or shell commands.

### 3.3 Previews and measurements

For each revision, export one flattened full-resolution copy to the session folder and take everything from it: the overall preview, native-resolution regions, matched before/after pairs and histograms. Coordinates are document pixels. Every reply states the revision, region, scale and whether the pixels are native.

The tunnel allows **10 MiB per message and 120 seconds per request, including queue time** (Documented). Regions fit easily. The prototype's full-size JPEG was 3.4 MB, so even that might fit, but whether ChatGPT looks at such an image without shrinking it is unknown. **Regions of about 1,000–1,500 pixels are the safer choice.**

Measurements are optional and can be turned off. Identity, file and export checks can't.

### 3.4 AppleScript and ExtendScript, or UXP

| | AppleScript + ExtendScript | UXP plugin |
|---|---|---|
| Already working here | Yes | No |
| Adjustment layers | Yes | Yes |
| Native-resolution regions | Through an export | Directly (`getPixels`; Documented) |
| Automatic undo of a failed edit | Must be written by us | Built in (`suspendHistory`; Documented) |
| Extra parts | None | A plugin, broad file access, and a local connection to secure |

**Recommendation: ExtendScript now.** Reconsider UXP only if exports are too slow or failed edits can't be undone reliably. Adobe's pages don't say whether a plugin can connect to localhost without special setup, and I found no documented way for one to accept connections. One UXP bug report also describes `getPixels` returning the wrong area in version 27.3.1; the installed version is 28.0.1.

### 3.5 Python or TypeScript

Both can work. **I lean toward TypeScript,** because SlideScan and Tedography are both TypeScript, already use `sharp` for image work, and have tested path and color-profile code to borrow. Most of the prototype's value is in its ExtendScript, which moves over unchanged.

The case for Python is that it's proven through the tunnel with ChatGPT. If a short test of the TypeScript MCP library fails, stay with Python. Either way, pin the versions.

### 3.6 Adjustments in the first release

- **Include:** Curves (combined and per channel), Levels, Hue/Saturation, Color Balance, and opacity.
- **Add next:** gradient and soft-edged shape masks.
- **Leave out:** Shadows/Highlights, which isn't an adjustment layer. Curves with a mask covers much of the need.
- **Leave to Camera Raw:** white balance and highlight recovery, where the RAW data is available.

A later option worth testing is PhotoBridge proposing Camera Raw settings through the working `.xmp`. Those settings are plain text, so this may be simpler than automating the Camera Raw window.

---

## 4. Handoff contract for Option A

### 4.1 Starting

1. Ted prepares the slide as he does today, through DustMagic and saving the PSD in `Hand Edits/<batch>/`. For an existing edit, he clicks **Continue Photoshop Edit**.
2. Ted starts a PhotoBridge session on the Mac, naming the slide, for example `T002/DSC02703`.
3. PhotoBridge runs `display-update T002/DSC02703 --check --json`. This returns the capture ID, the render, the current display and the slide's working files, so Tedography doesn't need to pass anything.
4. PhotoBridge reads the open document's **full path** and continues only if it is one of that slide's PSDs.
5. It records the path, Photoshop's document ID, file hash, dimensions, bit depth, profile and layer list, then copies the saved PSD as the starting checkpoint.

**Caution:** `--check` makes no registration, but SlideScan still opens its real database in write mode and would apply any pending database upgrade (`db.ts`, `openDb`). That's the same thing Tedography does now. PhotoBridge should call only `--check`, never the registering form.

**Stop and ask if:** the document has unsaved changes at the start, its path isn't in the slide's list, or the document or file changes unexpectedly during the session.

For an ordinary photo, Ted chooses the file locally and there is no SlideScan step.

### 4.2 Who owns which files

| Files | Owner | PhotoBridge may |
|---|---|---|
| `Slides/Scans`, `Library`, `Processed`, `Cleaned` | SlideScan and Tedography | Read the render through the slide adapter; never write |
| Working ARW, `.xmp`, `.acr` | Ted and Camera Raw | Not touch |
| Master PSD | Ted | Save after approval, with a checkpoint first |
| Finished JPEG in `Hand Edits/<batch>/` | Created by PhotoBridge, then kept as history | Create under a new name; never overwrite or delete |
| `~/Library/Application Support/PhotoBridge/sessions/<id>/` | PhotoBridge | Everything; it deletes only files listed in its own journal |

### 4.3 Saving and exporting

1. ChatGPT asks to finish. **A dialog on the Mac** shows Ted the slide, revision and proposed file name. ChatGPT can't approve this itself.
2. Save the PSD, reopen a copy and confirm that its layers and size are right.
3. From a merged duplicate, convert to sRGB (Relative Colorimetric, Black Point Compensation) and export at quality 12 with the profile embedded. The wide-gamut PSD is never converted.
4. Use a new name, such as `DSC02703-PhotoBridge-v1.jpg`.
5. Check the file, then run `display-update <slide> <jpeg> --check --json`. Report success only if SlideScan's checks pass. PhotoBridge never uses `--allow-mismatch`.
6. Report the file name, SHA-256, checks and a suggested note. Tedography requires a note when replacing an earlier edit.

### 4.4 Accepting

Ted opens **Use Finished Edit as Display…**, confirms the JPEG, pastes the note and clicks **Replace**. PhotoBridge has no access to this step. Display History, Retry Import and Restore work as they do now.

### 4.5 DustMagic

- **Before the PSD (normal case):** outside PhotoBridge, using the current Help steps.
- **Dust noticed later:** PhotoBridge points out the area and Ted heals it on his own layer. The session then records the change and continues.
- **A full second pass:** a later release. Replacing the cleaned base layer affects every retouching layer above it.

---

## 5. Security

### 5.1 The gap

The tunnel key authenticates **the tunnel program on this Mac to OpenAI**. OpenAI's documentation limits use of a tunnel to associated organizations and workspaces, and doesn't say that it identifies the person calling. PhotoBridge itself currently accepts every request it receives.

I also found no documented OAuth support for the prototype's current connection type (stdio). OAuth is documented for an HTTP server.

### 5.2 Threats and controls

| Threat | Control |
|---|---|
| Someone else in the workspace, or someone using Ted's ChatGPT account, calls PhotoBridge | OAuth limited to Ted's identity; sessions that start only on the Mac and expire |
| Instructions hidden in a photo, metadata or layer name | Treat as data; no script, shell or path tools; fixed limits on every value |
| Wrong document edited | Full path and document ID checked inside the same script that makes the change |
| Files outside the session | Paths chosen locally, resolved and checked, with symbolic links refused |
| ChatGPT claims an approval Ted didn't give | Local dialog for every save and export |
| Repeated or overlapping requests | One edit at a time; expected revision required |
| Key exposed | Load it from 1Password at start instead of exporting it into a shell; rotate before its 30-day expiry; never log it |
| Private images sent unnecessarily | Send only requested views with metadata removed. These images do go to OpenAI. |

### 5.3 Recommendation

- **From the first live edit:** local session start, automatic expiry, and a stop command that works without ChatGPT. This is useful even if sign-in fails.
- **Before production use:** PhotoBridge over local HTTP with OAuth, using a hosted sign-in provider rather than one we write. PhotoBridge checks the signature, issuer, audience, expiry, scope and that the user is Ted, on every request.

**If OAuth doesn't work through the tunnel,** the fallback is a workspace containing only Ted, plus the local controls. That would be a risk for Ted to accept explicitly, not an equivalent.

ChatGPT's own confirmation prompts are a convenience. OpenAI says tool annotations don't replace checks in the server.

### 5.4 Experiments needed

Each uses disposable files and needs Ted's approval.

| # | Question | Decides |
|---|---|---|
| E1 | Does OAuth work from ChatGPT through the tunnel to a local HTTP server? | Production security |
| E2 | Does ChatGPT see fine detail in a native region, using a test chart with known small text? | Region size |
| E3 | How long does a full-resolution export take for a 160–315 MB PSD on this 16 GB Mac? | ExtendScript or UXP |
| E4 | After a forced timeout or error, can PhotoBridge determine the state and undo a partial edit? | Recovery design |
| E5 | What happens when Photoshop has a dialog or Camera Raw open? | "Photoshop busy" handling |
| E6 | Do both Photoshop versions stay distinguishable when both are running? | Identity checks |
| E7 | Does the tunnel program pass its API key on to the PhotoBridge process? | Secret handling |

---

## 6. Revised plan

| Phase | Scope | Done when |
|---|---|---|
| **1. Experiments** | E1–E7 | Each has a written answer; language and security approach are settled |
| **2. Safe inspection** | Repository, sessions, local start and stop, identity checks, views, measurements | Wrong, duplicate, moved and switched documents are all refused; regions match Photoshop's pixels; documents are unchanged |
| **3. Reversible editing** | Recipes, revisions, return to any step, recovery after a restart | Ted's layers are identical after edit and rollback; repeated requests and forced failures leave a known state |
| **4. Save and export** | Local approval, checkpoints, sRGB JPEG, SlideScan check | A DSC02703 copy passes SlideScan's checks; a failed export is never reported as finished |
| **5. Pilot, the first release** | Production sign-in; real slides and Tedography replacement | Conditions below |
| **6. Next** | Simple masks, then geometry for ordinary photos | Based on pilot results |
| **Later** | DustMagic handoff, Camera Raw settings, a Tedography button, batches, other apps | Only when the pilot shows a need |

Phases 2–4 use disposable copies. Each phase depends on the one before it.

**Pilot conditions:**

- Three to five varied slides, including one that needs no edit.
- Sign-in working, or Ted's written acceptance of the fallback.
- Master ARW hashes unchanged, with the same Tedography photo, albums and dates.
- At least one real **Restore** of an earlier display.
- Ted approves each picture by eye.

**Changes to the proposal's acceptance tests:**

- Move DustMagic and geometry tests to the phases that add them.
- Add: rulers set to inches, a Display P3 document, Photoshop busy, ShMedia disconnected during a save, and Ted editing a PhotoBridge layer.

---

## 7. Risks, decisions and proposed changes

### 7.1 Main risks

1. **ChatGPT may not see enough detail** to judge faces and grain, even with native regions. E2 tests this, and Ted's final look remains essential.
2. **Photoshop scripting can stall** behind dialogs or long operations. PhotoBridge must report "unknown" and then check, never guess.
3. **Over-editing.** The third curve in the prototype showed this. Limit the number of iterations and always compare with the baseline, not only the previous step.
4. **Disk space.** Checkpoints are 160–315 MB each, so keep a small fixed number per session.
5. **Outside changes.** OpenAI and Adobe can change the tunnel, ChatGPT's image handling or Photoshop scripting.

### 7.2 Decisions for Ted

| # | Decision | My recommendation |
|---|---|---|
| D1 | Start the first release from an existing PSD, without geometry or DustMagic? | Yes |
| D2 | Use DSC02703 as the first slide? | Yes, as a copy first |
| D3 | Require a dialog on the Mac for each save and export? | Yes, one dialog for both |
| D4 | TypeScript or Python? | TypeScript, if a short test succeeds |
| D5 | Use a hosted sign-in provider? | Yes, if E1 succeeds |
| D6 | Who else is in the ChatGPT workspace linked to the tunnel? | Please check; it sets today's exposure |
| D7 | Create the repository at `~/src/photobridge`? | Yes; leave the prototype as it is |
| D8 | Did you use Tedography's **Replace** button for DSC02588, 02589, 02591 and 02703? | Confirmation only |

### 7.3 Recommended changes to the proposal

- **§6:** make Tedography's Editing Scanned Slides Help topic the primary workflow source.
- **§7:** move DustMagic before PhotoBridge, and add `.acr` to the files kept.
- **§8:** correct the scan folder, keep checkpoints outside Hand Edits, and note that ShMedia is exFAT.
- **§9:** replace individual edit commands with recipes and revisions; move geometry and DustMagic out of the first release.
- **§10:** require approval on the Mac, not only in the chat.
- **§12:** put sign-in and image-detail tests first, because either could change the design.
- **§14:** start with three documents instead of eight: a design document (requirements, architecture, security and decisions), a user workflow, and a status and test document. Split them when they grow.

### 7.4 Before the prototype is used again

- The tunnel and prototype are **still running**, with no authentication at PhotoBridge. I suggest stopping them when you aren't using them.
- `DSC02705.psd` may have unsaved edits. Its file was last saved at 8:26 this morning. Decide whether to save it before closing Photoshop.

---

## 8. What was and wasn't checked

**Inspected, read-only:**

- All of `server.py`, the installed MCP package's sign-in options, and the tunnel profile with its key setting hidden.
- The tunnel client's built-in help, process list and Photoshop's scripting dictionary.
- SlideScan: `rawEdit/prepare.ts`, `import/displayUpdate.ts`, most of `import/displays.ts`, parts of `db.ts` and `cli.ts`, configuration and recent commits.
- SlideScan documents: the RAW runbook, integrated editing proposal and RAW editing procedure in full or nearly so; the workflow guide through §6; only the pilot results from `PHASE4_DESIGN.md`.
- Tedography: `slideScan/editService.ts`, its routes and production setup, the permission check, the Help topic, and search results from `Docs/EXTERNAL_EDITING.md`.
- File listings in the slide folders, SlideScan's registration history, and one import manifest.
- OpenAI's and Adobe's public documentation, partly through summaries.

**Not verified:**

- Anything inside the live Photoshop document. I didn't query it, to avoid disturbing the session or triggering a permission prompt.
- The proposal's account of the live tests, beyond the code and leftover files.
- ChatGPT's image handling, OAuth through the tunnel, export speed, and behavior after timeouts.
- Tedography's database. "Not in the library" for DSC02705 is based on its library folder.
- The repositories' test suites, which I didn't run.

**Changes made:** this review is the only file I created in your folders. I changed no repositories, photos, Photoshop documents, databases, permissions or settings, and I didn't stop or restart anything. I didn't read or display any key.

**Sources:**

- [OpenAI: Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)
- [OpenAI: Authentication](https://developers.openai.com/apps-sdk/build/auth)
- [OpenAI: MCP server](https://developers.openai.com/apps-sdk/build/mcp-server)
- [Adobe: Imaging API](https://developer.adobe.com/photoshop/uxp/2022/ps-reference/media/imaging)
- [Adobe: executeAsModal](https://developer.adobe.com/photoshop/uxp/2022/ps-reference/media/executeasmodal)
- [Adobe: Manifest v5](https://developer.adobe.com/photoshop/uxp/2022/guides/uxp_guide/uxp-misc/manifest-v5/)
- [Report of a `getPixels` bug](https://forums.creativeclouddeveloper.com/t/bug-imaging-api-getpixels-returns-pixel-data-from-wrong-location/11802.md)

**Stopping here.** Implementation and the experiments wait for Ted's approval.
