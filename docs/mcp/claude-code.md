# Connect Claude Code to Hovod

Claude Code runs on your machine, so it can reach any Hovod you can reach: Cloud, a public self-host, or a private server on your network or `localhost`. It can also run commands, which means it can upload a local video file for you.

Your MCP address:

| Where | Address |
|-------|---------|
| Hovod Cloud | `https://app.hovod.dev/mcp` |
| Self-hosted | `https://<your-domain>/mcp` (or `http://localhost:3000/mcp` on your own machine) |

## Connect

1. Add the server. `--scope user` makes it available in all your projects; without it, Hovod is available only in the current project.

   ```bash
   claude mcp add --transport http --scope user hovod https://app.hovod.dev/mcp
   ```

2. In a Claude Code session, type `/mcp`, choose **hovod**, then **Authenticate**, and follow the browser sign-in. From a shell, `claude mcp login hovod` does the same.
3. Allow access in the Hovod window that opens: see [What you see in Hovod](#what-you-see-in-hovod).
4. Back in `/mcp`, Hovod shows **Connected**.

Scopes: `local` (default) is private to the current project, `project` writes a shared `.mcp.json` at the project root, `user` is stored in `~/.claude.json` for all projects.

On a remote machine without a browser, `claude mcp login hovod` prints the authorization address. Open it on your own computer, sign in, then paste the full address your browser ends up on (even if it shows a connection error) back into the prompt. Use `ssh -t` for the session. `claude -p` (non-interactive) cannot sign in by itself: sign in first.

If a firewall needs a fixed port for the sign-in callback, add `--callback-port 8080` to the `claude mcp add` command (the redirect is `http://localhost:8080/callback`).

## What you see in Hovod

Hovod's consent screen opens in your browser:

- **Who is asking**: *"Claude Code wants to access your Hovod account"* with **Verified: claude.ai**. Claude Code registers through a client metadata document published by Anthropic.
- **Organizations it can access**: tick the organizations it may use.
- **Access level**: **View only**, **View and edit** (preselected) or **Full control** (owners and admins only), always capped by your role. See [Access levels](../mcp.md#access-levels).
- **Allow access** or **Deny**.

**AI assistants** in the Hovod dashboard then lists Claude Code as connected, with its recent actions (see the [activity log](../mcp.md#assistant-activity-log)).

## Use it

Ask in plain language. Claude Code can combine Hovod with your shell:

- *"Upload `./launch.mp4` to Hovod as 'Q4 launch' and tell me when it is ready."* The file goes straight from your machine to storage through an upload URL valid 15 minutes.
- *"Read the transcript of my latest video and fix the spelling of product names."*

Confirmations for destructive actions appear as a Hovod question inside Claude Code: see [Confirmations](../mcp.md#confirmations-for-destructive-actions). You can pre-approve read tools with a permission rule such as `mcp__hovod__list_videos`, or all of them with `mcp__hovod__*`; keep write tools on approval.

Output limits: results over 25,000 tokens (`MAX_MCP_OUTPUT_TOKENS`) are saved to a file. Hovod pages long transcripts to stay well under this, so you should not need to change it.

## Use an API key instead (headless, CI)

For a server or CI job that cannot open a browser, use a read-only API key created in Hovod under **AI assistants → Advanced · Connect with an API key**:

```bash
claude mcp add --transport http --scope user hovod https://app.hovod.dev/mcp \
  --header "Authorization: Bearer $HOVOD_API_KEY"
```

In a shared `.mcp.json`, never write the key itself: reference an environment variable.

```json
{
  "mcpServers": {
    "hovod": {
      "type": "http",
      "url": "https://app.hovod.dev/mcp",
      "headers": { "Authorization": "Bearer ${HOVOD_API_KEY}" }
    }
  }
}
```

See [API keys for headless clients](../mcp.md#api-keys-for-headless-clients).

## Disconnect

- In Hovod (immediate): **AI assistants → Connected assistants → Disconnect**.
- A setup that uses an API key is not a connection and is not listed there: revoke the key in **API Keys** to cut its access.
- In Claude Code: `claude mcp logout hovod` clears the stored sign-in, then `claude mcp remove hovod` (add `--scope user` if you used it) deletes the server. Run `logout` first: removing a server deletes the local tokens but does not revoke them at the server.

Other useful commands: `claude mcp list` and `claude mcp get hovod` (shows the reason when a server fails).

## Troubleshooting

**`/mcp` shows "Needs authentication" or "Failed to connect (401)".**
Sign in again from `/mcp`, or `claude mcp login hovod`. If you changed or reset your Hovod password, or chose **Sign out of all other devices**, assistants are disconnected on purpose; sign in again.

**Browser sign-in lands on a connection error.**
The browser could not reach Claude Code's local callback (a remote shell, a container). Copy the full address from the browser and paste it into the Claude Code prompt, or set `--callback-port` and forward that port.

**Self-hosted on a private or plain-HTTP address.**
Claude Code runs locally, so a private address works. If the sign-in refuses plain HTTP outside `localhost`, serve Hovod over HTTPS or use an [API key](#use-an-api-key-instead-headless-ci).

**Behind a proxy.**
Make sure it forwards `/mcp`, `/oauth/` and `/.well-known/` unchanged, keeps the `Authorization`, `MCP-Protocol-Version` and `Mcp-Method` headers and does not redirect to another host. See [Reverse proxy rules](../mcp.md#reverse-proxy-rules).

**A tool takes too long.**
Claude Code waits for a server response for 60 seconds by default (`MCP_TIMEOUT`, in milliseconds). Hovod tools finish well within that; long jobs such as processing return immediately and you check progress with `get_video`.

**More detail.**
Run `claude --debug=mcp` or `claude --debug-file <file>`.

## Sources

Read on 13 December 2026:

- <https://code.claude.com/docs/en/mcp>
- <https://code.claude.com/docs/en/permissions>
- <https://claude.com/docs/connectors/building/authentication> (Claude Code's client metadata and loopback redirect)
