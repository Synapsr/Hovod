# Connect VS Code to Hovod

VS Code (with GitHub Copilot) runs on your machine, so it can reach any Hovod you can reach: Cloud, a public self-host, or a private server.

Your MCP address:

| Where | Address |
|-------|---------|
| Hovod Cloud | `https://app.hovod.dev/mcp` |
| Self-hosted | `https://<your-domain>/mcp` (or `http://localhost:3000/mcp` on your own machine) |

VS Code's MCP setup is changing. The documentation now describes a **native Copilot configuration** (`.mcp.json` with `mcpServers`, or `~/.copilot/mcp-config.json`) and marks the older **Local** configuration (`.vscode/mcp.json` with `servers`) as deprecated, to be removed in February 2027. Use the first section below; the second is for versions that still use the Local setup.

## Connect

1. Open the command palette and run **MCP: Add Server**, or run **Chat: Open Customizations**, choose **MCP Servers** and select **Add Server** (+).
2. Choose **HTTP (HTTP or Server-Sent Events)**.
3. Enter the MCP address above.
4. Enter a server ID: `hovod`.
5. Choose where to save it: **Global** then **Copilot Global** to use it in all workspaces, or the workspace `.mcp.json` to share it with your project.
6. Start the server (**MCP: List Servers** → `hovod` → **Start Server**), then choose **Authenticate** when VS Code offers it. A browser window opens: see [What you see in Hovod](#what-you-see-in-hovod).

### Or edit the file

Native configuration, `.mcp.json` at the root of a workspace or `~/.copilot/mcp-config.json` for all workspaces:

```json
{
  "mcpServers": {
    "hovod": {
      "type": "http",
      "url": "https://app.hovod.dev/mcp",
      "tools": ["*"]
    }
  }
}
```

`tools` lists the tools VS Code may offer (`["*"]` for all). It does not bypass VS Code's approval prompts.

### One-click link

VS Code supports an install link that opens the server's details for you to review before installing: `vscode:mcp/install?` followed by the URL-encoded JSON configuration (`vscode-insiders:` for Insiders). For Hovod Cloud:

```text
vscode:mcp/install?%7B%22name%22%3A%22hovod%22%2C%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Fapp.hovod.dev%2Fmcp%22%7D
```

The same link works from a web page through `https://vscode.dev/redirect?url=` followed by the URL-encoded `vscode:` link. VS Code's documentation shows this format with a command-line server as its example; the `type` and `url` fields follow the same configuration shape. If your VS Code rejects the link, use the steps above. The **AI assistants** page in Hovod builds links for your server.

### Older VS Code (Local configuration)

If **MCP: Add Server** writes `.vscode/mcp.json`, the file looks like this (a user-wide copy opens with **MCP: Open User Configuration**):

```json
{
  "servers": {
    "hovod": {
      "type": "http",
      "url": "https://app.hovod.dev/mcp"
    }
  }
}
```

## What you see in Hovod

Hovod's consent screen opens in your browser:

- **Who is asking**: *"VS Code wants to access your Hovod account"* with **Verified: vscode.dev**. VS Code registers through a client metadata document. If it falls back to dynamic registration instead, Hovod shows **Unverified app**.
- **Organizations it can access**: tick the organizations VS Code may use.
- **Access level**: **View only**, **View and edit** (preselected) or **Full control** (owners and admins only), always capped by your role. See [Access levels](../mcp.md#access-levels).
- **Allow access** or **Deny**.

**AI assistants** in the Hovod dashboard then lists VS Code as connected, with its recent actions (see the [activity log](../mcp.md#assistant-activity-log)).

## Use it

Open the Chat view in agent mode and ask: *"List my 5 latest videos with their views this month."* VS Code asks you to approve tool calls as they arrive. Hovod's ready-made prompts appear as slash commands in the chat: see [Ready-made prompts](../mcp.md#ready-made-prompts). Hovod's own confirmation for destructive actions is shown by VS Code as a form: see [Confirmations](../mcp.md#confirmations-for-destructive-actions).

## API key instead of sign-in

For a shared machine or automation, create a read-only key under **AI assistants → Advanced · Connect with an API key**, keep it in an environment variable, and reference it:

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

The snippet Hovod's dashboard prints uses the Local `.vscode/mcp.json` format (`servers`); for `.mcp.json`, rename `servers` to `mcpServers`. Do not paste the key into a file you commit. In the Local `.vscode/mcp.json`, add an `inputs` entry with `"id": "hovod-key"`, `"type": "promptString"` and `"password": true`, then use `"Authorization": "Bearer ${input:hovod-key}"` in `headers`. VS Code asks for the key once and keeps it out of the file.

## Disconnect

- In Hovod (immediate): **AI assistants → Connected assistants → Disconnect**.
- A setup that uses an API key is not a connection and is not listed there: revoke the key in **API Keys** to cut its access.
- In VS Code: **MCP: List Servers** → `hovod` → **Stop Server**, or open **Chat: Open Customizations** → **MCP Servers**, open the **...** menu of `hovod` and choose **Disable** or **Uninstall**. If **Uninstall** is missing, remove the `hovod` entry from the file you edited. **MCP: Reset Trust** resets VS Code's trust decisions for MCP servers. VS Code's documentation does not describe a separate sign-out for the stored sign-in: the Hovod-side **Disconnect** is what revokes it.

## Troubleshooting

**Where are the logs?**
**MCP: List Servers** → `hovod` → **Show Output**.

**The server does not start.**
Workspace `.mcp.json` and `.vscode/mcp.json` follow Workspace Trust: in Restricted Mode they do not run. Trust the workspace, or use the global file.

**The server is blocked.**
Your organization may restrict MCP servers (the `chat.mcp.access` setting and an admin allowlist). Ask your administrator.

**Sign-in fails.**
Make sure `APP_URL` on your server is the address you entered, and that your proxy forwards `/mcp`, `/oauth/` and `/.well-known/` unchanged and keeps the `Authorization` header: see [Reverse proxy rules](../mcp.md#reverse-proxy-rules).

**Self-hosted on a private or plain-HTTP address.**
VS Code runs locally, so a private address works. If sign-in refuses plain HTTP outside `localhost`, put Hovod behind HTTPS or use an [API key](#api-key-instead-of-sign-in).

**It stopped working after I changed my password.**
Changing or resetting your password, or choosing **Sign out of all other devices** (Settings → Account → Sessions), disconnects assistants on purpose. Choose **Authenticate** again.

## Sources

Read on 13 December 2026:

- <https://code.visualstudio.com/docs/agent-customization/mcp-servers> (the page at `/docs/copilot/customization/mcp-servers`)
- <https://code.visualstudio.com/docs/agents/reference/mcp-configuration>
- <https://code.visualstudio.com/docs/agents/run/manage-mcp-servers>
- <https://code.visualstudio.com/api/extension-guides/ai/mcp> (install link format)
