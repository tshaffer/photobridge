# PhotoBridge: production workflow proposal

**Status:** agreed by Ted and ChatGPT on 21 December 2026, with ChatGPT's recommendations and additions (section 7). Prepared by Claude Code on 21 December 2026. Changes A, B, C and F were built and tested on 21 December 2026 (see STATUS.md); D and E on 22 December. **For how to use PhotoBridge, see [USER_WORKFLOW.md](USER_WORKFLOW.md).**

**Aim:** when Ted sees a photo in Tedography that needs editing, he can have it edited with PhotoBridge without a terminal and without Claude Code. The photographic judgment stays with ChatGPT and Ted. The file protections proven in Phase 1 stay exactly as they are.

## 1. What Ted does

### Starting an editing sitting

1. Open the **PhotoBridge** app. It starts the service and the tunnel, and asks for the runtime key, as `start-tunnel.sh` does today.
2. In ChatGPT, open the PhotoBridge connector and sign in with your passphrase. A sign-in lasts 4 hours, so once covers a sitting of several photos.

### A digital photo (HEIC)

| # | Where | Ted | What happens |
|---|---|---|---|
| 1 | Tedography | Select the photo and click **Add to Edit Queue**. You can add a note, for example "faces too dark". | |
| 2 | Tedography | In **Edit Queue**, click **Export**. | The working copy goes to Active Edits; the manifest records which photo it is. |
| 3 | ChatGPT | "Edit IMG_1234." | ChatGPT finds the export in the Edit Queue, starts the session and reads your note. |
| 4 | ChatGPT | Watch, steer and compare as much or as little as you like. | ChatGPT evaluates and edits. When it considers the picture finished, PhotoBridge prepares and checks the files; ChatGPT then shows the comparison, its reasoning, the framing report and the approval code together (one approval since 23 December 2026). |
| 5 | ChatGPT | "approve XXXX" | PhotoBridge delivers: the master PSD and settings to PhotoBridge Masters, the JPEG to Exported TIFFs, and every file is checked after writing. |
| 6 | Tedography | In **Edit Queue**, click **Import Edited Files**. | The edit becomes a new photo beside the original. |
| 7 | ChatGPT | "Imported." | PhotoBridge checks the import and reports the result in one line (section 4, change C). |

Ted's part is about 5 clicks and 3 short messages. In Phase 1, ChatGPT and the tools took 3–5 minutes per digital photo.

### A slide

The same steps, with three differences:
- **Preparing it:** in Tedography, use **Prepare RAW for Lightroom** instead of exporting.
- **Dust:** when ChatGPT reaches dust removal, do your DustMagic pass and tell ChatGPT when you're done. Scratches stay with DustMagic.
- **Ending:** in Tedography, use **Use Finished Edit as Display… → Replace** instead of Import. Display History keeps every earlier version, so any of them can be restored.

### Other outcomes

- **No edit needed:** ChatGPT says so and closes the session. Nothing is delivered, and Tedography is unchanged.
- **Stopping part way:** say "cancel". The session closes, and nothing is delivered.
- **Changing your mind after delivery:** for a photo, delete the imported edit in Tedography. For a slide, restore the earlier display from Display History. The originals are never touched.

### Ending the sitting

Quit the PhotoBridge app. The service and tunnel stop, and every sign-in ends with them.

## 2. What stays exactly as it is

- **Originals are read-only.** PhotoBridge works on a copy and checks the original's fingerprint before delivery.
- **Your approval in the chat can only create new files.** Nothing is ever overwritten, and the code covers the exact files you saw. Any later change cancels it.
- **Every delivered file is checked** after writing. A failed check stops delivery and reports exactly what was written.
- **Sign-in stays on this Mac,** with your passphrase. There is no outside provider.
- **ChatGPT makes the photographic decisions; you have the final say.** Mask inspection stays mandatory.

## 3. What Phase 1 needed that production removes

| Pilot step | Who | Removed by |
|---|---|---|
| Telling Claude Code "exported" or "prepared" | Ted | Change A |
| Running `start.ts` | Claude Code | Change A |
| Restarting the service for each photo | Ted | Change B |
| Signing in again after each restart | Ted | Change B (once per sitting) |
| Starting the service and tunnel in two terminals | Ted | Change D |
| Checking files after delivery and import | Claude Code | Changes C and E |
| Writing a prompt for ChatGPT | Ted | Change A (one sentence instead) |

## 4. Changes needed

| | Change | What it does | Size | Risk and safeguards |
|---|---|---|---|---|
| **A** | **ChatGPT starts sessions** | Two new tools. `list_waiting` shows Edit Queue exports (from Tedography's manifest) and slides prepared in `Hand Edits/<batch>/work/` that have no PhotoBridge session or delivery yet, with Ted's Edit Queue note. `start_editing` starts one by name, making every check `start.ts` makes today: one manifest entry, identical to exactly one library original, the original outside the work folders, no existing PhotoBridge delivery. | Medium | It can start only from what Ted himself exported or prepared in Tedography. A name that matches more than one item is refused and listed instead. Originals stay read-only. |
| **B** | **Switching sessions without a restart** | The service loads the session `start_editing` chose, instead of reading `active.json` once at startup. | Small to medium | Switching away is refused while the current session has an unused approval code, an interrupted delivery, or unfinished Photoshop work, unless Ted says to set it aside. One session at a time, as now. |
| **C** | **Checking the import** | After Ted imports or replaces, ChatGPT calls `check_import`. It finds the JPEG in Tedography's library (Media for photos, the slide's display folder for slides) and confirms it's identical to the delivered file, with the right size, orientation and metadata. The original must be unchanged. | Small | Read-only. It replaces Claude Code's manual check. |
| **D** | **PhotoBridge app** | Like the SlideScan Cull app: it starts the service and the tunnel in iTerm, shows when they're ready, and stops both on quit. | Small | Ted pastes the runtime key when asked, as today: PhotoBridge never stores it or reads it from 1Password. Fetching it with the 1Password CLI would be a separate decision, since it installs a new component. The tunnel runs only while the app is open. |
| **E** | **Self-checking delivery** | The checks Claude Code made by hand in Phase 1 become part of `deliver` and `check_import`: fingerprints, sizes, sRGB, orientation, metadata and the original's identity. They were mostly already in `deliver`. | Small | Claude Code keeps independent checks in Phase 2 until both agree on a run of deliveries (ChatGPT's workflow change 6). |
| **F** | **Complete timing** | PhotoBridge logs session start, delivery and import check, so the whole sitting is measured, not only ChatGPT's part. | Small | Logs only. |

