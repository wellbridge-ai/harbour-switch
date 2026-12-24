# Harbour Switch

**Harbour Switch by [LLM Harbour](https://llmharbour.com)** — switch Claude Code,
Codex, Gemini CLI and other AI coding tools to LLM Harbour in one click.
One endpoint, one API key, one balance, every model.

This is the LLM Harbour edition of [CC Switch](https://github.com/farion1231/cc-switch)
by Jason Young, forked at v4.0.61 under the MIT License (see `LICENSE`).
Upstream attribution is retained; Harbour Switch is not affiliated with or
endorsed by the CC Switch project.

## What's different from upstream CC Switch

- **Name / identity**: Harbour Switch, bundle id `com.llmharbour.harbourswitch`,
  its own config directory (installs side by side with CC Switch).
- **LLM Harbour built in** as the default provider preset for Claude Code
  (Anthropic Messages format, `https://api.llmharbour.com`), Codex
  (Responses format, `https://api.llmharbour.com/v1`), Gemini/Antigravity
  (OpenAI chat format) and as a Universal Provider. Paste your `lh_live_` key
  from the [LLM Harbour console](https://llmharbour.com/console) and switch.
- **Deep links from llmharbour.com**: the app registers `harbourswitch://`
  and `llmharbour://` (plus `ccswitch://` for import compatibility), so the
  console can offer "Open in Harbour Switch" and import your key in one click.
  Import always shows a confirmation dialog in the app before anything is written.
- **Updater** points at `https://llmharbour.com/harbour-switch/latest.json`
  (not upstream), so a Harbour Switch install never updates into CC Switch.
- All other upstream providers and tools remain switchable as before.

## Site wiring (llmharbour.com console)

```js
// Build the one-click import link for a signed-in user's key.
// app: "claude" | "codex" | "gemini" | "opencode" | ...
function harbourSwitchImportUrl({ app, apiKey }) {
  const isClaude = app === "claude";
  const params = new URLSearchParams({
    resource: "provider",
    app,
    name: "LLM Harbour",
    homepage: "https://llmharbour.com",
    // Claude Code speaks Anthropic Messages at the origin (no /v1);
    // OpenAI-format tools use /v1.
    endpoint: isClaude
      ? "https://api.llmharbour.com"
      : "https://api.llmharbour.com/v1",
    apiKey,
    model: isClaude ? "openai/gpt-6.3-astra" : "openai/gpt-6.3-astra",
    icon: "llmharbour",
    enabled: "true",
  });
  if (isClaude) {
    params.set("haikuModel", "anthropic/claude-haiku-5-5");
    params.set("sonnetModel", "anthropic/claude-sonnet-5-5");
    params.set("opusModel", "anthropic/claude-opus-5-5");
  }
  return `harbourswitch://v1/import?${params.toString()}`;
}
// <a href={harbourSwitchImportUrl({ app: "claude", apiKey })}>Open in Harbour Switch</a>
```

Security note: the key travels in the deep link only on the user's explicit
click, and the app confirms before importing. Prefer generating the link
client-side from the already-revealed key; never log it server-side.

## Build

```bash
pnpm install
pnpm tauri build        # current OS installer
```

Windows / macOS / Linux installers are built by
`.github/workflows/harbour-release.yml` (tag `harbour-v*` or manual dispatch).
Builds are unsigned until code-signing certificates are configured.

## Pending before public release

- [ ] Push to its own repo (private first) and run the release workflow
- [ ] Code signing: Apple Developer ID + notarization, Windows certificate
- [ ] Updater signing keypair + publish `latest.json` on llmharbour.com
- [ ] macOS `.icns` regenerated from the Harbour icon (PNG/ICO already replaced)
- [ ] Console button on llmharbour.com using the snippet above
- [ ] Download section on llmharbour.com linking the installers
- [ ] Live test: import a real `lh_live_` key, switch Claude Code + Codex, run a prompt
