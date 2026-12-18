import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_ACTIVE = 50;
const MAX_LEGACY = 30;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

async function main() {
  const res = await fetch('https://openrouter.ai/api/v1/models');
  if (!res.ok) throw new Error(`OpenRouter API error: ${res.status}`);
  const { data } = await res.json();

  const now = Date.now();
  const activeModels = (data || [])
    .sort((a, b) => (b.created || 0) - (a.created || 0))
    .slice(0, MAX_ACTIVE)
    .map((m) => {
      const createdMs = (m.created || 0) * 1000;
      const isNew = createdMs > 0 && now - createdMs <= THIRTY_DAYS_MS;
      const isFree =
        m.id.endsWith(':free') ||
        (Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0);

      const caps = [];
      if (m.architecture?.modality?.includes('image')) caps.push('Vision');
      if (m.supported_parameters?.includes('tools')) caps.push('Tool Calling');
      if (m.supported_parameters?.includes('reasoning')) caps.push('Reasoning');
      if (m.supported_parameters?.includes('structured_outputs')) caps.push('Structured Output');

      const providerRaw = m.id.split('/')[0] || 'Unknown';
      const provider = providerRaw.charAt(0).toUpperCase() + providerRaw.slice(1);
      const isCoding = /coder|code|codestral|devstral|starcoder|r1|deepseek/i.test(m.id);
      const isDedicatedVision = /vl|vision|ocr|pixtral|llava|qvq|internvl/i.test(m.id);
      const isImageGen =
        m.architecture?.output_modalities?.includes('image') ||
        /flux|stable-diffusion|sdxl|dall-e|imagen|seedream|recraft|gpt-image/i.test(m.id);
      const category = isImageGen ? 'image' : isCoding ? 'coding' : isDedicatedVision ? 'vision' : 'text';

      return {
        id: m.id,
        name: m.name || m.id,
        provider,
        category,
        status: isNew ? 'New' : 'Active',
        contextWindow: m.context_length ?? null,
        maxOutputTokens: m.top_provider?.max_completion_tokens ?? null,
        freeTierQuota: isFree ? 'Free via OpenRouter / 0 cost per token' : 'Paid API / provider tier',
        isFree,
        codingOptimized: isCoding,
        capabilities: caps,
        releaseDate: createdMs
          ? new Date(createdMs).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10),
        docsUrl: `https://openrouter.ai/${m.id}`,
      };
    });

  const legacyPath = path.resolve('scripts/legacy-models.json');
  const legacyRaw = await fs.readFile(legacyPath, 'utf-8');
  const legacyModels = JSON.parse(legacyRaw).slice(0, MAX_LEGACY);

  const payload = {
    lastSynced: new Date().toISOString(),
    models: [...activeModels, ...legacyModels],
  };

  const outPath = path.resolve('public/data/models.json');
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf-8');
  console.log(`Synced ${activeModels.length} active + ${legacyModels.length} legacy models.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
