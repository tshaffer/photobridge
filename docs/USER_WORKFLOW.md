# PhotoBridge user guide

With PhotoBridge, ChatGPT edits a slide or photo in Photoshop on your Mac while you review and approve. Your originals are never changed, and nothing reaches Tedography until you approve it and import it.

Up to date as of 23 December 2026.

## At a glance

| | Digital photo (HEIC) | Slide |
|---|---|---|
| **1. Prepare in Tedography** | **Add to Edit Queue**, then **Export** in the Edit Queue | **Prepare for PhotoBridge** |
| **2. Tell ChatGPT** | "Edit IMG_1234" | "Edit DSC01234" |
| **3. Review along the way** | Nothing | Color and crop, then DustMagic |
| **4. Approve the final edit** | "approve" and the code | "approve" and the code |
| **5. Finish in Tedography** | **Import Edited Files** in the Edit Queue | **Use Finished Edit as Display…**, then **Replace** |
| **6. Tell ChatGPT** | "Imported" | "Replaced" |

## Starting

1. Open the **PhotoBridge** app. An iTerm window opens.
2. In the lower half, paste the tunnel runtime key from 1Password and press Return. Nothing shows as you paste.
3. Wait for "PhotoBridge is ready". Leave the app and the iTerm window open.
4. Start a new chat in ChatGPT and ask for a picture. Sign in with your passphrase when it asks. A sign-in lasts 4 hours.

The first time you open the app, or after it has been updated, macOS may ask whether it can control iTerm. Click **Allow**.

## Editing a digital photo

1. In Tedography, select the photo and click **Add to Edit Queue**. You can add a note, such as "faces too dark"; ChatGPT reads it.
2. In the **Edit Queue**, click **Export**.
3. In ChatGPT, say "Edit IMG_1234".
4. Review the finished picture in Preview (see below). ChatGPT gives you a code with it. Reply "approve" and the code to accept and deliver it, or ask for changes.
5. In the **Edit Queue**, click **Import Edited Files**. The edit becomes a new photo beside the original.
6. Tell ChatGPT "Imported". PhotoBridge checks everything, and ChatGPT tells you the result.

Only HEIC photos work. JPEGs aren't supported.

## Editing a slide

1. In Tedography, select the slide and click **Prepare for PhotoBridge**.
2. In ChatGPT, say "Edit DSC01234". If two slides have the same number, add the batch: "Edit T005/DSC01234".
3. Review the color, tone and crop. Approve them, or ask for changes.
4. DustMagic opens. Clean the slide, click **Save Brushed Image**, then **Return to Photoshop**, and tell ChatGPT you're done. If the slide doesn't need it, say so when you approve the color.
5. Review the finished picture in Preview. ChatGPT gives you a code with it. Reply "approve" and the code to accept and deliver it, or ask for changes.
6. In Tedography, choose **Use Finished Edit as Display…**, check the picture and click **Replace**.
7. Tell ChatGPT "Replaced". PhotoBridge checks everything, and ChatGPT tells you the result.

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
| "What's waiting?" | Lists the pictures you've prepared or exported, and any you've set aside |
| "Edit IMG_1234" | Starts that picture, or picks it up where you left off |
| "Set this picture aside" | Saves your work so you can finish later. Nothing is delivered |
| "Cancel this picture" | Ends it without delivering anything. You can start again from the beginning later |
| "Leave it as it is" | Ends it as needing no edit. Nothing is delivered |
| "approve ABCD" | Approves exactly what that code covers |

ChatGPT works on one picture at a time. If you ask for another before finishing, it asks whether to finish, set aside or cancel the current one.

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

- **Photo:** delete the edited copy in Tedography. Your original is still there.
- **Slide:** choose **Display History…** in Tedography and restore the earlier display.

PhotoBridge can't yet revise a picture it has already delivered.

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
| The import check says **not imported yet** | Finish the import or Replace in Tedography, then tell ChatGPT again |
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
