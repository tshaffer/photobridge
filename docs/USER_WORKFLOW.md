# PhotoBridge user guide

With PhotoBridge, ChatGPT edits a slide or photo in Photoshop on your Mac while you review and approve. Your originals are never changed, and nothing reaches Tedography until you approve it and import it.

Up to date as of 30 December 2026.

## At a glance

| | Digital photo (HEIC or Nikon NEF) | Slide |
|---|---|---|
| **1. Prepare in Tedography** | **Edit with ChatGPT** | **Edit with ChatGPT** or **Prepare for PhotoBridge** |
| **2. Paste into ChatGPT** | "Edit IMG_1234" (already copied) | "Edit DSC01234" (already copied if you used **Edit with ChatGPT**) |
| **3. Review along the way** | Nothing | Color and crop, then DustMagic |
| **4. Approve the final edit** | "approve" and the code | "approve" and the code |
| **5. Finish in Tedography** | Nothing: it's imported by itself | **Use Finished Edit as Display…**, then **Replace** |
| **6. Tell ChatGPT** | Nothing: ChatGPT checks it | "Replaced" |

## Starting

1. Open the **PhotoBridge** app. An iTerm window opens.
2. In the lower half, paste the tunnel runtime key from 1Password and press Return. Nothing shows as you paste.
3. Wait for "PhotoBridge is ready". Leave the app and the iTerm window open.
4. Start a new chat in ChatGPT and ask for a picture. Sign in with your passphrase when it asks. A sign-in lasts 4 hours.

The first time you open the app, or after it has been updated, macOS may ask whether it can control iTerm. Click **Allow**.

## Editing a digital photo

1. In Tedography, select the photo and click **Edit with ChatGPT**. It exports the photo and copies the request.
2. Paste the request into ChatGPT ("Edit IMG_1234"). You can add what you want changed.
3. Review the finished picture in Preview (see below). ChatGPT gives you a code with it. Reply "approve" and the code to accept and deliver it, or ask for changes.
4. Tedography imports the approved picture by itself, and ChatGPT checks it and tells you the result. The edit of a HEIC, JPEG or TIFF becomes a new photo beside the original. A Nikon edit replaces the photo's display (see below).

**To edit later:** click **Add to Edit Queue** instead, with a note if you like. When you're ready, check the photos in the **Edit Queue** and click **Edit with ChatGPT** there. Photos can wait there as long as you want.

Tedography must be running for the import. If it isn't, or something isn't right, ChatGPT says so, and you can use **Import Edited Files** in the Edit Queue.

HEIC, JPEG, TIFF and Nikon RAW (NEF) photos work.

### Photos you have already worked on in Lightroom

Lightroom saves its settings inside the exported copy of a HEIC, JPEG or TIFF photo. PhotoBridge recognizes such a copy by its picture and starts from the untouched original in the library. **Your Lightroom adjustments are not included**, and ChatGPT is told so. Your copy in Active Edits stays as it is.

Exporting again doesn't replace a copy that is already in Active Edits. If PhotoBridge ever says no original has the same picture, move that copy out of Active Edits first, then export again.

### JPEG and TIFF photos

They are edited like HEIC photos, and the original is never changed. Good to know:

- **If a JPEG has a Nikon RAW file, attach it** (see below). ChatGPT then edits the RAW file, which can bring back much more detail in bright and dark areas.
- A JPEG that is already too bright or too dark in places can be improved less than a HEIC or RAW photo.
- The finished picture is always a JPEG, also for a TIFF. The full-quality Photoshop file is kept in PhotoBridge Masters.
- CMYK pictures (for printing), TIFFs with several pages and pictures with transparent parts aren't supported. PhotoBridge says so.

### Nikon RAW photos

If the library has only the JPEG, attach its NEF first: in Tedography's **Import** dialog, click **Attach Nikon RAW Files…**, enter the folder, check the pairs and attach them. You do this once per photo. Then edit the photo as above. What differs from other photos:

