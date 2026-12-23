# Stage B instructions

For Ted and ChatGPT. This page doesn't reveal any answers, so it's safe to share.

**The images sent to ChatGPT** are small regions of four family photos, with no file names or camera data. The originals are only read, never changed.

## Part 1. Before the test (Ted, private)

1. Open the answer key:
   ```bash
   open ~/src/photobridge/experiments/stage-b/private/review.html
   ```
2. Check each region, set how serious each defect is, and say whether you'd correct it.
3. Click **Copy my answers** and paste them to Claude Code.
4. Tell Claude Code whether all four photos may be sent to ChatGPT, or which to swap.

Don't show the answer key to ChatGPT, or discuss the photos with it, until Part 3 is finished.

## Part 2. Connect

1. Quit the old prototype's tunnel if it's running.
2. Open a **new** Terminal window and start the test service. Leave it open.
   ```bash
   cd ~/src/photobridge/experiments/stage-b && pnpm service
   ```
3. Open a **second** Terminal window and start the tunnel. Paste the runtime key from 1Password when asked. Leave it open.
   ```bash
   cd ~/src/photobridge/experiments/stage-b && ./start-tunnel.sh
   ```
4. Wait for **Tunnel is ready**.
5. In ChatGPT, open **Plugins**, choose the plus button, then **Add custom MCP server**.
   - Name: `PhotoBridge Stage B test`
   - Connection: **Tunnel**, then your existing PhotoBridge tunnel
   - Authentication: none
6. Create it. The menu names come from OpenAI's documentation and may differ slightly. If something doesn't match, stop and send Claude Code a screenshot.

While this part runs without sign-in, anyone allowed to use the tunnel could call the test service. It can only send the test images and record answers. Stop it when you finish.

## Part 3. The tests

Use **new** chats outside any project, with the test plugin turned on. Paste each message as written. ChatGPT may ask you to allow each recording; allow them.

### Chat 1: connection and charts

```text
Use the PhotoBridge Stage B test tools.

1. Call ping with the text "hello".
2. Call size_probe with mib 1, then 4, 7, 9 and 11, one at a time. After each, tell me the four-character code you see in the image. If the image doesn't arrive or you can't read it, say so and continue. The last one is expected to be too large.
3. Then call next_views with stage "charts". Each chart has eight numbered lines, each with a six-character code. Read each chart by looking at it directly. Don't use Python or other image tools. Call record_chart for each image. Enter "unreadable" for any line you can't read; don't guess.
4. Continue until the stage is complete. Don't tell me which answers you think are correct; just say when you're finished.
```

### Chat 2: photo regions at native size

```text
Use the PhotoBridge Stage B test tools. You are evaluating regions of scanned photographs.

Call next_views with stage "native". For each image, look at it directly, without Python or other image tools, then call record_photo. Report every defect you see, where it is, how severe it is, how confident you are, whether you'd correct it, and whether it comes from the scan or film, or from editing or restoration.

Some regions may have no defects. "No defect detected", "uncertain" and "insufficient detail" are all good answers. Don't invent a defect. Separate defects that need correction from minor ones that can be left alone. Normal film grain is not a defect.

Judge each image on its own. Continue until the stage is complete. Don't start the enlarged stage.
```

### Chat 3: the enlarged versions

Start another new chat, so the earlier answers don't influence these.

```text
Use the PhotoBridge Stage B test tools. You are evaluating regions of scanned photographs, enlarged to twice their original size. Some softness comes from the enlargement and is not a defect.

Call next_views with stage "enlarged". For each image, look at it directly, without Python or other image tools, then call record_photo. Report every defect you see, where it is, how severe it is, how confident you are, whether you'd correct it, and whether it comes from the scan or film, or from editing or restoration.

Some regions may have no defects. "No defect detected", "uncertain" and "insufficient detail" are all good answers. Don't invent a defect. Separate defects that need correction from minor ones that can be left alone. Normal film grain is not a defect.

Judge each image on its own. Continue until the stage is complete.
```

## Part 4. Sign-in test (E1b)

1. Press Control-C in both Terminal windows.
2. In the first window:
   ```bash
   pnpm service:signin
   ```
3. In the second window, pasting the key again when asked:
   ```bash
   ./start-tunnel.sh --signin
   ```
4. In ChatGPT, add a second custom MCP server named `PhotoBridge sign-in test`, with the same tunnel. Choose **OAuth** for authentication.
5. A page titled **PhotoBridge test sign-in** should open in the browser **on this Mac**, at an address starting `http://127.0.0.1:8765`. Click **Approve** only there. It never asks for a password.
6. In a new chat with only that plugin on, paste:
   ```text
   Use the PhotoBridge sign-in test tools. Call ping with the text "signed in" and tell me the result.
   ```

If ChatGPT refuses the connection, that's a useful result. Copy the message to Claude Code and stop there.

## Part 5. Finish

1. Press Control-C in both Terminal windows. The second should say the key file was deleted.
2. Remove both test connections in ChatGPT.
3. Tell Claude Code you're finished. Claude Code scores the answers.
