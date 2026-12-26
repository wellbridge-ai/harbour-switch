import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Copy, CreditCard, Download, ExternalLink, KeyRound, Loader2, LogOut, RefreshCw, Sparkles } from "lucide-react";
import { listen } from "@tauri-apps/api/event";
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


interface HarbourCredit {
  logged_in: boolean;
  email: string | null;
  source: string | null;
  available_usd: string | null;
  currency: string | null;
  in_debt: boolean;
  error: string | null;
}

/** Seamless LLM Harbour credit: sign in once (email/password or
 * lh_live_ key), balance shows here and refreshes on open, on
 * window focus, every 5 minutes and on demand. Credentials are
 * stored by the Rust side in ~/.harbour-switch — never in the
 * webview, never logged. No mock balance: errors show as errors. */
function HarbourCreditSection() {
  const [credit, setCredit] = useState<HarbourCredit | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [useKey, setUseKey] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setCredit(await invoke<HarbourCredit>("harbour_credit"));
    } catch {
      /* keep last known state */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 5 * 60 * 1000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const run = async (fn: () => Promise<HarbourCredit>) => {
    setBusy(true);
    setFormError(null);
    try {
      setCredit(await fn());
      setPassword("");
      setApiKey("");
    } catch (e) {
      setFormError(typeof e === "string" ? e : "sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    "w-full rounded-control border border-[#22365a] bg-[#0e1e3a] px-2.5 py-2 text-caption text-[#f4efe4] placeholder:text-[#93a5b8] outline-none focus:border-[var(--action-bg)]";
  const balance =
    credit?.available_usd != null
      ? Number(credit.available_usd).toLocaleString("en-US", {
          style: "currency",
          currency: credit.currency ?? "USD",
        })
      : null;

  return (
    <div className="mt-2.5 rounded-panel bg-[var(--inverse-bg)] p-3 text-[var(--inverse-fg)] shadow-v7-sm">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#93a5b8]">
          LLM Harbour credit
        </span>
        {credit?.logged_in && (
          <span className="flex items-center gap-0.5">
            <button
              type="button"
              title="Refresh balance"
              aria-label="Refresh balance"
              onClick={() => void refresh()}
              className="flex h-5 w-5 items-center justify-center rounded-control text-fg-2 hover:bg-subtle hover:text-fg-1"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
            <button
              type="button"
              title="Sign out (this app only)"
              aria-label="Sign out"
              onClick={() => void run(() => invoke<HarbourCredit>("harbour_logout"))}
              className="flex h-5 w-5 items-center justify-center rounded-control text-fg-2 hover:bg-subtle hover:text-fg-1"
            >
              <LogOut className="h-3 w-3" />
            </button>
          </span>
        )}
      </div>

      {credit?.logged_in ? (
        <>
          <div className="mt-1 text-[28px] font-bold leading-none text-[var(--action-hover)]">
            {balance ?? "—"}
          </div>
          <div className="mt-1 truncate text-[11px] leading-tight text-[#93a5b8]">
            {credit.email ?? (credit.source === "api_key" ? "API key" : "")}
            {credit.in_debt ? " · in debt, top up to continue" : ""}
          </div>
          {credit.error && (
            <div className="mt-1 text-[11px] leading-tight text-fg-2">{credit.error}</div>
          )}
        </>
      ) : (
        <>
          <div className="mt-1 text-[11px] leading-tight text-[#b8c4ce]">
            Sign in to see your credit balance here.
          </div>
          {useKey ? (
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="lh_live_..."
              autoComplete="off"
              className={`${inputCls} mt-1.5`}
            />
          ) : (
            <>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="LLM Harbour email"
                autoComplete="username"
                className={`${inputCls} mt-1.5`}
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !busy)
                    void run(() =>
                      invoke<HarbourCredit>("harbour_login", { email, password }),
                    );
                }}
                className={`${inputCls} mt-1`}
              />
            </>
          )}
          {formError && (
            <div className="mt-1 text-[11px] leading-tight text-red-500">{formError}</div>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(() =>
                useKey
                  ? invoke<HarbourCredit>("harbour_set_api_key", { apiKey })
                  : invoke<HarbourCredit>("harbour_login", { email, password }),
              )
            }
            className="mt-1.5 w-full rounded-control bg-[var(--action-bg)] px-2 py-1.5 text-caption font-semibold text-[var(--action-fg)] hover:bg-[var(--action-hover)] disabled:opacity-60"
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <button
            type="button"
            onClick={() => setUseKey((v) => !v)}
            className="mt-1.5 w-full text-center text-[11px] text-[#93a5b8] hover:text-[#f4efe4]"
          >
            {useKey ? "Use email + password instead" : "Use an lh_live_ API key instead"}
          </button>
        </>
      )}
    </div>
  );
}

type ToolState = {
  installed: boolean | null;
  version: string | null;
  busy: boolean;
  status: string | null;
  error: string | null;
  done: boolean;
};

const CLI_TOOLS = TOOLS.filter((t) => t.app !== "claude-desktop").map((t) => t.app);

/** One-click install buttons: detect -> install via the official
 * lifecycle route (npm/native installer, progress streamed) ->
 * apply the LLM Harbour preset with the saved lh_live_ key.
 * Claude Desktop has no silent installer, so its button opens the
 * official download page and says so. */
function useOneClickTools(onSelectApp: (app: AppId) => void) {
  const [states, setStates] = useState<Record<string, ToolState>>({});
  const patch = useCallback((app: string, p: Partial<ToolState>) => {
    setStates((s) => {
      const base: ToolState = s[app] ?? {
        installed: null, version: null, busy: false, status: null, error: null, done: false,
      };
      return { ...s, [app]: { ...base, ...p } };
    });
  }, []);

  const detect = useCallback(async () => {
    try {
      const versions = await settingsApi.getToolVersions(CLI_TOOLS);
      for (const v of versions) {
        patch(v.name, {
          installed: !!v.version && !v.installed_but_broken,
          version: v.version,
        });
      }
    } catch { /* detection unavailable: buttons still install */ }
    try {
      const desktop = await settingsApi.getOfficialClaudeDesktopInstallation();
      patch("claude-desktop", { installed: !!desktop, version: desktop?.version ?? null });
    } catch { /* ignore */ }
  }, [patch]);

  useEffect(() => {
    void detect();
    const onFocus = () => void detect();
    window.addEventListener("focus", onFocus);
    let unlisten: (() => void) | undefined;
    void listen<{ tools: string[]; stage: string; line?: string }>(
      "tool-lifecycle-progress",
      (e) => {
        for (const tool of e.payload.tools) {
          patch(tool, {
            status: e.payload.line ?? (e.payload.stage === "queued" ? "Queued…" : "Installing…"),
          });
        }
      },
    ).then((fn) => { unlisten = fn; });
    return () => { window.removeEventListener("focus", onFocus); unlisten?.(); };
  }, [detect, patch]);

  const oneClick = async (tool: HarbourTool) => {
    const st = states[tool.app];
    if (st?.busy) return;
    if (tool.app === "claude-desktop" && !st?.installed) {
      await settingsApi.openExternal("https://claude.com/download");
      patch(tool.app, { status: "Official installer opened in your browser — finish it, then click Set up." });
      return;
    }
    patch(tool.app, { busy: true, error: null, done: false, status: st?.installed ? "Setting up LLM Harbour…" : "Installing…" });
    try {
      if (!st?.installed) {
        await settingsApi.runToolLifecycleAction([tool.app], "install");
        await detect();
      }
      const result = await invoke<{ status: string; message: string }>(
        "harbour_one_click_setup", { app: tool.app },
      );
      if (result.status === "done") {
        patch(tool.app, { busy: false, done: true, status: result.message });
      } else {
        patch(tool.app, { busy: false, status: result.message });
        if (result.status === "manual") onSelectApp(tool.app);
      }
    } catch (e) {
      patch(tool.app, {
        busy: false,
        error: typeof e === "string" ? e : "Install failed — see Apps page for details.",
      });
      void detect();
    }
  };

  return { states, oneClick };
}

export function HarbourPanel({
  onSelectApp,
}: {
  onSelectApp: (app: AppId) => void;
}) {
  const [copied, setCopied] = useState<AppId | null>(null);
  const { states, oneClick } = useOneClickTools(onSelectApp);

  const copySnippet = async (tool: HarbourTool) => {
    await copyText(tool.snippet);
    setCopied(tool.app);
    window.setTimeout(() => setCopied(null), 1600);
  };

  return (
    <div className="mx-2 mb-2 rounded-panel border border-border bg-card p-3 shadow-v7-md">
      <div className="flex items-center gap-2">
        <img src={harbourLogo} alt="" draggable={false} className="h-8 w-8 shrink-0" />
        <div className="min-w-0">
          <div className="truncate text-caption font-semibold text-fg-1">
            Set up with LLM Harbour
          </div>
          <div className="text-[11px] leading-tight text-fg-2">
            One API key, one balance for every tool.
          </div>
        </div>
      </div>

      <HarbourCreditSection />

      <div className="mt-2.5 flex flex-col gap-1.5">
        {TOOLS.map((tool) => {
          const st = states[tool.app];
          const label = st?.busy
            ? "Working…"
            : st?.done
              ? "Ready ✓"
              : st?.installed
                ? "Set up LLM Harbour"
                : "Install";
          return (
            <div key={tool.app} className="rounded-panel border border-border bg-background/60 px-1.5 py-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSelectApp(tool.app)}
                  title={`Open ${tool.label} — LLM Harbour preset is first`}
                  className="min-w-0 flex-1 truncate rounded-control px-1.5 py-1 text-left text-caption text-fg-1 hover:bg-subtle"
                >
                  {tool.label}
                  {st?.installed && st.version ? (
                    <span className="text-fg-2"> · {st.version}</span>
                  ) : null}
                </button>
                <button
                  type="button"
                  disabled={st?.busy}
                  onClick={() => void oneClick(tool)}
                  title={
                    st?.installed
                      ? `One click: apply LLM Harbour to ${tool.label}`
                      : `One click: install ${tool.label}, then set up LLM Harbour`
                  }
                  className={`flex shrink-0 items-center gap-1 rounded-control px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-70 ${st?.done ? "bg-[#e2f2e7] text-[#1e7a4c]" : st?.busy ? "bg-[var(--action-soft)] text-[var(--action-text)]" : st?.installed ? "bg-[var(--inverse-bg)] text-[var(--inverse-fg)] hover:bg-[var(--inverse-hover)]" : "bg-[var(--action-bg)] text-[var(--action-fg)] hover:bg-[var(--action-hover)]"}`}
                >
                  {st?.busy ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : st?.installed ? (
                    <Sparkles className="h-3 w-3" />
                  ) : (
                    <Download className="h-3 w-3" />
                  )}
                  {label}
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
              {(st?.status || st?.error) && (
                <div className={`px-1.5 pt-0.5 text-[11px] leading-tight ${st.error ? "text-red-500" : "text-fg-2"}`}>
                  {st.error ?? st.status}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 text-[11px] leading-tight text-fg-2">
        One click installs the tool (official route), then applies LLM
        Harbour with your saved lh_live_ key.
      </div>

      <button
        type="button"
        onClick={() => void settingsApi.openExternal(CONSOLE_URL)}
        className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-control bg-[var(--action-bg)] px-2 py-2.5 text-caption font-semibold text-[var(--action-fg)] shadow-v7-sm hover:bg-[var(--action-hover)]"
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
