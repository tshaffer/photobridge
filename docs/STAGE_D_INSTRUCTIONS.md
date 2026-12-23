# Stage D instructions: DSC02703 with ChatGPT

For Ted and ChatGPT. The session edits a fresh, disposable copy of DSC02703 in `~/PhotoBridgeTrials/stage-d/dsc02703-d1/`. It starts from SlideScan's settings only: orientation, crop and straightening. Ted's finished files in Hand Edits/T002 are never touched, and the December 15 JPEG isn't available to the session.

## Part 1. Safeguard test with a dialog open (done December 17: passed)

This was the last safeguard test. It had to pass before the ChatGPT session.

1. Make sure Photoshop is open with nothing modal showing.
2. Tell Claude Code you're ready. Claude Code runs `safeguard-dialog.ts`, which makes a small test document called **PB dialog test**.
3. When asked, choose **Image > Image Size…** in Photoshop and leave the dialog open.
4. When asked again, click **Cancel**.
5. Claude Code reports PASS or FAIL and closes the test document.

## Part 2. Connect

1. Open a **new** Terminal window and start the service. Leave it open.
   ```bash
   cd ~/src/photobridge/experiments/stage-d && pnpm service
   ```
2. Open a **second** Terminal window and start the tunnel. Paste the runtime key from 1Password when asked. Leave it open.
   ```bash
   cd ~/src/photobridge/experiments/stage-d && ./start-tunnel.sh
   ```
3. Wait for **Tunnel is ready**.
4. In ChatGPT, open **Plugins**, choose the plus button, then **Add custom MCP server**:
   - Name: `PhotoBridge Stage D`
   - Connection: **Tunnel**, then your existing PhotoBridge tunnel
   - Authentication: **OAuth**
5. A page titled **PhotoBridge test sign-in** opens in the browser on this Mac, at an address starting `http://127.0.0.1:8765`. It describes the Stage D experimental service. Click **Approve** only there. It never asks for a password.

Leave Photoshop open. Other open documents are fine: PhotoBridge changes only its own working document, and only after checking that it is the right one, in the expected state. DustMagic should be closed.

## Part 3. The session

Note the time, start a **new** chat outside any project with only the Stage D plugin on, and paste:

```text
Use the PhotoBridge Stage D tools. We are editing one scanned slide, DSC02703, as a test of how much of my usual editing you can do for me. It is a disposable copy. Work from what you see in the images: don't reuse settings you may remember from earlier conversations about this slide.

Our usual process:
1. Look at the whole image and at native-resolution regions of the important areas (faces, skin, highlights, shadows, edges). Then set the global Camera Raw adjustments: white balance, exposure and tone, presence, and only small amounts of sharpening and noise reduction. Fix the framing if needed (crop, straighten). Show me the result with a before-and-after view and ask me to approve or change it.
2. When I approve, call start_photoshop_editing. For the faces, make a mask from ellipses over the faces, limited to skin tones. Check the overlay; refine it until it covers the faces without spilling onto clothes, hair or background. Then apply a local adjustment through it and iterate on the amounts using native-resolution regions. Ask me to approve.
3. Start the DustMagic handoff in interactive mode. I clean the image in DustMagic, then tell you when I'm done; then call dustmagic_finish.
4. Show me the final before and after, whole and in regions. When I approve, call save_and_export and tell me the verification result.

Rules: call one tool at a time. If a tool says Photoshop is busy or editing is blocked, call session_status and wait; never repeat an edit blindly. Region and ellipse coordinates are percentages of the current image. If I tell you I did something by hand, record it with log_manual_operation (creative = a judgement; mechanical = a click, menu, save or file step). At each approval point, show your evidence and say briefly what you changed and why. Start with session_status.
```

**While it runs**

- Answer ChatGPT's approval questions as you normally would. Each request you make counts as one creative decision.
- Don't change the PhotoBridge working document in Photoshop by hand. If you do, tell ChatGPT: PhotoBridge will refuse to edit until the change is adopted.
- In DustMagic: clean as usual, click **Save Brushed Image**, then **Return to Photoshop**. Then tell ChatGPT you're done.
- Note anything you do by hand outside the chat, such as a dialog you had to dismiss or a window you had to switch to.

The service records every tool call, its time and size, and the safeguard's events, in `~/PhotoBridgeTrials/stage-d/log/`.

## Part 4. Finish

1. Note the time.
2. Press Control-C in both Terminal windows. The second should say the key file was deleted.
3. Turn off or remove the Stage D connection in ChatGPT.
4. Tell Claude Code you're finished, with any manual steps you noted. Claude Code then:
   - counts tool calls, iterations, previews and preview times;
   - checks the files;
   - prepares your blind comparison of the new JPEG with the December 15 JPEG, whole image and native regions, labeled A and B at random.

Close the PhotoBridge working document only when Claude Code asks; it is saved as part of `save_and_export`.