**Not part of this proposal; already on the list:** revising a delivered slide (ChatGPT rates it the most important functional limit); JPEG sources (built 26 December 2026, see STATUS.md); checking Tedography's `Slides/Library` copy of a slide as well as the Scans master.

## 5. Proposed order

ChatGPT advised against a large detour before Phase 2. Claude Code suggests:

1. **Phase 2, pictures 1–4,** with the current pilot workflow, plus the framing report already built. This gives a baseline.
2. **Build A, B, C and F,** with tests on disposable copies. Claude Code estimates about a day of work, including the tests.
3. **Phase 2, pictures 5–12,** with the new workflow. Claude Code still checks each delivery independently. Compare Ted's steps and total time with pictures 1–4.
4. **Build D and finish E,** then review the first unaccompanied sitting together.

Alternatively, all of Phase 2 runs on the current workflow and the changes come after it. That keeps Phase 2 simpler, but production would then be first used without a measured trial.

## 6. Decisions for Ted and ChatGPT

1. Is this the workflow you want: export in Tedography, a one-line request in ChatGPT, and approval in the chat?
2. **Change A:** may ChatGPT start a session from anything waiting in the Edit Queue or prepared in Hand Edits, or only from a name Ted gives?
3. **Change B:** when Ted asks for a new photo while another session is unfinished, should PhotoBridge refuse, or set the unfinished one aside?
4. **Change D:** keep pasting the runtime key, or consider the 1Password CLI?
5. **Order:** section 5's split of Phase 2, or all of Phase 2 first?

## 7. ChatGPT's review (21 December 2026)

ChatGPT agrees with the workflow and the order, and recommends:

| Decision | ChatGPT's recommendation | Ted |
|---|---|---|
| 1. Workflow | Approve as proposed; no deeper Tedography–ChatGPT integration yet | **Accepted** |
| 2. Starting sessions | `list_waiting` freely; `start_editing` only for a photo Ted names or clearly indicates ("IMG_1234", "the photo I just exported", "the next one in the queue"). If it's ambiguous, ChatGPT asks | **Accepted** |
| 3. Unfinished session | Refuse by default and offer three choices: finish it, set it aside, or cancel it. Setting aside keeps the PSD, settings and history, and cancels any approval code; a new one is issued on resuming. An interrupted delivery must be resolved first, with no bypass | **Accepted** |
| 4. Runtime key | Keep pasting it; reconsider after a few weeks | **Accepted** |
| 5. Order | Split Phase 2 as proposed; then D and E; then a first sitting without Claude Code | **Accepted** |

**Additions, all accepted by Claude Code into the plan:**
- **`check_import` outcomes:** not yet imported; imported and verified; imported but failed verification; ambiguous, needing investigation. It checks this delivery's own fingerprint, never an older edit of the same photo. For slides, it also checks Tedography's `Slides/Library` copy before Claude Code's independent checks stop.
- **Resuming:** `list_waiting` also shows sessions that were set aside or left unfinished, and `start_editing` can resume one ("finish yesterday's photo"). Resuming reopens the working PSD if Photoshop has closed it, and checks that it is the one PhotoBridge last saved.
- **Baseline timing now:** PhotoBridge's existing logs already record most of a sitting: Tedography's export time (manifest), session start, service restart, sign-in, ChatGPT's first call, the approval code, delivery, and the import (file creation time). Claude Code will report them for Phase 2 pictures 1–4. They also work retroactively for Phase 1, for example:

| Phase 1 photo | Export → session started | → service restarted | → signed in | → ChatGPT's first call | → delivered | → imported | **Export to import** |
|---|---|---|---|---|---|---|---|
| IMG_4365 | 15 s | 21 s | 37 s | 12 s | 6.7 min | 57 s | **9.1 min** |
| IMG_6470 | 17 s | 31 s | 30 s | 9 s | 4.3 min | 34 s | **6.3 min** |

IMG_7171 is left out: its start was delayed by the manifest bug. Not logged: the time Ted spends choosing a photo, and his review in Tedography after import.

**Production readiness (ChatGPT's criteria, agreed by Claude Code):**
- an editing sitting starts without Terminal or Claude Code;
- ChatGPT starts, switches between and resumes prepared photos;
- originals stay protected;
- every delivery needs Ted's approval;
- every import or replacement is checked automatically;
- unfinished sessions can be resumed or cancelled safely;
- automated checks agree with Claude Code's independent checks throughout Phase 2.

JPEG sources and revising delivered slides remain separate milestones. (JPEG and TIFF sources were built on 26 December 2026.)
