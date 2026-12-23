# Stage B experiments

Test code only. Instructions for running the session: [docs/STAGE_B_INSTRUCTIONS.md](../../docs/STAGE_B_INSTRUCTIONS.md).

| Command | What it does |
|---|---|
| `pnpm install --frozen-lockfile` | Installs the same pinned packages as Stage A |
| `pnpm charts` / `pnpm regions` | Prepares the images. Refused once answers exist |
| `pnpm test` | Rehearses everything on this Mac with a dummy key |
| `pnpm service` / `pnpm service:signin` | Starts the test service |
| `./start-tunnel.sh [--signin]` | Connects the tunnel |
| `pnpm score` | Scores the answers. Refused until every image is answered |

`private/` holds the images, answer key and results. Git ignores it. The files there record each image's source size, sent size, format, quality, payload and timing. Timing is measured on this Mac and excludes what ChatGPT does after receiving the image.
