# Connect Grok Build to Hovod

Grok Build is the new name of Cursor (renamed in November 2026). Its documentation moved to docs.grok.com, but many technical names still say *cursor*: the settings folder `.cursor/`, the install-link scheme `cursor://` and the callback address `www.cursor.com`. This guide uses the names you will actually see.

The desktop app runs on your machine, so it can reach a private Hovod. Grok Build's hosted web agents run in the vendor's cloud and cannot.

Your MCP address:

| Where | Address |
|-------|---------|
| Hovod Cloud | `https://app.hovod.dev/mcp` |
| Self-hosted | `https://<your-domain>/mcp` (or `http://localhost:3000/mcp` for the desktop app on the same machine) |

## Before you start

- A Hovod account.
- Grok Build registers itself through dynamic client registration. Hovod Cloud allows this. On a self-hosted server `MCP_OAUTH_DCR` must be `true` (the default): see [Self-hosting](../mcp.md#self-hosting).

## Connect with the install link

1. Open this link on the machine where Grok Build is installed:

   ```text
   cursor://anysphere.cursor-deeplink/mcp/install?name=Hovod&config=eyJ1cmwiOiJodHRwczovL2FwcC5ob3ZvZC5kZXYvbWNwIn0%3D
   ```

   The `config` value is `{"url":"https://app.hovod.dev/mcp"}` encoded in base64. For a self-hosted address, encode your own: `printf '{"url":"https://<your-domain>/mcp"}' | base64`, then URL-encode the result (`=` becomes `%3D`). The **AI assistants** page in Hovod builds the link for your server.
2. Grok Build shows the server to install. Accept, and sign in when asked: the Hovod window opens ([what you see](#what-you-see-in-hovod)).

## Connect by editing the settings file

Add Hovod to the global file `~/.cursor/mcp.json` (all projects) or to `.cursor/mcp.json` in a project:

```json
{
  "mcpServers": {
    "hovod": {
      "url": "https://app.hovod.dev/mcp"
    }
  }
}
```

Then open **Customize** in the sidebar and check that **hovod** is on. Grok Build's documentation does not name the sign-in button; it starts the OAuth sign-in for remote servers that require it. If no browser window opens, toggle the server off and on in **Customize**.

## What you see in Hovod

Hovod's consent screen opens in your browser:

- **Who is asking**: Grok Build registers through dynamic client registration, so Hovod cannot verify its domain. It shows **Unverified app — it will send you back to an app on this computer (localhost:8787)** for the desktop app, or the domain **www.cursor.com** for web agents. If the registered name contains *Cursor* or *Grok*, the title reads *An app claiming to be …*. Continue only if you started the connection from Grok Build a moment ago.
- **Organizations it can access** and **Access level** (**View only**, **View and edit**, **Full control**), as in [Access levels](../mcp.md#access-levels).
- **Allow access** or **Deny**.

**AI assistants** in the Hovod dashboard then lists the app, with its recent actions (see the [activity log](../mcp.md#assistant-activity-log)).

## Use it

Ask in the Agents window: *"List my 5 latest videos with their views this month."* By default Grok Build asks before using an MCP tool: use the arrow next to the tool name to see the arguments, then **Run tool** or **Skip**. In **Auto-review** mode, allowlisted tools run immediately and everything else goes to a classifier; keep Hovod's write tools out of the allowlist if you want a prompt each time.

For destructive actions Hovod adds its own confirmation, which Grok Build shows in its interface: see [Confirmations](../mcp.md#confirmations-for-destructive-actions).

## API key instead of sign-in

For automation, create a read-only key under **AI assistants → Advanced · Connect with an API key** and reference it by environment variable:

```json
{
  "mcpServers": {
    "hovod": {
      "url": "https://app.hovod.dev/mcp",
      "headers": { "Authorization": "Bearer ${env:HOVOD_API_KEY}" }
    }
  }
}
```

## Disconnect

- In Hovod (immediate): **AI assistants → Connected assistants → Disconnect**.
- A setup that uses an API key is not a connection and is not listed there: revoke the key in **API Keys** to cut its access.
- In Grok Build: open **Customize**, switch **hovod** off (disabled servers do not load), or remove it from the same screen or from `mcp.json`. For cloud agents, log out on the server's **Cloud** row in **Customize**; signing out locally does not sign out cloud agents.

## Troubleshooting

**The server does not appear or fails to start.**
Open the Output panel (`Ctrl+Shift+U`, or `Cmd+Shift+U` on macOS) and choose **MCP Logs**.

**The browser sign-in never opens, or fails on the redirect.**
Hovod accepts Grok Build's desktop redirect (`http://localhost:8787/callback`) and its web-agent redirect. If another application uses port 8787, free it and retry. A message about registration means `MCP_OAUTH_DCR` is `false` on your server: enable it or use an [API key](#api-key-instead-of-sign-in).

**Web agents cannot reach my server.**
Web and cloud agents connect from the vendor's cloud: they need a public HTTPS address. See [Which clients reach a private server](../mcp.md#which-clients-reach-a-private-server).

**Plain-HTTP or private server.**
The desktop app can reach it. If the sign-in refuses plain HTTP outside `localhost`, put Hovod behind HTTPS or use an API key.

**It stopped working after I changed my password.**
Changing or resetting your password, or choosing **Sign out of all other devices** (Settings → Account → Sessions), disconnects assistants on purpose. Sign in again.

**Behind a proxy.**
Forward `/mcp`, `/oauth/` and `/.well-known/` unchanged and keep the `Authorization` header: see [Reverse proxy rules](../mcp.md#reverse-proxy-rules).

## Sources

Read on 13 December 2026:

- <https://docs.grok.com/build/agents-window/mcp>
- <https://docs.grok.com/build/agents-window/mcp/install-links>