- ChatGPT edits the NEF, not the JPEG. The finished edit replaces what Tedography shows, and there is no second photo.
- ChatGPT sees the JPEG you have now when it starts. PhotoBridge tells it when an edit is clearly darker, and it should then brighten the edit or tell you why not.
- The photo keeps its date, albums, people and caption.
- To go back, select the photo and choose **Display History…**, then **Restore…**. Nothing is deleted.
- To carry on by hand, choose **Continue Photoshop Edit**.
- DustMagic isn't used unless you ask for it.
- Editing starts from the whole frame. Crops made in Nikon Capture aren't carried over.
- Camera Raw's AI Denoise isn't available to ChatGPT. Its ordinary noise reduction is.

## Editing a slide

1. In Tedography, select the slide and click **Prepare for PhotoBridge**.
2. In ChatGPT, say "Edit DSC01234". If two slides have the same number, add the batch: "Edit T005/DSC01234".
3. Review the color, tone and crop. Approve them, or ask for changes.
4. DustMagic opens. Clean the slide, click **Save Brushed Image**, then **Return to Photoshop**, and tell ChatGPT you're done. If the slide doesn't need it, say so when you approve the color.
5. Review the finished picture in Preview. ChatGPT gives you a code with it. Reply "approve" and the code to accept and deliver it, or ask for changes.
6. In Tedography, choose **Use Finished Edit as Display…**, check the picture and click **Replace**.
7. Tell ChatGPT "Replaced". PhotoBridge checks everything, and ChatGPT tells you the result.

## Checking or changing the settings yourself

You can have ChatGPT stop after its Camera Raw changes, so that you can check them and change them yourself. For example:

> Edit IMG_3161. Make it horizontal, then let me check the angle in Camera Raw.

> Edit IMG_1234. Make your Camera Raw changes, then open it in Camera Raw so I can check them before you continue.

> That's too bright. Open it in Camera Raw and let me adjust it.

It pauses only when you ask. This works for photos and slides, and must come **before** the Photoshop part of the edit.

1. Camera Raw opens in Photoshop with ChatGPT's settings already in place. If you don't see it, click Photoshop in the Dock.
2. Change what you like:
   - **Angle or crop:** click the **Crop** tool, the second small icon from the top at the far right. The **Angle** slider appears in the panel. You can also drag just outside a corner of the frame to turn the picture.
   - **Brightness and contrast:** open **Light** in the panel on the right.
   - **Color:** open **Color**. The profile is at the top of the panel.
   - To get back from the Crop tool to these sections, click the first small icon at the top right.
3. Click **Done**, not Open. If the picture is right as it is, click **Cancel**. If Camera Raw asks whether to cancel all changes, click **Yes**.
4. Tell ChatGPT you're finished. It says what changed, shows you the picture and goes on from there.

- Changes to part of a picture, such as a face or the sky, are made later in Photoshop, so you won't see them here.
- Masks made in this window haven't been tested yet.
- Photoshop can't do anything else until you close the window, so ChatGPT waits.
- **Don't press Delete in that window.** Camera Raw then marks the picture for the Trash. It is only a working copy, so nothing is lost except the changes you just made. Ask ChatGPT to open it again.

## Editing several pictures as a batch

ChatGPT prepares all the pictures while you're away. Then you complete them with it, one at a time. A batch holds up to 20 pictures, slides and photos mixed if you like. Start with 5 or 6.

**Start it**
1. Prepare the pictures in Tedography:
   - **Slides:** select them all and click **Prepare … Slides for PhotoBridge**. When it's done, click **Copy for ChatGPT**.
   - **Photos:** select them all and click **Edit with ChatGPT**. The request is copied, for exactly these photos.
2. Open PhotoBridge and paste the request into ChatGPT: "Edit these slides as a batch: T001/DSC02595, T001/DSC02596". If you ask for everything that's waiting, that means every exported photo, also ones from months ago; ChatGPT tells you how many there are and asks first.
3. **Slides: stay for the first one.** ChatGPT shows you its color and crop. Say what you'd change, such as "keep the violet cast". It uses that for the others too.
4. Leave. ChatGPT does the color and crop on the other slides, and edits any photos completely. Nothing opens on your screen. It tells you when they're all ready.

**Complete the pictures, one at a time**

Say "I'm ready". ChatGPT takes the pictures in your order and completes each one before it opens the next. For a slide:
1. Review the color and crop in Preview. This is skipped if you've already approved them, as with the first slide.
2. Clean the slide in DustMagic, then tell ChatGPT you're done.
3. ChatGPT makes the last corrections and opens the finished picture in Preview, with its approval code.
4. Reply "approve" and the code to deliver it, or ask for changes.
5. In Tedography, choose **Use Finished Edit as Display…**, then **Replace**. Tell ChatGPT "Replaced".
6. ChatGPT checks it and opens the next slide.

