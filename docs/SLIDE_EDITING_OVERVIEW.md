# How slides are edited: the four parts and how they connect

SlideScan, Tedography, ChatGPT and PhotoBridge each do one part of the work of editing a slide. This document describes what each one is responsible for and how they pass work to each other. It is about concepts; for the steps to follow, see the [user guide](USER_WORKFLOW.md).

Written 25 December 2026, from the code as it was that day. It covers scanned slides only. Digital photos go through Tedography's Edit Queue instead, and don't involve SlideScan.

## In brief

- **SlideScan** knows the slides: which scan is which, how each one is turned and cropped, and which image is its official display.
- **Tedography** is the photo library, and where Ted starts and finishes an edit.
- **ChatGPT** is the editor. It looks at the picture, decides what to change and discusses it with Ted.
- **PhotoBridge** is ChatGPT's hands. It carries out the edits in Photoshop on Ted's Mac, and protects the files.

Ted connects them. He chooses the slides, reviews the results, and makes the two decisions that matter most: approving the finished picture, and replacing the display in Tedography.

```mermaid
flowchart LR
  T[Tedography] -->|"runs commands"| S[SlideScan]
  S -->|"import manifest"| T
  S -->|"working copy and settings"| H[("Hand Edits folder")]
  H -->|"slide to edit"| P[PhotoBridge]
  P -->|"finished JPEG and PSD"| H
  H -->|"finished JPEG"| S
  C[ChatGPT] <-->|"tool calls and previews"| P
  P -->|"drives"| A["Photoshop, DustMagic, Preview"]
```

## What each part does

### SlideScan: the authority on the slides

SlideScan takes the raw output of the slide scanner and turns it into a well-organized collection. It identifies each scan, finds duplicates, supports choosing which slides to keep, and works out how each slide should be turned, straightened and cropped. It gives every slide a permanent ID, the *capture ID*.

During editing it has two jobs:
- **At the start,** it makes a working copy of the slide's RAW file, with a settings file that holds its orientation and crop.
- **At the end,** it checks a finished JPEG and records it as the slide's official display.

SlideScan does no creative editing in this process, and it doesn't know that PhotoBridge or ChatGPT exists.

### Tedography: the library, and Ted's starting and finishing point

Tedography holds the photographs Ted browses, with their albums, people, dates and keywords. A slide is one photo there, with two files: the **original** (a copy of the RAW scan) and the **display** (the JPEG that is shown).

During editing, it is the screen for SlideScan's two jobs: **Prepare for PhotoBridge** at the start, and **Use Finished Edit as Display…** at the end. Replacing the display changes only the picture that is shown. The photo's identity, original and albums stay the same, and the earlier display can be restored.

### ChatGPT: the judgment

ChatGPT evaluates the picture, chooses the color, tone, crop and local corrections, checks its own results, and talks with Ted. In a batch, it also works through the slides in order.

It has no direct access to the Mac. It sees only the previews and measurements PhotoBridge sends it, and can do only what PhotoBridge's tools allow.

### PhotoBridge: the execution and the safeguards

PhotoBridge turns ChatGPT's requests into real edits. It works on its own copy of the slide: first the RAW settings, then a layered Photoshop document. It opens DustMagic for Ted to clean the slide, and opens before-and-after comparisons in Preview.

It also enforces the rules, whatever ChatGPT asks for:
- Original scans are never changed, and existing finished files are never overwritten.
- Nothing is delivered without an approval code that Ted gives for exactly the picture he reviewed.
- Every delivered file is checked, and a failed check is reported as a failure.
- In a batch, each slide is completed before the next one is opened, unless Ted decides otherwise.

PhotoBridge doesn't change Tedography's library or SlideScan's records. It delivers files, and Ted takes them from there.

## The journey of one slide

1. **Prepare.** Ted clicks **Prepare for PhotoBridge** in Tedography. Tedography has SlideScan make the working copy.
2. **Request.** Ted pastes the request that Tedography shows into ChatGPT, such as "Edit T001/DSC02599".
3. **Edit.** ChatGPT, through PhotoBridge, adjusts the color and crop. Ted reviews them and cleans the slide in DustMagic. ChatGPT makes the last corrections.
4. **Deliver.** Ted approves the finished picture with its code. PhotoBridge places the JPEG and the layered PSD in the slide's Hand Edits folder.
5. **Replace.** Ted chooses **Use Finished Edit as Display…** in Tedography. SlideScan checks and registers the JPEG, and Tedography imports it as the new display.
6. **Confirm.** Ted tells ChatGPT "Replaced". PhotoBridge checks that Tedography now has exactly the delivered picture.

