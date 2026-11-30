# Step 5 — Ship & iterate

## Performance
- [ ] `DETAIL` scales all counts (phones ≈ 0.45); shells and shadow map smaller on mobile.
- [ ] Everything repetitive is instanced; one draw call per kind.
- [ ] Animation on the GPU where possible; CPU per-frame work is small (a few matrices).
- [ ] Test `?detail=0.3` renders correctly (software rendering is the worst case).

## Mobile
- [ ] Portrait screens (`aspect < 0.9`): the card turns a quarter (`turn.rotation.z = -PI/2`), fit recomputed, drag axes mapped through the turn.
- [ ] Touch: drag, pinch-zoom, tap targets big enough.
- [ ] Screenshot at 390×844 (`node scripts/shot.cjs <out> front,back 0.3 --mobile`).

## Function
- [ ] Links in `CONFIG.links` correct; click targets (`hits`) open them; footer links mirror them
      (so links work even without interacting with 3D).
- [ ] QR target in `CONFIG.qrUrl`; screenshot the back straight on and run
      `node scripts/qr-check.cjs back.png` (needs `npm i pngjs jsqr` in a scratch folder, run with `NODE_PATH=<scratch>/node_modules`).
      If it fails: more modules contrast, larger module size, ECC 'M' or 'L', quiet zone. Then ask
      the user to scan it with a real phone.
- [ ] Page `<title>`, meta description, favicon.

## Deploy
- [ ] `npm run build` passes.
- [ ] Commit + push to the GitHub repo; Vercel (framework: vite, output: dist) auto-deploys from main.
- [ ] Confirm the production deployment is READY (Vercel MCP `list_deployments`) and open the live URL.

## Iterate loop for later requests
plan (1–2 lines, where it goes, size, behaviour) → build → screenshot + crop → user approves → push → confirm READY.
Bigger/visible beats realistic: creatures usually need to be 1.5–3× their "true" scale to read at full-card view.
