# Contributing to OpenModel

1. **Models:** Add notable legacy models to `scripts/legacy-models.json` or update `scripts/fetch-models.mjs`.
2. **Platforms:** Add free routers, local runners, or open-source agents to `public/data/platforms.json`.
3. **Checklist before PR:**
   - Valid JSON with unique `id`
   - No API keys or `.env` files
   - `npm run build` passes cleanly