## How they connect

There are two kinds of interface:
- **Runtime:** one program calls another while both are running, and gets an answer.
- **Persisted artifact:** one program leaves a file, and another picks it up later. They don't have to be running at the same time.

| Between | Kind | What passes between them |
|---|---|---|
| ChatGPT ↔ PhotoBridge | Runtime | Tool calls, previews, measurements |
| Tedography → SlideScan | Runtime | Commands, with their results |
| SlideScan → Tedography | Persisted artifact | Import manifest, and the image files it names |
| SlideScan → PhotoBridge | Persisted artifact | Working RAW copy and settings file |
| PhotoBridge → SlideScan and Tedography | Persisted artifact | Finished JPEG, layered PSD, settings file |
| Tedography → PhotoBridge | Persisted artifact | The replaced display, which PhotoBridge reads to check it |
| Tedography → ChatGPT | Ted | The request he copies and pastes |

### Runtime interfaces

**ChatGPT ↔ PhotoBridge.** Of the connections between the four, this is the only one that leaves the Mac. PhotoBridge runs a small service on the Mac that offers a fixed set of tools, using a standard called MCP (Model Context Protocol). ChatGPT reaches it through a secure tunnel from OpenAI, and only after Ted signs in with his passphrase. ChatGPT always makes the call; PhotoBridge can't start a conversation. The previews ChatGPT sees are sent to it; the RAW, PSD and JPEG files are not.

**Tedography → SlideScan.** Tedography runs SlideScan's command-line program in the background and reads the structured result. SlideScan starts, does the one task and exits, so there is no SlideScan service to keep running. The command names the slide by its capture ID, so both agree on which one is meant. Tedography never touches SlideScan's database itself.

**PhotoBridge → Photoshop, DustMagic and Preview.** PhotoBridge also controls these applications directly on the Mac. They are its tools, not separate partners in the process. One Photoshop feature, removing an object with Generative Fill, sends part of the picture to Adobe, and only after Ted approves that use.

### Interfaces through saved files

**The Hand Edits folder** is the main meeting point. Each batch of slides has its own folder there, with a `work` folder inside it.
- *SlideScan to PhotoBridge:* the working RAW copy, and beside it a Camera Raw settings file (`.xmp`) with the orientation and crop. PhotoBridge starts from both, so ChatGPT begins with the slide already upright and cropped.
- *PhotoBridge to SlideScan and Tedography:* the finished JPEG and the layered PSD, under new names. PhotoBridge also updates the settings file with the final RAW settings, if nothing else has changed it in the meantime.

**The import manifest** is how SlideScan tells Tedography which display belongs to which original. It is a small file that lists each slide's capture ID, its original, its display, and a fingerprint of each file. The same mechanism brings slides into Tedography in the first place and replaces a display later. When a display is replaced, the manifest lists just that slide.

**Tedography's display files** let PhotoBridge confirm the replacement. It reads the slide's display file in Tedography's storage and compares it with the JPEG it delivered. It doesn't ask Tedography or read its database.

**Private records.** Each part also keeps its own: SlideScan's database, Tedography's database, and PhotoBridge's session files and delivery records. Of these, PhotoBridge's delivery record is the lasting account of an edit: what was approved, when, and which files came from it.

### What isn't connected

- **PhotoBridge and SlideScan never call each other,** and neither do **PhotoBridge and Tedography.** They share only files.
- **ChatGPT has no connection to Tedography or SlideScan.** Ted carries the messages between them: the request at the start, and "Replaced" at the end.

## Why it is arranged this way

- **The parts stay independent.** Because the handoffs are files, each part can be restarted, changed or replaced without the others. A slide can wait between steps for days.
- **Slides can also be edited without PhotoBridge.** Anything that puts a suitable JPEG in Hand Edits works, including editing by hand in Lightroom or Photoshop. Tedography and SlideScan treat it the same way.
- **Files are matched by content, not only by name.** Fingerprints (SHA-256) show that the picture Ted approved, the one SlideScan registered and the one Tedography shows are the same.
- **Judgment and control are separate.** ChatGPT proposes and edits, PhotoBridge limits what can happen, and Ted decides what is accepted.
