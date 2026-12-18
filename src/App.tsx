import { useEffect, useMemo, useState } from 'react';
import type { AIModel, ModelCategory, ModelsPayload, PlatformEntry } from './types';

type Tab = 'models' | 'platforms' | 'archive';
type FilterChip = 'All' | 'Text / Chat' | 'Coding' | 'Image Gen' | 'Vision' | 'Free Tier' | 'New' | 'Legacy';
type SortOption = 'Newest First' | 'Largest Context Window' | 'Alphabetical' | 'Free Only First';
type ModalPlatform = 'OpenCode' | 'OpenRouter API' | 'Ollama (Local)' | 'ComfyUI / Automatic1111' | 'Python / curl';

const CATEGORY_META: Record<ModelCategory, { label: string; icon: string; badgeClass: string }> = {
  text: {
    label: 'Text / Chat',
    icon: '💬',
    badgeClass: 'text-[#8B5A2B] dark:text-[#F5C19E]',
  },
  coding: {
    label: 'Coding',
    icon: '⌨',
    badgeClass: 'text-[#C96442] dark:text-[#F59E6C]',
  },
  image: {
    label: 'Image Gen',
    icon: '🎨',
    badgeClass: 'text-amber-700 dark:text-amber-300',
  },
  vision: {
    label: 'Vision',
    icon: '👁',
    badgeClass: 'text-emerald-700 dark:text-emerald-300',
  },
};

function getInstallGuide(model: AIModel, platform: ModalPlatform): { supported: boolean; note?: string; code: string } {
  const isImage = model.category === 'image';
  const isProprietary = !model.isFree || /openai|anthropic|google/i.test(model.provider);

  if (platform === 'OpenCode') {
    if (isImage) {
      return {
        supported: false,
        note: 'OpenCode is a text/coding agent and does not generate images directly. Use ComfyUI / Automatic1111 or Hugging Face Inference.',
        code: `# Recommended: run ${model.name} via Hugging Face or ComfyUI`,
      };
    }
    return {
      supported: true,
      code: `# Install OpenCode (MIT)\nnpm i -g opencode-ai\n\n# Run with ${model.name}\nopencode --model openrouter/${model.id}`,
    };
  }

  if (platform === 'OpenRouter API') {
    if (isImage) {
      return {
        supported: false,
        note: 'OpenRouter focuses on text/vision LLMs. Use ComfyUI / Automatic1111 or Hugging Face Inference for image generation.',
        code: `# Check ${model.docsUrl}`,
      };
    }
    return {
      supported: true,
      code: `curl https://openrouter.ai/api/v1/chat/completions \\\n  -H "Authorization: Bearer $OPENROUTER_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"${model.id}","messages":[{"role":"user","content":"Hello!"}]}'`,
    };
  }

  if (platform === 'Ollama (Local)') {
    if (isImage || isProprietary) {
      return {
        supported: false,
        note: isImage
          ? 'Ollama does not run diffusion image models. Use ComfyUI / Automatic1111.'
          : `${model.provider} proprietary/API-only models cannot be pulled locally in Ollama. Use OpenRouter API or OpenCode.`,
        code: `# Closest supported free platform: OpenRouter API / OpenCode`,
      };
    }
    const ollamaTag = model.id.split('/')[1]?.replace(':free', '') || 'llama3.3';
    return {
      supported: true,
      code: `# Pull and run locally with Ollama\nollama pull ${ollamaTag}\nollama run ${ollamaTag}`,
    };
  }

  if (platform === 'ComfyUI / Automatic1111') {
    if (!isImage) {
      return {
        supported: false,
        note: 'ComfyUI / Automatic1111 is for image generation models. Use OpenCode, OpenRouter API, or Ollama for text/coding/vision.',
        code: `# Switch to OpenCode or OpenRouter API for ${model.name}`,
      };
    }
    return {
      supported: true,
      code: `# Download weights from Hugging Face\ngit lfs install\ngit clone https://huggingface.co/${model.id} ComfyUI/models/checkpoints/${model.id.split('/')[1]}`,
    };
  }

  // Python / curl
  if (isImage) {
    return {
      supported: true,
      code: `curl -X POST https://api-inference.huggingface.co/models/${model.id} \\\n  -H "Authorization: Bearer $HF_TOKEN" \\\n  -H "Content-Type: application/json" \\\n  -d '{"inputs":"A warm minimalist workspace"}' --output out.png`,
    };
  }
  return {
    supported: true,
    code: `from openai import OpenAI\n\nclient = OpenAI(base_url="https://openrouter.ai/api/v1", api_key="YOUR_KEY")\nres = client.chat.completions.create(\n  model="${model.id}",\n  messages=[{"role": "user", "content": "Hello!"}]\n)\nprint(res.choices[0].message.content)`,
  };
}

