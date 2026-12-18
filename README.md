# OPEN model

Zero-cost, daily-updated AI model tracker monitoring free quotas, context limits, and open-source coding agents.

## Features
- **Zero-Cost Static Architecture:** Cached in `localStorage` (24h) and synced once daily via GitHub Actions.
- **Categorized Models:** Filter by `Text / Chat`, `Coding`, `Image Gen`, `Vision`, `Free Tier`, `New`, or `Legacy`.
- **Personalized Install Guide:** Click any model for copy-ready commands (`OpenCode`, `OpenRouter API`, `Ollama`, `ComfyUI / A1111`, `Python / curl`).
- **Light & Dark Liquid Glass:** Warm parchment light mode and frosted dark orange liquid glass mode.

## Quick Local Setup
```bash
npm install
npm run dev
```

## Daily Auto-Update (GitHub Actions)
`.github/workflows/update-models.yml` runs at `00:00 UTC` daily, executes `scripts/fetch-models.mjs` (capped at 50 active + 30 legacy models), and commits `public/data/models.json`.
- Enable **Settings → Actions → General → Workflow permissions → Read and write permissions**.

## Free Deployment
- **Vercel / Netlify:** Build command `npm run build`, output directory `dist`.
- **GitHub Pages:** Run `npm run build` and publish `dist/`.

## Contributing
1. Fork the repo and add or update entries in `public/data/platforms.json` or `scripts/legacy-models.json`.
2. Run `npm run build` to verify types and bundle.
3. Open a Pull Request.

## Disclaimer
All model names, provider names, and trademarks belong to their respective owners. OPEN model is an independent, unofficial open-source tracker and is not affiliated with any listed AI provider. Free quotas and limits change frequently—always verify on the provider's official documentation.
