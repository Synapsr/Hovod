# Connect ChatGPT to Hovod

ChatGPT can use Hovod as a custom MCP server: ask it to find videos, fix captions or read your statistics.

Your MCP address:

| Where | Address |
|-------|---------|
| Hovod Cloud | `https://app.hovod.dev/mcp` |
| Self-hosted | `https://<your-domain>/mcp` |

ChatGPT connects from OpenAI's servers. Your Hovod address must be **public and HTTPS**. A private, `localhost` or plain-HTTP Hovod cannot be used, except through OpenAI's own tunnel option (see [Troubleshooting](#troubleshooting)).

## Before you start

- **Plan and place.** OpenAI's help article says custom MCP server connections are available for **ChatGPT Business and Enterprise/Edu** customers, **on ChatGPT web**. It does not list Free, Go, Plus or Pro, and states that custom MCP servers cannot be connected on mobile ("web only"). Developer Mode is not needed.
- **Roles.** On Business, workspace admins and owners create and publish the connection; other members connect to it from **Plugins**, subject to workspace permissions. On Enterprise and Edu, admins and owners create and test connections, and admins can allow chosen members to create plugins with MCP, or choose which groups get access.
- A Hovod account. One connection can cover several organizations.
- Self-hosted only: `APP_URL` set to your public HTTPS address. See [Self-hosting](../mcp.md#self-hosting).

## Connect

1. In ChatGPT on the web, open **Plugins**: <https://chatgpt.com/plugins>.
2. Select the plus button, then **Add custom MCP server**. (Workspace admins can use **Plugins → Add → Create MCP plugin**.)
3. Enter a name (`Hovod`) and, optionally, a description.
4. Under **Connection**, paste the MCP address above as the **Server URL**.
5. Set **Authentication** to **OAuth**. Do not choose *No authentication*. ChatGPT cannot use static API keys, so the Hovod [API-key route](../mcp.md#api-keys-for-headless-clients) is not available here.
6. Tick **I understand and want to continue**, then select **Create as a plugin**.
7. ChatGPT shows the tools it discovered. Install the plugin, and allow access in the Hovod window that opens: see [What you see in Hovod](#what-you-see-in-hovod).

## What you see in Hovod

Hovod's consent screen opens in a window:

- **Who is asking**: *"ChatGPT wants to access your Hovod account"* with **Verified: chatgpt.com**. ChatGPT registers through a client metadata document, so Hovod can verify the domain.
- **Organizations it can access**: tick the organizations ChatGPT may use. The current one is preselected.
- **Access level**: **View only**, **View and edit** (preselected) or **Full control** (owners and admins only), always capped by your role. See [Access levels](../mcp.md#access-levels).
- **Allow access** or **Deny**.

Back in Hovod, **AI assistants** lists ChatGPT as connected, with its recent actions (see the [activity log](../mcp.md#assistant-activity-log)).

## Use it

Start a new conversation and mention the plugin with `@` (type `@` and select Hovod), or select **+** and enter its name, or select **Plugins** in the message box. ChatGPT also uses installed plugins on its own when they look relevant to your request. For example: *"@Hovod list my 5 latest videos with their views this month."*

- ChatGPT treats any tool without a read-only marker as a **write action** and asks you to confirm it; you may remember your choice for the rest of that conversation. Hovod marks its read tools as read-only, so reading does not prompt (`switch_organization` is marked as a write, because it changes the active organization for every chat, so ChatGPT asks before switching).
- Deleting and other high-impact actions add Hovod's own two-step confirmation: ChatGPT receives a summary and a single-use code, and must show you the summary and call again only after you agree. See [Confirmations](../mcp.md#confirmations-for-destructive-actions).
- Hovod's `search` and `fetch` tools make videos available to ChatGPT deep research and company knowledge (read-only tools only).

## Disconnect

- In Hovod (immediate and always works): **AI assistants → Connected assistants → Disconnect**.
- In ChatGPT: open **Settings → Plugins**, select the Hovod plugin, and select **Disconnect**. OpenAI's help article for connected apps describes these steps; its custom MCP article does not describe removing a custom server, so if your workspace differs, ask a workspace admin. Admins can disable a plugin from **Workspace settings → Plugins** (the **•••** menu).

## Troubleshooting

**ChatGPT cannot reach the server, or the plugin cannot be created.**
The server must be a public HTTPS endpoint, and OpenAI states it does not connect to a local server directly. Open `https://<your-domain>/.well-known/oauth-protected-resource/mcp` in a browser: it must return JSON. Check that your proxy passes `/.well-known/`, `/oauth/` and `/mcp` unchanged and does not redirect to another host.

**Self-hosted behind a firewall.**
OpenAI documents a Secure MCP Tunnel for private servers (<https://developers.openai.com/api/docs/guides/secure-mcp-tunnels>). In the connection step, choose **Tunnel** instead of **Server URL**. For a quick test you can instead put Hovod behind a Cloudflare Tunnel or Tailscale Funnel and set `APP_URL` to that address.

**Sign-in fails with an issuer error.**
ChatGPT validates the `iss` value Hovod returns, and Hovod's metadata states it. If it fails, `APP_URL` does not match the address you gave ChatGPT.

**The tool list looks stale, or a tool errors after a Hovod update.**
Select **Refresh** on the connection at <https://chatgpt.com/plugins>, then start a new conversation. If the tool list changed, workspace admins must refresh the tool actions.

**I'm on Plus or Pro and don't see "Add custom MCP server".**
OpenAI's help article lists Business and Enterprise/Edu. Use [Claude](claude.md), [Claude Code](claude-code.md), [Codex](codex.md) or [VS Code](vscode.md) instead.

**`invalid_client`.**
Hovod could not fetch or accept ChatGPT's client metadata document, or received too many requests for it in a minute. Retry in a minute; on a self-hosted server, check that it can make outbound HTTPS requests to the public internet.

## Sources

Read on 13 December 2026:

- <https://help.openai.com/en/articles/12584461>
- <https://developers.openai.com/api/docs/guides/custom-mcp-server>
- <https://developers.openai.com/apps-sdk/deploy/connect-chatgpt>
- <https://developers.openai.com/apps-sdk/build/auth>
- <https://help.openai.com/en/articles/20001256-plugins-in-chatgpt>
- <https://help.openai.com/en/articles/20001494-connecting-and-managing-app-accounts-in-chatgpt>