A photo is already finished, so it starts at step 4. Steps 5 and 6 need nothing from you: as soon as you approve, it's delivered, imported and checked, and the next picture opens, all in one step.

**Good to know**
- **Nothing is delivered without you.** Each picture needs its own code, and ChatGPT gets the code only when the picture is on your screen.
- **Ask for changes at any point.** The next picture waits. For a finished photo, the first change takes about 15 seconds longer, because PhotoBridge opens the photo in Photoshop only then.
- **Say "set this one aside"** to put a picture off. It keeps your work, and ChatGPT goes on to the next. It's offered again when you ask what's left.
- **To go on before replacing a picture in Tedography,** say so. ChatGPT reminds you at the end.
- **You can stop after any picture** and say "I'm ready" later. To keep the next photo from opening, say so with your approval: "approve ABCD, then stop".
- **A picture that can't be done is left out,** and ChatGPT tells you why.
- **If ChatGPT stops during the preparation,** say "continue the batch". Nothing is lost, even after quitting PhotoBridge.
- PhotoBridge keeps the Mac awake while ChatGPT works on a batch, for up to half an hour after its last step. Leave the lid open, and PhotoBridge running.
- A sign-in lasts 4 hours. If it runs out, sign in and say "continue the batch".

## The approval code

- It stands for the exact files PhotoBridge has prepared and checked. You approve once, and the picture is delivered.
- If you ask for a change, the old code stops working. You get a new comparison and a new code.
- You don't need to keep the code. It's used once.

## Reviewing in Preview

- Comparison images open in Preview **behind** your browser. Click Preview in the Dock to see them.
- They fill the screen and lie on top of each other. **Command-`** flips to the next one and **Shift-Command-`** goes back. The window title says which one you're looking at.
- You get **Before** and **After**, and **Original** too if the crop changed.
- **PhotoBridge closes them for you** a few seconds after you approve. Your other Preview windows stay open.
- If you ask for changes, they stay until the next comparison replaces them.
- To see them again, ask ChatGPT to show the comparison again. This works until the picture is delivered.

## Things you can say to ChatGPT

| Say | What happens |
|---|---|
| "Edit these as a batch: …" | Edits several pictures, mostly while you're away |
| "I'm ready" or "What's ready?" | Takes up the next batch picture with you |
| "Continue the batch" | Goes on without you, if ChatGPT stopped |
| "What's waiting?" | Lists the pictures you've prepared or exported, and any you've set aside |
| "Edit IMG_1234" | Starts that picture, or picks it up where you left off |
| "Revise IMG_1234: …" | Changes a photo that was already delivered, starting from the finished version |
| "Let me check the angle in Camera Raw" | Opens Camera Raw so you can set the angle, crop or other settings yourself |
| "Set this picture aside" | Saves your work so you can finish later. Nothing is delivered |
| "Cancel this picture" | Ends it without delivering anything. You can start again from the beginning later |
| "Leave it as it is" | Ends it as needing no edit. Nothing is delivered |
| "approve ABCD" | Approves exactly what that code covers |

Outside a batch, ChatGPT works on one picture at a time. If you ask for another before finishing, it asks whether to finish, set aside or cancel the current one.

**Setting a picture aside**
- You can come back to it another day, even after quitting PhotoBridge.
- Any approval code is cancelled. You get a new one when you come back.
- The Photoshop document is saved and closed. It opens again when you come back, but you can't undo single Photoshop steps from before the pause.
- Comparison images in Preview stay open.
- You can't set a picture aside while DustMagic is open or an object removal is waiting for your decision. Finish that first.

## Pictures open in Photoshop

PhotoBridge closes its own document in Photoshop when you're finished with a picture:
- **after it's delivered,** when the finished file is safely stored
- **when you set it aside,** after saving it
- **when you cancel it,** after saving it

Your other pictures in Photoshop stay open. If you changed PhotoBridge's document yourself, or left a layer hidden in it, it stays open too, and ChatGPT tells you.

To see the layers of a delivered slide again, use **Continue Photoshop Edit** in Tedography.

## Removing a person or a large object

