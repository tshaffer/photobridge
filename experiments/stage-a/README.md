# Stage A experiments

Test code only, not production code. Everything runs on this Mac: no ChatGPT, real key, Photoshop or photos.

Needs Node 24, pnpm, and tunnel-client v0.0.23 in `~/Downloads/photobridge-tunnel-client/` (or set `TUNNEL_CLIENT` to its full path).

```bash
cd ~/src/photobridge/experiments/stage-a && pnpm install --frozen-lockfile && pnpm typecheck && pnpm test
```

| File | Experiment |
|---|---|
| `t1.test.ts` | TypeScript server over stdio and HTTP |
| `e7.test.ts` | Whether the tunnel client passes on its key (dummy key, fake control plane) |
| `e1a.test.ts` | Which tokens the HTTP server accepts |

Results are in [docs/STATUS.md](../../docs/STATUS.md).