const CACHE_KEY = 'open_model_cache_v2';
const REFRESH_COOLDOWN_KEY = 'open_model_last_manual_refresh';
const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
const PAGE_SIZE = 12;

function LogoIcon({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={`${className} shrink-0 dark:drop-shadow-[0_0_6px_rgba(232,122,72,0.3)]`}
      aria-hidden="true"
    >
      <path
        d="M25 12H21a5 5 0 0 0-5 5v30a5 5 0 0 0 5 5h4"
        className="stroke-[#C96442] dark:stroke-[#E87A48]"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M39 12h4a5 5 0 0 1 5 5v30a5 5 0 0 1-5 5h-4"
        className="stroke-[#C96442] dark:stroke-[#E87A48]"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M25 25C10 25 10 41 25 41C32 41 32 23 39 23C54 23 54 39 39 39"
        className="stroke-[#C96442] dark:stroke-[#F59E6C]"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function formatTokens(n: number | null): string | null {
  if (n === null || n === undefined) return null;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

export default function App() {
  const [dark, setDark] = useState(false);
  const [tab, setTab] = useState<Tab>('models');
  const [models, setModels] = useState<AIModel[]>([]);
  const [lastSynced, setLastSynced] = useState<string>('');
  const [platforms, setPlatforms] = useState<PlatformEntry[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterChip>('All');
  const [sortBy, setSortBy] = useState<SortOption>('Newest First');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [cooldownMsg, setCooldownMsg] = useState('');
  const [selectedModel, setSelectedModel] = useState<AIModel | null>(null);
  const [modalPlatform, setModalPlatform] = useState<ModalPlatform>('OpenCode');
  const [copied, setCopied] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawer, setMobileDrawer] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const loadModels = async (bypassCache = false) => {
    if (!bypassCache) {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as { fetchedAt: number; payload: ModelsPayload };
          if (Date.now() - parsed.fetchedAt < TWENTY_FOUR_HOURS) {
            setModels(parsed.payload.models);
            setLastSynced(parsed.payload.lastSynced);
            return;
          }
        } catch {
          // ignore corrupted cache
        }
      }
    }
    const res = await fetch('/data/models.json');
    const payload: ModelsPayload = await res.json();
    setModels(payload.models);
    setLastSynced(payload.lastSynced);
    setLoading(false);
    localStorage.setItem(CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), payload }));
  };

  useEffect(() => {
    loadModels().finally(() => setLoading(false));
    fetch('/data/platforms.json')
      .then((r) => r.json())
      .then(setPlatforms)
      .catch(() => {});
  }, []);

  const handleManualRefresh = async () => {
    const last = Number(localStorage.getItem(REFRESH_COOLDOWN_KEY) || 0);
    const remaining = ONE_HOUR - (Date.now() - last);
    if (remaining > 0) {
      const mins = Math.ceil(remaining / 60000);
      setCooldownMsg(`Cooldown active (${mins}m left)`);
      setTimeout(() => setCooldownMsg(''), 3000);
      return;
    }
    localStorage.setItem(REFRESH_COOLDOWN_KEY, String(Date.now()));
    await loadModels(true);
    setCooldownMsg('Refreshed from static cache');
    setTimeout(() => setCooldownMsg(''), 2500);
  };

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return models
      .filter((m) => {
        if (filter === 'Text / Chat' && m.category !== 'text') return false;
        if (filter === 'Coding' && !(m.category === 'coding' || m.codingOptimized)) return false;
        if (filter === 'Image Gen' && m.category !== 'image') return false;
        if (filter === 'Vision' && m.category !== 'vision') return false;
        if (filter === 'Free Tier' && !m.isFree) return false;
        if (filter === 'New' && m.status !== 'New') return false;
        if (filter === 'Legacy' && m.status !== 'Legacy / Deprecated') return false;
        if (!q) return true;
        return (
          m.name.toLowerCase().includes(q) ||
          m.provider.toLowerCase().includes(q) ||
          m.capabilities.some((c) => c.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'Newest First') return b.releaseDate.localeCompare(a.releaseDate);
        if (sortBy === 'Largest Context Window') return (b.contextWindow ?? 0) - (a.contextWindow ?? 0);
        if (sortBy === 'Alphabetical') return a.name.localeCompare(b.name);
        if (sortBy === 'Free Only First') return Number(b.isFree) - Number(a.isFree);
        return 0;
      });
  }, [models, search, filter, sortBy]);

  const visibleModels = filteredModels.slice(0, visibleCount);

  const filterCounts = useMemo(() => {
    const counts: Record<FilterChip, number> = {
      All: models.length,
      'Text / Chat': models.filter((m) => m.category === 'text').length,
      Coding: models.filter((m) => m.category === 'coding' || m.codingOptimized).length,
      'Image Gen': models.filter((m) => m.category === 'image').length,
      Vision: models.filter((m) => m.category === 'vision').length,
      'Free Tier': models.filter((m) => m.isFree).length,
      New: models.filter((m) => m.status === 'New').length,
      Legacy: models.filter((m) => m.status === 'Legacy / Deprecated').length,
    };
    return counts;
  }, [models]);

  return (
    <div className="min-h-screen relative flex">
      {/* Ambient Orbs for Dark Mode Liquid Glass */}
      <div className="ambient-orbs" aria-hidden="true">
        <div className="orb orb-1" />
        <div className="orb orb-2" />
        <div className="orb orb-3" />
      </div>

      {/* Mobile Drawer Backdrop */}
      {mobileDrawer && (
        <div
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs md:hidden"
          onClick={() => setMobileDrawer(false)}
        />
      )}

      {/* Collapsible Left Sidebar */}
      <aside
        className={`fixed md:sticky top-0 left-0 z-40 h-screen shrink-0 transition-all duration-300 flex flex-col justify-between p-4 glass-surface border-r ${
          mobileDrawer ? 'translate-x-0 w-60' : '-translate-x-full md:translate-x-0'
        } ${sidebarOpen ? 'md:w-60' : 'md:w-0 md:p-0 md:overflow-hidden md:border-none'}`}
      >
        <div className="space-y-6 overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <LogoIcon className="w-8 h-8" />
              <div>
                <h1 className="text-base font-semibold tracking-tight text-[#2B2623] dark:text-[#F6EDE6] leading-none">
                  <span className="text-[#C96442] dark:text-[#E87A48]">[</span>{' '}
                  <span className="font-bold">OPEN</span>{' '}
                  <span className="font-normal">model</span>{' '}
                  <span className="text-[#C96442] dark:text-[#E87A48]">]</span>
                </h1>
                <p className="text-[10px] font-mono text-[#6E655E] dark:text-[#A8988E] mt-1">
                  v1.0 • Open Source
                </p>
              </div>
            </div>
            <button
              onClick={() => setMobileDrawer(false)}
              className="md:hidden glass-chip rounded-lg px-2 py-1 text-xs"
            >
              ✕
            </button>
          </div>

          <nav className="space-y-1">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#6E655E] dark:text-[#A8988E] px-2 mb-1.5">
              Views
            </div>
            {(
              [
                ['models', 'Live & Legacy Models'],
                ['platforms', 'Free Platforms & Agents'],
                ['archive', 'Legacy Archive & Rules'],
              ] as [Tab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  setTab(key);
                  setMobileDrawer(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                  tab === key
                    ? 'bg-[#C96442] dark:bg-[#E87A48] text-white shadow-sm'
                    : 'text-[#6E655E] dark:text-[#C5B4A9] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {tab === 'models' && (
            <div className="space-y-1">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#6E655E] dark:text-[#A8988E] px-2 mb-1.5">
                Categories
              </div>
              {(
                ['All', 'Text / Chat', 'Coding', 'Image Gen', 'Vision', 'Free Tier', 'New', 'Legacy'] as FilterChip[]
              ).map((chip) => (
                <button
                  key={chip}
                  onClick={() => {
                    setFilter(chip);
                    setVisibleCount(PAGE_SIZE);
                    setMobileDrawer(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                    filter === chip
                      ? 'bg-[#C96442]/15 dark:bg-[#E87A48]/20 text-[#C96442] dark:text-[#F59E6C]'
                      : 'text-[#6E655E] dark:text-[#C5B4A9] hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <span>{chip}</span>
                  <span className="font-mono text-[11px] opacity-75">{filterCounts[chip]}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {lastSynced && (
          <div className="pt-3 border-t border-[#E5DDD0] dark:border-[rgba(255,168,120,0.14)] text-[10px] font-mono text-[#6E655E] dark:text-[#A8988E] whitespace-nowrap truncate">
            Synced: {new Date(lastSynced).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} · {new Date(lastSynced).toISOString().slice(11, 16)} UTC
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="relative z-10 flex-1 min-w-0 max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Minimal Top Bar */}
        <header className="glass-surface rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              if (window.innerWidth < 768) setMobileDrawer((o) => !o);
              else setSidebarOpen((o) => !o);
            }}
            className="glass-chip glass-interactive rounded-xl px-2.5 py-1.5 text-xs font-medium"
            title="Toggle Sidebar"
          >
            ☰
          </button>

          <div className={`flex items-center gap-1.5 ${sidebarOpen ? 'md:hidden' : 'flex'}`}>
            <LogoIcon className="w-5 h-5" />
            <span className="text-xs font-semibold text-[#2B2623] dark:text-[#F6EDE6] whitespace-nowrap">
              <span className="font-bold">OPEN</span> model
            </span>
          </div>

          {tab === 'models' && (
            <>
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="Search models, providers, capabilities..."
                className="glass-chip rounded-xl px-3.5 py-1.5 text-xs flex-1 min-w-[180px] outline-none focus:ring-2 focus:ring-[#C96442] dark:focus:ring-[#E87A48] placeholder:text-[#6E655E]/70 dark:placeholder:text-[#A8988E]"
              />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="glass-chip rounded-xl px-2.5 py-1.5 text-xs outline-none"
              >
                <option value="Newest First">Newest First</option>
                <option value="Largest Context Window">Largest Context</option>
                <option value="Alphabetical">Alphabetical</option>
                <option value="Free Only First">Free Only First</option>
              </select>
              <button
                onClick={() => setViewMode((v) => (v === 'cards' ? 'table' : 'cards'))}
                className="hidden md:inline-flex items-center glass-chip glass-interactive rounded-xl px-3 py-1.5 text-xs font-medium"
              >
                {viewMode === 'cards' ? 'Table' : 'Grid'}
              </button>
            </>
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={handleManualRefresh}
              title="Refresh cached static JSON (1h cooldown)"
              className="glass-chip glass-interactive rounded-xl px-3 py-1.5 text-xs font-medium text-[#2B2623] dark:text-[#F6EDE6]"
            >
              {cooldownMsg || 'Refresh'}
            </button>
            <button
              onClick={() => setDark((d) => !d)}
              className="glass-chip glass-interactive rounded-xl px-3 py-1.5 text-xs font-medium text-[#C96442] dark:text-[#F59E6C] inline-flex items-center gap-1.5"
            >
              {dark ? (
                <>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
                  </svg>
                  Light
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                  Dark
                </>
              )}
            </button>
          </div>
        </header>

        {/* TAB 1: Live & Legacy Models */}
        {tab === 'models' && (
          <section className="space-y-5">
            {/* Loading State */}
            {loading ? (
              <div className="glass-surface rounded-2xl p-10 flex flex-col items-center justify-center gap-3">
                <LogoIcon className="w-9 h-9 animate-pulse" />
                <p className="text-xs font-mono text-[#6E655E] dark:text-[#A8988E]">Loading models...</p>
              </div>
            ) : viewMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleModels.map((m) => (
                  <article
                    key={m.id}
                    onClick={() => {
                      setSelectedModel(m);
                      setModalPlatform(m.category === 'image' ? 'ComfyUI / Automatic1111' : 'OpenCode');
                      setCopied(false);
                    }}
                    className="glass-surface glass-interactive rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-[#C96442] dark:text-[#F59E6C]">{m.provider}</span>
                            <span className={`glass-chip rounded-md px-1.5 py-0.5 text-[10px] font-medium ${(CATEGORY_META[m.category] ?? CATEGORY_META.text).badgeClass}`}>
                              {(CATEGORY_META[m.category] ?? CATEGORY_META.text).icon} {(CATEGORY_META[m.category] ?? CATEGORY_META.text).label}
                            </span>
                          </div>
                          <h2 className="font-serif text-lg font-semibold leading-snug mt-0.5">{m.name}</h2>
                        </div>
                        <span
                          className={`glass-chip rounded-lg px-2 py-0.5 text-[11px] font-medium shrink-0 ${
                            m.status === 'New'
                              ? 'text-[#C96442] dark:text-[#F59E6C]'
                              : m.status === 'Legacy / Deprecated'
                              ? 'text-[#6E655E] dark:text-[#9E8E84]'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {m.status}
                        </span>
                      </div>

                      {m.category === 'image' && m.imageLimits ? (
                        <div className="glass-chip rounded-xl p-2 text-xs">
                          <div className="text-[#6E655E] dark:text-[#A8988E]">Image Resolution &amp; Cap</div>
                          <div className="font-mono font-semibold mt-0.5">{m.imageLimits}</div>
                        </div>
                      ) : (formatTokens(m.contextWindow) || formatTokens(m.maxOutputTokens)) ? (
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {formatTokens(m.contextWindow) && (
                            <div className="glass-chip rounded-xl p-2">
                              <div className="text-[#6E655E] dark:text-[#A8988E]">Context Window</div>
                              <div className="font-mono font-semibold mt-0.5">{formatTokens(m.contextWindow)}</div>
                            </div>
                          )}
                          {formatTokens(m.maxOutputTokens) && (
                            <div className="glass-chip rounded-xl p-2">
                              <div className="text-[#6E655E] dark:text-[#A8988E]">Max Output</div>
                              <div className="font-mono font-semibold mt-0.5">{formatTokens(m.maxOutputTokens)}</div>
                            </div>
                          )}
                        </div>
                      ) : null}

                      <p className="text-xs text-[#6E655E] dark:text-[#C5B4A9] line-clamp-2">
                        <span className="font-medium text-[#2B2623] dark:text-[#F6EDE6]">Free Quota:</span> {m.freeTierQuota}
                      </p>

                      <div className="flex flex-wrap gap-1.5">
                        {m.capabilities
                          .filter(
                            (cap) =>
                              !(m.category === 'vision' && cap === 'Vision') &&
                              !(m.category === 'image' && cap === 'Image Gen')
                          )
                          .map((cap) => (
                            <span key={cap} className="glass-chip rounded-lg px-2 py-0.5 text-[11px]">
                              {cap}
                            </span>
                          ))}
                      </div>
                    </div>

                    <div className="mt-auto pt-3 border-t border-[#E5DDD0] dark:border-[rgba(255,168,120,0.14)] flex items-center justify-between text-xs">
                      <span className="font-mono text-[#6E655E] dark:text-[#A8988E]">{m.releaseDate}</span>
                      {m.docsUrl && (
                        <a
                          href={m.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium text-[#C96442] dark:text-[#F59E6C] hover:underline"
                        >
                          Docs →
                        </a>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="glass-surface rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#E5DDD0] dark:border-[rgba(255,168,120,0.16)] text-xs text-[#6E655E] dark:text-[#B8A89E]">
                    <tr>
                      <th className="p-4">Model</th>
                      <th className="p-4">Status</th>
                      <th className="p-4">Context</th>
                      <th className="p-4">Max Output</th>
                      <th className="p-4">Free Tier Quota</th>
                      <th className="p-4">Released</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DDD0] dark:divide-[rgba(255,168,120,0.12)]">
                    {visibleModels.map((m) => (
                      <tr
                        key={m.id}
                        onClick={() => {
                          setSelectedModel(m);
                          setModalPlatform(m.category === 'image' ? 'ComfyUI / Automatic1111' : 'OpenCode');
                          setCopied(false);
                        }}
                        className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <td className="p-4">
                          <div className="font-medium">{m.name}</div>
                          <div className="text-xs text-[#6E655E] dark:text-[#A8988E]">
                            {m.provider} · {(CATEGORY_META[m.category] ?? CATEGORY_META.text).icon} {(CATEGORY_META[m.category] ?? CATEGORY_META.text).label}
                          </div>
                        </td>
                        <td className="p-4 text-xs">{m.status}</td>
                        <td className="p-4 font-mono text-xs">{formatTokens(m.contextWindow) ?? 'Limit varies'}</td>
                        <td className="p-4 font-mono text-xs">{formatTokens(m.maxOutputTokens) ?? 'Limit varies'}</td>
                        <td className="p-4 text-xs max-w-xs">{m.freeTierQuota}</td>
                        <td className="p-4 font-mono text-xs">{m.releaseDate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Empty State */}
            {filteredModels.length === 0 && (
              <div className="glass-surface rounded-2xl p-8 text-center space-y-2">
                <p className="text-sm font-medium">No models match your current search or filter.</p>
                <button
                  onClick={() => {
                    setSearch('');
                    setFilter('All');
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className="glass-chip glass-interactive rounded-xl px-3.5 py-1.5 text-xs font-medium text-[#C96442] dark:text-[#F59E6C]"
                >
                  Clear filters
                </button>
              </div>
            )}

            {/* Pagination */}
            {visibleCount < filteredModels.length && (
              <div className="flex justify-center pt-2">
                <button
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="glass-surface glass-interactive rounded-xl px-5 py-2.5 text-sm font-medium text-[#C96442] dark:text-[#F59E6C]"
                >
                  Load More ({filteredModels.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: Free Platforms & Open-Source Agents */}
        {tab === 'platforms' && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {platforms.map((p) => (
              <article key={p.id} className="glass-surface glass-interactive rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-serif text-xl font-semibold">{p.name}</h2>
                    <span className="glass-chip rounded-lg px-2.5 py-0.5 text-xs font-medium text-[#C96442] dark:text-[#F59E6C]">
                      {p.type}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-[#6E655E] dark:text-[#A8988E]">License: {p.license}</p>
                  <p className="text-sm text-[#2B2623] dark:text-[#EADFD7]">{p.freeTierDetails}</p>
                  <p className="text-xs text-[#6E655E] dark:text-[#B8A89E]">
                    <span className="font-medium">Supported:</span> {p.supportedModels}
                  </p>
                </div>
                <div className="flex gap-4 text-xs font-medium pt-2 border-t border-[#E5DDD0] dark:border-[rgba(255,168,120,0.14)]">
                  <a href={p.url} target="_blank" rel="noreferrer" className="text-[#C96442] dark:text-[#F59E6C] hover:underline">
                    Website →
                  </a>
                  {p.repoUrl && (
                    <a href={p.repoUrl} target="_blank" rel="noreferrer" className="text-[#6E655E] dark:text-[#D6C5B9] hover:underline">
                      GitHub →
                    </a>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}

        {/* TAB 3: Legacy Archive & Tracker Rules */}
        {tab === 'archive' && (
          <section className="glass-surface rounded-2xl p-6 space-y-4 max-w-3xl">
            <h2 className="font-serif text-2xl font-semibold">Legacy Archive &amp; Lifecycle Rules</h2>
            <p className="text-sm text-[#6E655E] dark:text-[#C5B4A9] leading-relaxed">
              OPEN model syncs once every 24 hours via GitHub Actions, capping payloads to 50 newest/active models and 30 notable legacy models.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <div className="glass-chip rounded-xl p-4">
                <div className="font-semibold text-[#C96442] dark:text-[#F59E6C]">1. New</div>
                <p className="text-xs mt-1 text-[#6E655E] dark:text-[#B8A89E]">Released within the last 30 days.</p>
              </div>
              <div className="glass-chip rounded-xl p-4">
                <div className="font-semibold text-emerald-700 dark:text-emerald-400">2. Active</div>
                <p className="text-xs mt-1 text-[#6E655E] dark:text-[#B8A89E]">Listed on live routers or APIs.</p>
              </div>
              <div className="glass-chip rounded-xl p-4">
                <div className="font-semibold text-[#6E655E] dark:text-[#9E8E84]">3. Legacy</div>
                <p className="text-xs mt-1 text-[#6E655E] dark:text-[#B8A89E]">
                  Removed from free routers or &gt;6 months without updates; specs preserved for comparison.
                </p>
              </div>
            </div>
          </section>
        )}

        <footer className="pt-4 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#6E655E] dark:text-[#9E8E84] leading-relaxed">
          <div className="flex items-center gap-2">
            <LogoIcon className="w-4 h-4" />
            <span>[ OPEN model ] • Open-Source Tracker • MIT License</span>
          </div>
          <span>All model names &amp; trademarks belong to their respective owners. Verify quotas on official docs.</span>
        </footer>
      </div>

      {/* Model Detail & Install Guide Modal */}
      {selectedModel && (() => {
        const guide = getInstallGuide(selectedModel, modalPlatform);
        const cat = CATEGORY_META[selectedModel.category] ?? CATEGORY_META.text;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={() => setSelectedModel(null)}
          >
            <div
              className="glass-surface rounded-2xl max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-medium text-[#C96442] dark:text-[#F59E6C]">{selectedModel.provider}</span>
                    <span className={`glass-chip rounded-md px-2 py-0.5 font-medium ${cat.badgeClass}`}>
                      {cat.icon} {cat.label}
                    </span>
                    <span className="glass-chip rounded-md px-2 py-0.5">{selectedModel.status}</span>
                  </div>
                  <h2 className="font-serif text-2xl font-semibold mt-1">{selectedModel.name}</h2>
                  <p className="font-mono text-xs text-[#6E655E] dark:text-[#A8988E] mt-0.5">{selectedModel.id}</p>
                </div>
                <button
                  onClick={() => setSelectedModel(null)}
                  className="glass-chip glass-interactive rounded-xl px-3 py-1.5 text-xs font-medium"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="glass-chip rounded-xl p-3">
                  <div className="text-[#6E655E] dark:text-[#A8988E]">Limits</div>
                  <div className="font-mono font-semibold mt-0.5">
                    {selectedModel.imageLimits
                      ? selectedModel.imageLimits
                      : `${formatTokens(selectedModel.contextWindow) ?? 'Limit varies'} ctx · ${formatTokens(selectedModel.maxOutputTokens) ?? 'Limit varies'} out`}
                  </div>
                </div>
                <div className="glass-chip rounded-xl p-3">
                  <div className="text-[#6E655E] dark:text-[#A8988E]">Free Quota</div>
                  <div className="font-medium mt-0.5">{selectedModel.freeTierQuota}</div>
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-[#6E655E] dark:text-[#C5B4A9]">
                  Choose Your Platform
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    ['OpenCode', 'OpenRouter API', 'Ollama (Local)', 'ComfyUI / Automatic1111', 'Python / curl'] as ModalPlatform[]
                  ).map((p) => (
                    <button
                      key={p}
                      onClick={() => {
                        setModalPlatform(p);
                        setCopied(false);
                      }}
                      className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-all ${
                        modalPlatform === p
                          ? 'bg-[#C96442] dark:bg-[#E87A48] text-white'
                          : 'glass-chip glass-interactive text-[#6E655E] dark:text-[#D6C5B9]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {!guide.supported && guide.note && (
                <div className="glass-chip rounded-xl p-3 text-xs text-amber-800 dark:text-amber-300 border-amber-500/30">
                  {guide.note}
                </div>
              )}

              <div className="relative">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(guide.code);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="absolute top-2.5 right-2.5 glass-chip glass-interactive rounded-lg px-2.5 py-1 text-[11px] font-medium"
                >
                  {copied ? 'Copied!' : 'Copy'}
                </button>
                <pre className="glass-chip rounded-xl p-4 pr-20 text-xs font-mono overflow-x-auto leading-relaxed">
                  <code>{guide.code}</code>
                </pre>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
