# Stage D experiments

The experimental service for repeating real editing sessions with ChatGPT. Instructions: [docs/STAGE_D_INSTRUCTIONS.md](../../docs/STAGE_D_INSTRUCTIONS.md).

| File | What it is |
|---|---|
| `guard.ts` | The delayed-command safeguard. Every Photoshop edit carries document identity, expected history state, expiry and an operation ID, all checked inside Photoshop. One edit at a time; editing blocked after a timeout until the outcome is known; verified afterwards |
| `sidecar.ts` | Edits the Camera Raw sidecar in place (sliders, geometry), so manual Camera Raw changes are kept |
| `session.ts` | The session: RAW revisions, renders and previews, the explicit Photoshop transition, masks, local adjustments, DustMagic handoff, undo, export and verification |
| `tools.ts` | The MCP tools (21), narrowly scoped |
| `service.ts`, `signin.ts`, `start-tunnel.sh` | The service, always behind the throwaway local sign-in, and the tunnel. Adapted from Stage B |
| `setup.ts` | Makes a session: a read-only ARW copy and SlideScan's starting sidecar. Refuses any other sidecar content and reused names |
| `safeguard.ts` | Safeguard tests with Photoshop busy (unattended) |
| `safeguard-dialog.ts` | Safeguard test with a dialog open (needs Ted) |
| `rehearse.ts` | Runs a whole session through the tools locally, only on a `rehearsal-*` session |
| `revise.ts` | Revises a delivered photo: a new session from a copy of its master PSD (`revise-test.ts`, needs Photoshop) |
| `tidy.ts` | Clears a session's large working files once `check_import` has verified the import |
| `probe-sidecar.ts` | Checks that Camera Raw applies sliders added to SlideScan's minimal sidecar |

Sessions live in `~/PhotoBridgeTrials/stage-d/<session>/`:

| Folder or file | Contents |
|---|---|
| `work/` | The ARW copy, its sidecar and the working PSD |
| `before/` | Comparison renders |
| `previews/` | Every image sent to ChatGPT |
| `dustmagic/` | Handoff TIFFs |
| `out/` | Final JPEGs |
| `state.json` | The session's state |

After a verified import, `tidy.ts` deletes the images in `work/`, `before/`, `dustmagic/`, `out/` and `review/`. Tests must not take pictures from delivered sessions: use the undelivered ones (`dsc06763-d9`, `img7171-d10`, `img8726-d3`, `img4436-d7`).

`active.json` names the session the service uses. Records are in `log/`.

## Timing

`npx tsx timing.ts <session>` splits a session's time into PhotoBridge processing, ChatGPT, and Ted (after each `waiting_for_ted` call, by kind). `timing-test.mts` checks the tool on a scratch copy (run with `STAGE_D_DIR` set to it).