This uses Adobe's Generative Fill, which invents what was behind the object. **It's the only PhotoBridge tool that sends any part of a picture to Adobe.**

1. Tell ChatGPT what to remove. It shows you the selected area in red. Nothing has been sent yet.
2. To go ahead, reply "approve" and the **upload code**. That area and its surroundings go to Adobe. This may use credits from your Adobe plan, even if you don't keep the result.
3. The original and the alternatives (usually three) open in Preview. Tell ChatGPT which you prefer.
4. To keep it, repeat the **keep code** for that alternative. Or say "discard" to go back to exactly how the picture was.

For small spots, ChatGPT can use a different tool that stays on your Mac. Scratches and dust on slides are normally left to DustMagic.

## Changing your mind after delivery

- **HEIC photo:** delete the edited copy in Tedography. Your original is still there.
- **Nikon photo:** choose **Display History…** in Tedography and restore the earlier display.
- **Slide:** choose **Display History…** in Tedography and restore the earlier display.

### Revising a delivered photo

Tell ChatGPT "Revise IMG_1234" and what to change, such as "Revise IMG_6303: remove my shadow". You don't need to export the photo again.

- The edit goes on from the finished version, with its Photoshop layers, not from the original. Only a copy is opened: the finished version stays as it is.
- The comparison in Preview shows the version you had and the new one.
- You approve it with a code, and it's imported by itself, as usual.
- **HEIC, JPEG and TIFF photos:** the revision is another photo (`…_v2`) beside the original. Delete the earlier edited copy if you no longer want it.
- **Nikon photos:** the revision replaces the display, and the earlier one stays in **Display History**. Import the earlier version first if it's still waiting: PhotoBridge asks for this.
- If you changed the Photoshop file yourself since, the revision includes your changes.
- "Edit IMG_1234" doesn't reopen a finished photo. ChatGPT asks whether you want to revise it.

PhotoBridge can't yet revise a **slide** it has already delivered. Use **Continue Photoshop Edit** in Tedography.

## Stopping

Quit the PhotoBridge app. It stops everything, deletes its temporary copy of the key and closes its iTerm window. If ChatGPT used PhotoBridge in the last three minutes, it asks first.

Quit with the app rather than by closing the iTerm window.

## If something goes wrong

| What you see | What to do |
|---|---|
| ChatGPT can't reach PhotoBridge | Click PhotoBridge in the Dock. It says what's running and offers **Start Again** if something has stopped |
| "The service has stopped" or "The tunnel has stopped" | Click **Start Again**. If the tunnel stopped, paste the key again |
| ChatGPT asks you to sign in again | Normal after 4 hours or a restart. Your picture isn't affected |
| "Sign-in is locked" | There were five wrong passphrases. Click PhotoBridge in the Dock and choose **Restart Service** |
| "Nothing waiting matches…" | Export or prepare the picture in Tedography first |
| The import check says **not imported yet** | **Photo:** check that Tedography is running, and look in the Edit Queue for the reason. **Slide:** finish Replace. Then tell ChatGPT again |
| The import check says **failed** or **ambiguous** | Don't delete anything. Ask ChatGPT for the details and give them to Claude Code |
| DustMagic crashed | Your picture is safe. Ask ChatGPT to open DustMagic again |
| ChatGPT says a layer is hidden in Photoshop | Turn the layer back on, then tell ChatGPT |
| You changed the picture yourself in Photoshop | Tell ChatGPT, so it can include your change |

After Claude Code changes PhotoBridge, click the app in the Dock and choose **Restart Service**.

## Where things are kept

| | Digital photos | Slides |
|---|---|---|
| **Layered Photoshop file** | `Tedography/PhotoBridge Masters/Digital Photos` | `Tedography/Slides/Hand Edits/<batch>` |
| **Record and settings** | the same folder | `Tedography/PhotoBridge Masters/Slides` |

These are on the ShMedia drive. Keep the Photoshop files: they hold all the layers.

While you edit, PhotoBridge also keeps working files on the Mac, in `~/PhotoBridgeTrials/stage-d`, about 500 MB a picture. When the import check says **verified**, it deletes the large ones by itself. It keeps its small records, and any Photoshop file that isn't also with the finished files on ShMedia. A picture that hasn't been checked, or didn't pass, keeps everything.
