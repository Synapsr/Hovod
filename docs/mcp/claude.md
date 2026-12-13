# Connect Claude to Hovod

Works in Claude on the web, in Claude Desktop and in the Claude mobile apps. Teams on Team and Enterprise plans can add Hovod once for the whole organization.

Your MCP address:

| Where | Address |
|-------|---------|
| Hovod Cloud | `https://app.hovod.dev/mcp` |
| Self-hosted | `https://<your-domain>/mcp` |

Claude connects from Anthropic's servers, not from your computer. Your Hovod address must therefore be **public, HTTPS and reachable from the internet**. A Hovod on a private network, on `localhost` or on plain HTTP cannot be used from Claude; see [Troubleshooting](#troubleshooting) and, for local setups, [Claude Code](claude-code.md).

## Before you start

- A Claude plan that allows custom connectors: Free (one custom connector), Pro, Max, Team or Enterprise.
- A Hovod account. You can connect to several organizations in one go.
- Self-hosted only: `APP_URL` set to your public HTTPS address. See [Self-hosting](../mcp.md#self-hosting).

## Connect (Free, Pro and Max, or any personal account)

1. Open the connectors page: <https://claude.ai/customize/connectors>. In the desktop app, choose **Customize** in the sidebar, then **Connectors** (if the sidebar shows **Plugins** instead, choose that).
2. Select **Add**, then **Add custom connector**. Some versions word this as **Add → Custom → Web**.
3. Paste the MCP address above. Give it a name if the dialog asks: `Hovod`. Select **Continue**.
4. Leave the sign-in choice on **OAuth** and the OAuth client on **Claude's OAuth client (CIMD)** (recommended). Hovod also supports **Automatic registration (DCR)**; do not use your own OAuth client. Select **Add**.
5. Select **Connect**. A Hovod window opens: [allow access](#what-you-see-in-hovod).

Authentication cannot be edited after the connector is added. To change the address or the sign-in, remove the connector and add it again.

## Connect for a Team or Enterprise organization

An organization **owner** adds Hovod once; everyone else just connects.

1. As an owner, open **Organization settings → Connectors**: <https://claude.ai/admin-settings/connectors>.
2. Select **Add**, choose the custom option (choose **Web** if asked), and enter the MCP address.
3. Select **Continue** if shown, check the name and sign-in as above, then **Add**.
4. Each member opens **Customize → Connectors**, finds Hovod (labelled as custom) and selects **Connect**. Each member signs in to **their own** Hovod account, so each person gets only their own rights.

On Enterprise, a member whose custom role includes managing the organization's libraries can also add connectors. A member who sees no **Connect** button should ask an owner.

## Claude mobile (iOS and Android)

Anthropic's help article states that installing connectors on mobile is in beta, and that desktop and web remain the main route for adding custom connectors.

1. Add and connect Hovod on the web or in the desktop app, as above, with the same Claude account.
2. In the mobile app, open a chat, tap **+** in the message box, open **Connectors**, and switch **Hovod** on for that chat.

## What you see in Hovod

When you select **Connect**, Hovod opens its consent screen:

- **Who is asking**: *"Claude wants to access your Hovod account"* with **Verified: claude.ai**. Claude registers through a client metadata document, so Hovod can show the verified domain. If you see **Unverified app** here, stop and choose **Deny**.
- **Organizations it can access**: tick the organizations Claude may use; the current one is preselected. A Claude connection can cover several.
- **Access level**: **View only**, **View and edit** (preselected) or **Full control** (owners and admins only). Your role always caps the level. See [Access levels](../mcp.md#access-levels).
- **Allow access** or **Deny**.

Afterwards, **AI assistants** in the Hovod dashboard lists Claude as connected, with its recent actions (see the [activity log](../mcp.md#assistant-activity-log)).

## Use it

In a chat where Hovod is switched on, ask for what you need: *"List my 5 latest videos with their views this month."*

Claude asks before running tools. In the connector's page, under **Tool permissions**, you can set each tool or tool group to **Always allow**, **Needs approval** or **Blocked**. Approval prompts offer **Allow once** and **Always allow**. For anything destructive Hovod adds its own confirmation: see [Confirmations](../mcp.md#confirmations-for-destructive-actions).

## Disconnect

- In Hovod (immediate and always works): **AI assistants → Connected assistants → Disconnect**.
- A setup that uses an API key is not a connection and is not listed there: revoke the key in **API Keys** to cut its access.
- In Claude: open the connector's page and choose **Disconnect** (it signs Claude out and shows **Connect** again), or open the three-dot menu and choose **Remove**.
- Team and Enterprise owners: **Organization settings → Connectors**, then **Remove from your team** or **Remove from your organization**. Members must reconnect if it is added again.

## Troubleshooting

**"Couldn't reach the MCP server".**
Claude connects from Anthropic's network on port 443 and rejects hostnames that resolve to private, loopback, CGNAT or link-local addresses. It uses IPv4 only: the hostname needs an `A` record. Check that your address opens from a phone on mobile data, that your firewall or WAF is not blocking Anthropic's ranges (<https://platform.claude.com/docs/en/api/ip-addresses>), and that `https://<your-domain>/.well-known/oauth-protected-resource/mcp` returns JSON.

**A private, `localhost` or plain-HTTP Hovod.**
It cannot be used from Claude web, desktop or mobile. Options: publish Hovod over HTTPS (a reverse proxy with a certificate, or a Cloudflare Tunnel or Tailscale Funnel while testing), or use a local client such as [Claude Code](claude-code.md), [Codex](codex.md) or [VS Code](vscode.md). Anthropic's documentation mentions MCP tunnels for private networks, but states that tunnels created in the Console are not available as connectors in claude.ai, so do not count on them for this.

**"Authorization with the MCP server failed" or an endless sign-in loop.**
Check `APP_URL` (it must be the address you typed into Claude), that your proxy does not redirect to another host (Claude drops the `Authorization` header when a redirect leaves the host), and that it passes `/.well-known/`, `/oauth/` and `/mcp` unchanged. See [Reverse proxy rules](../mcp.md#reverse-proxy-rules).

**It worked, then asked to reconnect.**
Changing or resetting your Hovod password, or choosing **Sign out of all other devices** (Settings → Account → Sessions), disconnects assistants on purpose. Select **Reconnect**.

**Claude says there are no Hovod tools.**
Switch Hovod on for the chat (the **+** menu) and check the access level you chose: a View only connection exposes read tools only.

Anthropic suggests reporting connection failures (with the reference ID in the error URL) at <https://github.com/anthropics/claude-ai-mcp/issues> when the problem is on Claude's side.

## Sources

Read on 13 December 2026:

- <https://claude.com/docs/connectors/custom/add-unlisted>
- <https://claude.com/docs/connectors/getting-started.md>
- <https://claude.com/docs/connectors/building/authentication>
- <https://claude.com/docs/connectors/building/troubleshooting.md>
- <https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp>
- <https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities>
- <https://platform.claude.com/docs/en/agents-and-tools/mcp-tunnels/overview>
