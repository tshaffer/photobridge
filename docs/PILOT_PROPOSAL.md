# Production pilot: proposal

For Ted and ChatGPT. A response by Claude Code (2026-12-20) to ChatGPT's pilot proposal. Tedography's behaviour is taken from its code and documentation, read only; nothing was run. **Nothing has been built, and nothing here is agreed until Ted says so.**

## Agreed with ChatGPT
- A controlled pilot in two phases, with a joint review between them. Phase 1 is six pictures: three slides and three HEIC photos.
- Pictures chosen and shuffled by Ted and Claude Code; ChatGPT isn't told the category. The editing rules from sessions 8 to 10 stay.
- Both verification fixes come first. If the original can't be found or checked, PhotoBridge stops and never reports a pass.
- The mandatory safety criteria. Any failure of original protection, photo identity or overwriting suspends the pilot.
- JPEG support is not part of the pilot.

## Corrections: what Tedography already does

**1. "Restore" doesn't start an edit.** In Tedography, **Restore…** is in a slide's **Display History** and brings back an *earlier* display. That is the test agreed for the pilot. Starting an edit and returning it are separate, existing features.

**2. Slides and photos return differently.**

| | Scanned slide | HEIC photo |
|---|---|---|
| Start | **Edit RAW in Camera Raw** prepares a working ARW and sidecar in `Hand Edits/<batch>/work/` | **Edit Queue, Export** copies the original to `Active Edits`, with a code in its name (`IMG_7171__tdg…`) |
| Return | A new JPEG in `Hand Edits/<batch>/`, then **Use Finished Edit as Display…** and **Replace** | A file named `…__tdg…_edited.jpg` in `Exported TIFFs`, then **Import Edited Files** |
| Result | Same photo, new display. The old one stays in its history | A **separate, new photo** beside the original, inheriting albums, keywords, people, date and location |
| Right picture? | SlideScan checks the JPEG against the slide's render | Matched by the code in the file name |
| Go back | **Restore…** | Not needed: the original photo is still there |
| Edited again | New file name; another version in the history | Another separate photo |

Most of ChatGPT's integration requirements therefore already exist. **No Tedography or SlideScan changes are proposed**, in line with the standing rule. The new work is in PhotoBridge:
- start a session from the files Tedography prepared, still editing its own disposable copy;
- deliver the finished JPEG and PSD, after Ted's approval, under new, unused names in the right folders;
- deliver nothing when a session is cancelled, fails, or ends with "no editing needed".

Ted still clicks **Replace** or **Import** himself. PhotoBridge never touches either database.

**3. Slide dates.** The date in a slide's file is neither the historical date nor the scan date: the scanning camera's clock was about 259 days behind. Tedography keeps the slide's real date itself, or "unknown", and ignores the one in the file. So PhotoBridge should copy the file's date unchanged, label it "camera clock", and never present it as the photograph's date.

**4. Dust on slides** is DustMagic's job, and so are scratches (decision D9). Test `remove_spots` on the photos with real marks, not on slides.

## Missing from ChatGPT's proposal
- **Sign-in.** The experimental sign-in has no password: anyone who can click Approve in a browser on this Mac can sign in. The earlier pilot conditions require a working sign-in or Ted's written acceptance of a fallback.
- **Approval.** The design says final approval happens on the Mac, not in the chat. In Stage D it was in the chat. For the pilot I suggest accepting chat approval for creating *new* files only, because **Replace** and **Import** remain Ted's own clicks.
- **Order of the failure tests.** Run them on disposable copies *before* Phase 1, not alongside it.
- **Existing finished files.** The current check covers only a fixed list of earlier files. It should fingerprint this picture's own existing edits at the start and end.

## Suggested changes to the numbers
- **Phase 2: 12 pictures instead of 18** (six slides, six photos), for 18 in total. At about 15 minutes each, 24 pictures is some six hours of sessions. Add six more only if the results are unclear.
- **Accepted without corrections:** at least 16 of 18. **Manual edit needed:** at most 2 of 18.
- **"Undetected technical failures: zero"** needs a way to measure it: anything Claude Code's independent check finds that PhotoBridge didn't report.
- **"No editing needed":** at least one, not two. It depends on the pictures, and shouldn't become a quota.

## The Restore test (Phase 1, one slide)
1. Note the slide's current display, albums, date and original's fingerprint.
2. Replace its display with the PhotoBridge edit. Check the display, then close and reopen Tedography and check again.
3. **Restore** the earlier display from Display History. Check that it is the earlier file exactly.
4. Restore the PhotoBridge version.
5. Albums, date, identity and original must be unchanged throughout, with every version still in the history.

