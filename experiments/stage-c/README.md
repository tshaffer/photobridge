# Stage C experiments

Camera Raw, Photoshop and DustMagic, on copies in `~/PhotoBridgeTrials/stage-c/`. Results are in [docs/STATUS.md](../../docs/STATUS.md); the plan is in [docs/REVISED_PLAN.md](../../docs/REVISED_PLAN.md).

- `ps.ts`: runs ExtendScript in Photoshop 2027 through osascript, as the prototype does. Closes only documents it opened.
- `cr.ts`: fingerprint checks (stop on any change), sidecar editing, scripted open and exports, measurements.
- `probe.ts`: first open of the ARW with dialogs off.
- `r1.ts`, `r1-crop.ts`: settings and geometry. `r2.ts`: preview cycle. `r3.ts`, `r3-check.ts`: masks (`npx tsx r3.ts scratch` for AI masks from scratch). `r6.ts`: output files. `r7.ts`: coordinate mapping.
- `r3b.ts`: Camera Raw Filter and raw Smart Objects (Ted present). `r4.ts [--regions]`, `r4-blind.ts`: Photoshop face mask. `r5-direct.ts manual|auto|cancel`: DustMagic handoff (`r5.ts` uses DustMagic's own script, which fails). `e5.ts`: busy states. `safety.ts e3|e4`: PSD view timing, timeout and error recovery. `e6.ts`: Photoshop Beta running alongside.

Before running: Photoshop 2027 is open, and `log/originals.sha256` and `log/copies.sha256` exist in the test folder. Run with `npx tsx <file>`.
