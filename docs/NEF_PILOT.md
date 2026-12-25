# Nikon NEF pilot

Everything here uses a test library with copies of five photos. Your real library and database aren't touched.

| Photo | Why it's here |
|---|---|
| `_DSC1302` | Well-exposed landscape |
| `_DSC1612` | High-contrast waterfall |
| `_DSC1299` | Faces in shade |
| `_DSC4430` | High ISO (1600), taken upright |
| `_DSC1561` | Already good |

## Start

1. In the PhotoBridge iTerm window, click the **upper** half and press **Control-C**. The service stops. If the PhotoBridge app offers **Start Again**, choose **Not Now**. Leave the lower half (the tunnel) alone.
2. Still in the upper half, paste this and press Return:

   ```bash
   ~/PhotoBridgeTrials/nef-pilot/pilot.sh
   ```

3. The test Tedography opens at `http://127.0.0.1:3100`. Sign in as **Pilot**. The PIN is in `~/PhotoBridgeTrials/nef-pilot/test-pin.txt`. Use this address, not `localhost`, so your real Tedography stays signed in.

## New ChatGPT plugin (once)

One tool changed, and ChatGPT's Refresh hasn't been reliable.

1. In a separate Terminal window:

   ```bash
   cd ~/src/photobridge/experiments/stage-d && pnpm signin open
   ```

2. Within 10 minutes, add a new plugin in ChatGPT the way you made P 20 (Tunnel, OAuth) and approve it.
3. Disconnect P 20, and start a new chat from the new plugin.

You keep using this plugin after the pilot.

## Part 1: attach the NEFs

1. In the test Tedography, open **Import** and click **Attach Nikon RAW Files…**.
2. Enter `/Users/tedshaffer/PhotoBridgeTrials/nef-pilot/NEF source` and click **Find**.
3. Check the five pairs and click **Attach**.

## Part 2: one photo

1. Add `_DSC1299` to the Edit Queue and export it.
2. In ChatGPT: "Edit _DSC1299". Review, then approve with the code.
3. Click **Import Edited Files**, then tell ChatGPT "Imported".
4. Select the photo and try **Display History…**: restore the original, then the edit.
5. Try **Continue Photoshop Edit**: make a small change and follow the steps it shows.

## Part 3: the other four as a batch

1. Add the other four to the Edit Queue and export them.
2. In ChatGPT: "Edit these as a batch: _DSC1302, _DSC1612, _DSC4430, _DSC1561. I'll be away until they're ready."
3. When you're back, say so, and finish each one as ChatGPT presents it.

## What to look for

- Is each edit better than the JPEG you already had? `_DSC4430`'s JPEG was cropped and color-corrected; ChatGPT doesn't see that.
- Does ChatGPT leave `_DSC1561` mostly alone?
- Is the noise in `_DSC4430` acceptable? If not, try AI Denoise by hand in Camera Raw on a copy.

## Finish

1. Press **Control-C** in the upper half. The test Tedography stops too.
2. Click PhotoBridge in the Dock and choose **Start Again**. It works on your real library again.

Then tell Claude Code how it went.
