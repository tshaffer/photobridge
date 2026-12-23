# Phase 1 timing report

Prepared by Claude Code on 21 December 2026, from PhotoBridge's own logs (`~/PhotoBridgeTrials/stage-d/log/calls.jsonl`, `deliveries.jsonl`, `manual.jsonl`) and file timestamps in Tedography's folders.

## How the figures were measured

| Figure | Source | Reliability |
|---|---|---|
| **Tool time** | Duration of each PhotoBridge call, logged by the service | Measured |
| **ChatGPT time** | Sum of gaps of 90 seconds or less between one call ending and the next starting: ChatGPT's reasoning, network round trips and writing to Ted | Estimate, probably slightly high |
| **Waiting for Ted** | Gaps longer than 90 seconds, each matched to the `waiting_for_ted` reason ChatGPT logged just before it | Measured span; what Ted did in it is inferred |
| **DustMagic (Ted, manual)** | From `dustmagic_start` to `dustmagic_finish` | Measured span |
| **Approval** | From the approval code being issued to delivery | Measured span |
| **Tedography step** | From delivery to the imported or replacement file's creation time | Measured |

**Not measured:** time before ChatGPT's first call (exporting or preparing the picture, `start.ts`, restarting the service, signing in), and Ted's review in Tedography after import. Each takes a few minutes and isn't in the logs.

## Summary

| # | Picture | Elapsed (first to last call) | Tool time | ChatGPT time (est.) | **ChatGPT + tools** | Calls | Previews and comparisons | Approval codes | Failed calls |
|---|---|---|---|---|---|---|---|---|---|
| 1 | DSC06763 (slide) | 17.7 min | 1.5 min | 3.2 min | **4.7 min** | 24 | 7 | 1 | 1 (exFAT bug) |
| 2 | DSC03594 (slide) | 27.4 min | 1.8 min | 3.0 min | **4.8 min** | 29 | 9 | 1 | 0 |
| 3 | DSC05614 (slide) | 49.6 min | 2.4 min | 5.4 min | **7.8 min** | 45 | 12 | 2 | 1 (process version bug) |
| 4 | IMG_7171 (HEIC) | 6.3 min | 2.9 min | 1.7 min | **4.6 min** | 22 | 2 | 1 | 0 |
| 5 | IMG_4365 (HEIC) | 6.7 min | 1.2 min | 1.9 min | **3.1 min** | 16 | 5 | 1 | 0 |
| 6 | IMG_6470 (HEIC) | 4.3 min | 1.2 min | 1.5 min | **2.7 min** | 15 | 3 | 1 | 0 |

**Target, under 7 minutes of combined ChatGPT and tool time per photograph:** met for 5 of 6 pictures. DSC05614 took 7.8 minutes; it was the hardest picture, with a second round of face edits and a choice between crops.

All three digital photos took under 7 minutes from ChatGPT's first call to delivery, including Ted's approval. The slides took longer because of Ted's DustMagic work, discussion of the result, and two bugs.

## Where Ted's time went

| # | Picture | Approving RAW stage | DustMagic (manual) | Final approval (code → delivery) | Other waits |
|---|---|---|---|---|---|
| 1 | DSC06763 | 2.4 min | 1.5 min | 2.0 min (first try) | 8.5 min: delivery failed on exFAT; Claude Code fixed it and the same code was reused |
| 2 | DSC03594 | 19.9 min | 2.7 min | 0.8 min | — |
| 3 | DSC05614 | 1.1 min | 6.9 min | 0.3 min (second code) | 8.5 min: Camera Raw bug, fixed by Claude Code. 26 min: review of the first result, comparing crops, revised face, and Claude Code applying crop C in Photoshop (first code MJEW was replaced by PCAP) |
| 4 | IMG_7171 | — | — | 1.6 min | — |
| 5 | IMG_4365 | — | — | 3.6 min | — |
| 6 | IMG_6470 | — | — | 1.6 min | — |

The 19.9 minutes on picture 2 is a single wait while Ted reviewed the RAW stage. The logs don't show how it was spent. It may include conversation or time away.

## Approval points and revisions

- **Digital photos:** one approval point each (the delivery code), no intermediate review. That's the "one planned approval point" ChatGPT recommends for Phase 2, and it already happened.
- **Slides:** three planned approval points each (RAW stage, DustMagic, delivery). Picture 3 also had two question pauses and a second delivery code.
- **Manual operations logged:** one, on picture 3: crop C, approved by Ted and applied by Claude Code, then adopted by PhotoBridge. It was logged as a manual operation.

## Tedography steps after delivery

| Picture | Step | Time after delivery |
|---|---|---|
| DSC03594 | Use Finished Edit as Display → Replace | under 1 min |
| DSC05614 | Use Finished Edit as Display → Replace | about 2 min |
| IMG_7171 | Import Edited Files | about 1 min |
| IMG_4365 | Import Edited Files | about 1 min |
| IMG_6470 | Import Edited Files | about 35 s |

DSC06763's display file was recreated by the Restore test, so its first replacement time isn't recoverable from the file.

## Observations

1. **Digital photos are already fast.** Median 3.1 minutes of combined ChatGPT and tool time, and about 2 minutes of Ted's time for the approval.
2. **For slides, most of the extra time is DustMagic and review,** not PhotoBridge. Tool time was under 3 minutes on every picture (2.9 minutes at most, on IMG_7171).
3. **Both bug fixes cost Ted real time:** 8.5 minutes on each of pictures 1 and 3. Both are fixed and covered by tests.
4. **Tool time is dominated by Photoshop** (`start_photoshop_editing` 3–6 s, `request_delivery` 7–14 s for rendering and verifying the files) and previews (about 2–8 s each). No call was slow enough to be worth optimising before Phase 2.
5. **The crop on picture 5 was in ChatGPT's approval request** ("10% bottom crop"), but not in its delivery report. Both should report it; PhotoBridge can also write it into the delivery record itself.
