# Connect Codex to Hovod

Codex (the CLI, the IDE extension and the desktop app share one configuration) runs on your machine, so it can reach any Hovod you can reach: Cloud, a public self-host, or a private server. It can also run commands, so it can upload a local video file for you.

Your MCP address:

| Where | Address |
|-------|---------|
| Hovod Cloud | `https://app.hovod.dev/mcp` |
| Self-hosted | `https://<your-domain>/mcp` (or `http://localhost:3000/mcp` on your own machine) |

## Connect

1. Add the server:

   ```bash
   codex mcp add hovod --url https://app.hovod.dev/mcp
   ```

2. Sign in:

   ```bash
   codex mcp login hovod
   ```

   A browser window opens: see [What you see in Hovod](#what-you-see-in-hovod). On a machine without a browser, add `--no-browser` and follow the instructions.
3. Check it: `codex mcp list` lists your servers. Inside the Codex terminal interface, type `/mcp` to see the active ones (the desktop app accepts `/mcp` in the message box too).

The command writes to `~/.codex/config.toml`. You can write it by hand:

```toml
[mcp_servers.hovod]
url = "https://app.hovod.dev/mcp"
```

A project-level `.codex/config.toml` works for trusted projects only.

If your environment needs a fixed sign-in callback port or address (a dev box, a container), set `mcp_oauth_callback_port = 5555` at the top of the file, or `mcp_oauth_callback_url` to the address that reaches your machine.

## What you see in Hovod

Hovod's consent screen opens in your browser:

- **Who is asking**: *"Codex wants to access your Hovod account"*. Codex registers through a client metadata document, so Hovod shows its verified domain; if it falls back to dynamic registration, Hovod shows **Unverified app** instead.
- **Organizations it can access**: tick the organizations Codex may use.
- **Access level**: **View only**, **View and edit** (preselected) or **Full control** (owners and admins only), always capped by your role. See [Access levels](../mcp.md#access-levels).
- **Allow access** or **Deny**.

**AI assistants** in the Hovod dashboard then lists Codex as connected, with its recent actions (see the [activity log](../mcp.md#assistant-activity-log)).

## Use it

Ask in plain language: *"Import the video from the public MP4 link I provide, add chapters and give me the embed code."*

Codex can ask before running tools. In `config.toml`, `default_tools_approval_mode` (or `tools.<tool>.approval_mode` for one tool) accepts `auto`, `prompt`, `writes` and `approve`; `writes` prompts for every tool that is not marked read-only, which is a good setting for Hovod. To hide tools, use `enabled_tools` or `disabled_tools`:

```toml
[mcp_servers.hovod]
url = "https://app.hovod.dev/mcp"
default_tools_approval_mode = "writes"
disabled_tools = ["delete_video"]
```

Hovod adds its own two-step confirmation for destructive actions: Codex receives a summary and a single-use code, and must show you the summary and call again only after you agree. See [Confirmations](../mcp.md#confirmations-for-destructive-actions).

Codex stops a tool call after 60 seconds by default (`tool_timeout_sec`) and a server start after 10 seconds (`startup_timeout_sec`). Hovod tools finish well inside that, and processing returns immediately.

## Use an API key instead (headless, CI)

Create a read-only key under **AI assistants → Advanced · Connect with an API key**, keep it in an environment variable, and tell Codex which one:

```toml
[mcp_servers.hovod]
url = "https://app.hovod.dev/mcp"
bearer_token_env_var = "HOVOD_API_KEY"
```

`http_headers` sets fixed headers and `env_http_headers` maps a header name to an environment variable. See [API keys for headless clients](../mcp.md#api-keys-for-headless-clients).

## Disconnect

- In Hovod (immediate and always works): **AI assistants → Connected assistants → Disconnect**.
- A setup that uses an API key is not a connection and is not listed there: revoke the key in **API Keys** to cut its access.
- In Codex: Codex's documentation covers `codex mcp login` but does not describe a logout or remove command; run `codex mcp --help` to see what your version offers. To stop using Hovod, set `enabled = false` under `[mcp_servers.hovod]` (it disables the server without deleting it) or delete that table from `config.toml`.

## Troubleshooting

**Sign-in fails or `codex mcp login` cannot open a browser.**
Use `--no-browser`, or set the callback port or address as shown above and make it reachable from your browser.

**Self-hosted on a private or plain-HTTP address.**
Codex runs locally, so a private address works. If sign-in refuses plain HTTP outside `localhost`, put Hovod behind HTTPS or use an [API key](#use-an-api-key-instead-headless-ci).

**Behind a proxy.**
Forward `/mcp`, `/oauth/` and `/.well-known/` unchanged, keep the `Authorization` header and do not redirect to another host: see [Reverse proxy rules](../mcp.md#reverse-proxy-rules).

**It stopped working after I changed my password.**
Changing or resetting your password, or choosing **Sign out of all other devices** (Settings → Account → Sessions), disconnects assistants on purpose. Run `codex mcp login hovod` again.

**ChatGPT on the web does not use this.**
ChatGPT on the web does not read local Codex configuration. To use Hovod there, see [ChatGPT](chatgpt.md).

## Sources

Read on 13 December 2026:

- <https://learn.chatgpt.com/docs/extend/mcp?surface=cli>
- <https://learn.chatgpt.com/codex/config-file/config-reference>