## Sequence
1. Ted and ChatGPT agree the scope.
2. Fix the two verification gaps, and add the check of existing finished files.
3. Add the start and delivery steps to PhotoBridge. Settle sign-in.
4. Failure tests, on disposable copies.
5. Phase 1, then a joint review.
6. Phase 2, then the final review.

## Decisions for Ted
| # | Question | Recommendation |
|---|---|---|
| P1 | 18 pictures (6 + 12), or 24 (6 + 18)? | 18, with more only if needed |
| P2 | May a photo's edit come back as a separate photo, as the Edit Queue does now? | Yes |
| P3 | Return photos as sRGB JPEG, or 16-bit TIFF as the Lightroom workflow does? | JPEG; the PSD keeps the 16-bit version |
| P4 | Is approval in the chat enough for PhotoBridge to create new files? | Yes; Replace and Import stay with Ted |
| P5 | Improve sign-in before Phase 1, or accept the present one for the pilot? | Improve it: these are real library files |

## Agreed scope (confirmed by Ted, 2026-12-20)
Ted and ChatGPT agreed this scope after ChatGPT reviewed the proposal above. Nothing was built before this point.

**Decisions**
| # | Decision |
|---|---|
| P1 | 18 pictures: Phase 1 has 3 slides and 3 HEIC photos; Phase 2 has 6 slides and 6 HEIC photos. Six more only if the results are unclear. |
| P2 | An edited photo comes back as a separate new photo through the Edit Queue, as now. |
| P3 | Photos come back as sRGB JPEG for both phases. The layered 16-bit PSD is kept permanently as the master. TIFF is reconsidered only after the pilot (Display P3 if chosen). |
| P4 | Chat approval authorizes creating new files only, and only for the approved picture, session and edited version. Any change after approval cancels it. Ted keeps Replace and Import. |
| P5 | Sign-in is improved before Phase 1. Tests show both that Ted's sign-in works and that unauthorized access is refused. |

**Success criteria**
| Criterion | Target |
|---|---|
| Accepted without corrections | at least 16 of 18 |
| Manual image edits (DustMagic excluded) | at most 2 of 18 |
| No editing needed | at least one real case (a judgment, not a quota; Ted includes a likely candidate) |
| ChatGPT + tools, ordinary session | under 7 minutes; median under 5 |
| Planned approvals | at most two per picture |
| Original protected, correct identity, metadata and orientation verified | 100% |
| Unauthorized overwriting | none |
| Technical failures found by Claude Code but not reported by PhotoBridge | none |

**Added requirements**
- Fingerprint, separately: the original, the prepared source, the disposable copy and existing finished edits.
- Define the expected metadata for each kind of picture, so that missing, unexpected and intended differences (such as orientation normalized to 1) are told apart. Slide dates are copied unchanged and reported as "camera clock".
- Check the exported JPEG against the approved, flattened PSD.
- Permanent masters (changed by Ted on 2026-12-20, decision S1 in `STEP3_DESIGN.md`): a slide's master PSD stays in `Slides/Hand Edits/<batch>/`, where Ted's own slide workflow keeps it. Digital photo masters, and a record for every delivery, go in `/Volumes/ShMedia/Tedography/PhotoBridge Masters/` (Slides, Digital Photos). It is outside every folder Tedography scans: Media, Slides/Library, Derived, Unrotated and Edit. Each master is kept with its Camera Raw settings, its links to the original and finished file, the session and version, and a checksum, and is verified after archiving. Backblaze coverage checked by Claude Code on 2026-12-20 (settings read only): the ShMedia drive is selected with all files, backup is continuous, there is no file size limit, and no exclusion covers this folder, PSDs or TIFFs. A new folder there is included automatically. Backblaze was still uploading its first full backup of ShMedia at the time. Local coverage checked the same day, from Carbon Copy Cloner's settings and logs (read only): a nightly task (about 1:00) copies all of `/Volumes/ShMedia` to `/Volumes/ShMedia Backup`, with no custom filter rules. Its last runs (12/19 and 12/20) finished with no copy errors, and the backup copy of `Tedography` holds every folder the original has. A new folder there is included automatically. The task mirrors the drive: a master deleted from ShMedia would leave the backup copy at the next run, and would remain only in CCC's SafetyNet snapshots for a while. Stage D PSDs were 130–410 MB (about 220 MB on average), so about 4–5 GB for the pilot.
- Failed and duplicate deliveries are tested: no partial file is exposed for import and nothing is overwritten.
- Tedography's information is checked independently after each Replace or Import.

**Sequence**
1. Fix the verification gaps and add checks of existing finished edits.
2. Test those fixes independently.
3. Add PhotoBridge's start, delivery and master-archive steps.
4. Improve and test sign-in.
5. Controlled failure tests on disposable copies.
6. Phase 1, including the real Tedography Restore test, then a joint review.
7. Phase 2, then the final production-readiness review.
