import { useState } from "react";
import { Check, Copy, CreditCard, ExternalLink, KeyRound } from "lucide-react";
import type { AppId } from "@/lib/api";
import { settingsApi } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import harbourLogo from "@/assets/icons/logo.svg";

/**
 * LLM Harbour panel: set up each tool with LLM Harbour + buy credits.
 * Links verified live 2026-12-25: console (API keys, balance, top-up) and
 * developer docs (per-tool setup). Payment happens only in the system
 * browser on llmharbour.com (Stripe hosted checkout, credit card only) —
 * no card entry or payment credentials inside the app. Snippets carry a
 * placeholder key only; one balance covers every tool.
 */
const CONSOLE_URL = "https://llmharbour.com/console";
const DOCS_URL = "https://llmharbour.com/docs";

interface HarbourTool {
  app: AppId;
  label: string;
  snippet: string;
}

const TOOLS: HarbourTool[] = [
  {
    app: "claude",
    label: "Claude Code",
    snippet: [
      "export ANTHROPIC_BASE_URL=https://api.llmharbour.com",
      "export ANTHROPIC_AUTH_TOKEN=lh_live_YOUR_KEY",
      "export ANTHROPIC_MODEL=openai/gpt-6.3-astra",
    ].join("\n"),
  },
  {
    app: "codex",
    label: "Codex",
    snippet: [
      'model = "openai/gpt-6.3-astra"',
      'model_provider = "llmharbour"',
      "",
      "[model_providers.llmharbour]",
      'name = "LLM Harbour"',
      'base_url = "https://api.llmharbour.com/v1"',
      'wire_api = "responses"',
      'env_key = "LLM_HARBOUR_API_KEY"',
      "requires_openai_auth = false",
    ].join("\n"),
  },
  {
    app: "gemini",
    label: "Gemini CLI",
    snippet: [
      "export GOOGLE_GEMINI_BASE_URL=https://api.llmharbour.com/v1",
      "export GEMINI_API_KEY=lh_live_YOUR_KEY",
      "export GEMINI_MODEL=google/gemini-3.8-flash",
    ].join("\n"),
  },
  {
    app: "opencode",
    label: "OpenCode",
    snippet: JSON.stringify(
      {
        provider: {
          llmharbour: {
            npm: "@ai-sdk/openai-compatible",
            options: {
              baseURL: "https://api.llmharbour.com/v1",
              apiKey: "{env:LLM_HARBOUR_API_KEY}",
            },
            models: { "openai/gpt-6.3-astra": { name: "GPT-6.3 Astra" } },
          },
        },
        model: "llmharbour/openai/gpt-6.3-astra",
      },
      null,
      2,
    ),
  },
  {
    app: "claude-desktop",
    label: "Claude Desktop",
    snippet:
      "Add LLM Harbour as a provider in Harbour Switch (Claude Desktop tab, LLM Harbour preset first), paste your lh_live_ key from https://llmharbour.com/console, then switch.",
  },
  {
    app: "openclaw",
    label: "OpenClaw",
    snippet: [
      "OpenAI-compatible provider:",
      "Base URL: https://api.llmharbour.com/v1",
      "API key: lh_live_YOUR_KEY",
      "Model: openai/gpt-6.3-astra",
    ].join("\n"),
  },
  {
    app: "hermes",
    label: "Hermes",
    snippet: [
      "OpenAI-compatible provider:",
      "Base URL: https://api.llmharbour.com/v1",
      "API key: lh_live_YOUR_KEY",
      "Model: openai/gpt-6.3-astra",
    ].join("\n"),
  },
];

export function HarbourPanel({
  onSelectApp,
}: {
  onSelectApp: (app: AppId) => void;
}) {
  const [copied, setCopied] = useState<AppId | null>(null);

  const copySnippet = async (tool: HarbourTool) => {
    await copyText(tool.snippet);
    setCopied(tool.app);
    window.setTimeout(() => setCopied(null), 1600);
  };

  return (
    <div className="mx-2 mb-1.5 rounded-panel border border-border bg-card p-2.5">
      <div className="flex items-center gap-2">
        <img src={harbourLogo} alt="" draggable={false} className="h-6 w-6 shrink-0 rounded" />
        <div className="min-w-0">
          <div className="truncate text-caption font-semibold text-fg-1">
            Set up with LLM Harbour
          </div>
          <div className="text-[11px] leading-tight text-fg-2">
            One API key, one balance for every tool.
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-col gap-1">
        {TOOLS.map((tool) => (
          <div key={tool.app} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSelectApp(tool.app)}
              title={`Open ${tool.label} — LLM Harbour preset is first`}
              className="min-w-0 flex-1 truncate rounded-control px-1.5 py-1 text-left text-caption text-fg-1 hover:bg-subtle"
            >
              {tool.label}
            </button>
            <button
              type="button"
              onClick={() => void copySnippet(tool)}
              title={`Copy ${tool.label} config snippet`}
              aria-label={`Copy ${tool.label} config snippet`}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-fg-2 hover:bg-subtle hover:text-fg-1"
            >
              {copied === tool.app ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => void settingsApi.openExternal(CONSOLE_URL)}
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-control bg-[var(--action-bg)] px-2 py-1.5 text-caption font-semibold text-[var(--action-fg)] hover:bg-[var(--action-hover)]"
      >
        <CreditCard className="h-3.5 w-3.5" />
        Buy credits / Top up
      </button>
      <div className="mt-1 text-center text-[11px] leading-tight text-fg-2">
        Opens llmharbour.com console in your browser. Credit card only.
      </div>
      <div className="mt-1.5 flex gap-1">
        <button
          type="button"
          onClick={() => void settingsApi.openExternal(CONSOLE_URL)}
          className="flex flex-1 items-center justify-center gap-1 rounded-control px-1 py-1 text-[11px] text-fg-2 hover:bg-subtle hover:text-fg-1"
        >
          <KeyRound className="h-3 w-3" /> Get API key
        </button>
        <button
          type="button"
          onClick={() => void settingsApi.openExternal(DOCS_URL)}
          className="flex flex-1 items-center justify-center gap-1 rounded-control px-1 py-1 text-[11px] text-fg-2 hover:bg-subtle hover:text-fg-1"
        >
          <ExternalLink className="h-3 w-3" /> Setup docs
        </button>
      </div>
    </div>
  );
}
