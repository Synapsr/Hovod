# Connect other MCP clients to Hovod

Hovod's MCP endpoint is standard: any client that supports remote ("Streamable HTTP") MCP servers with OAuth can connect, and any client that can send an HTTP header can connect with an API key. This page covers Gemini CLI, the generic recipe for other clients, and API-key access for headless setups.

Your MCP address:

| Where | Address |
|-------|---------|
| Hovod Cloud | `https://app.hovod.dev/mcp` |
| Self-hosted | `https://<your-domain>/mcp` (or `http://localhost:3000/mcp` on your own machine) |

Looking for a specific assistant? See [Claude](claude.md), [ChatGPT](chatgpt.md), [Claude Code](claude-code.md), [Grok Build](grok-build.md), [VS Code](vscode.md) or [Codex](codex.md).

## Gemini CLI

Gemini CLI runs on your machine, so it can reach any Hovod you can reach.

### Connect

1. Add the server. `--scope user` stores it in `~/.gemini/settings.json` for all projects; the default scope is the current project (`.gemini/settings.json`).

   ```bash
   gemini mcp add --transport http --scope user hovod https://app.hovod.dev/mcp
   ```

   Or edit the settings file yourself:

   ```json
   {
     "mcpServers": {
       "hovod": {
         "httpUrl": "https://app.hovod.dev/mcp"
       }
     }
   }
   ```

   `httpUrl` is the Streamable HTTP endpoint; `url` would select the older SSE transport, which Hovod does not use.
2. Start Gemini CLI. When Hovod answers that sign-in is required, Gemini CLI discovers the sign-in endpoints, registers itself and opens your browser. If it does not, run `/mcp auth hovod`, or `/mcp auth` to list servers that need it.
3. Allow access in the Hovod window that opens: see [What you see in Hovod](#what-you-see-in-hovod).

Gemini CLI needs a browser on the same machine. In a headless session, over SSH or in a container, use an [API key](#api-key-access) instead.

### Use it

Gemini CLI names the tools `mcp_hovod_<tool>`, for example `mcp_hovod_list_videos`. Keep the server named `hovod`, with no underscore. Gemini CLI asks before running a tool unless the server has `"trust": true`: leave it off for Hovod, so writes keep prompting.

Clients that do not show confirmation forms, which includes most clients not named in these guides, get Hovod's two-step flow for destructive actions: the assistant shows you a summary and calls again only after you agree. See [Confirmations](../mcp.md#confirmations-for-destructive-actions).

### Disconnect

- In Hovod (immediate): **AI assistants → Connected assistants → Disconnect**.
- A setup that uses an API key is not a connection and is not listed there: revoke the key in **API Keys** to cut its access.
- In Gemini CLI: `gemini mcp remove --scope user hovod`, or `gemini mcp disable hovod` to keep the entry. Stored sign-in tokens live in `~/.gemini/mcp-oauth-tokens.json`; Gemini CLI re-checks them before each connection and drops invalid ones.

### Troubleshooting

- **Sign-in fails with an issuer message.** Gemini CLI checks the `iss` value in the sign-in response against Hovod's metadata. Hovod returns it on every response; a mismatch means `APP_URL` is not the address you typed. Fix `APP_URL`.
- **"Unverified app".** Gemini CLI registers itself dynamically, so Hovod cannot verify its domain. Continue if you started the connection from Gemini CLI a moment ago. On a self-hosted server, `MCP_OAUTH_DCR` must be `true` (the default).
- **Tool names are cut off.** Gemini CLI shortens names over 63 characters; Hovod's names are well below.
- **Timeouts.** The default tool timeout is ten minutes (`timeout`, in milliseconds). Hovod tools finish much sooner.

## API-key access

For headless clients, CI jobs and servers that cannot open a browser, authenticate with a Hovod API key. This is Hovod's own credential, sent on every request:

```http
Authorization: Bearer mk_live_…
```

`X-Api-Key: mk_live_…` is accepted too.

1. In Hovod, as an owner or admin, open **AI assistants → Advanced · Connect with an API key**. Hovod creates a **read-only key valid for 90 days**, shows it once, and prints ready-to-paste settings for each client. Create a read+write key from **API keys** only if the job needs to change things.
2. Store the key in an environment variable or a secret store. Never put it in a repository, a screenshot or a chat.
3. Give the client the address and the header. For Gemini CLI:

   ```bash
   gemini mcp add --transport http --scope user \
     --header "Authorization: Bearer $HOVOD_API_KEY" hovod https://app.hovod.dev/mcp
   ```

   Gemini CLI writes the header into its settings file, so keep that file private.

What changes with a key:

- The connection has no signed-in person: it serves the key's organization only, with the key's access (`read` or `read+write`).
- Tools that need a person are hidden: members, API keys, switching organizations. `list_organizations` shows just the key's organization.
- Nothing can create keys through MCP, on purpose.
- Revoke the key in **API keys** to cut the access. It appears there with its last use.
- ChatGPT does not accept static keys; use its sign-in flow.

The key's settings for Claude Code, VS Code, Grok Build and Codex are in their own guides.

## Any other MCP client

A client that follows the current MCP authorization rules needs nothing else from you than the address. What it does:

1. Calls `/mcp` without a credential and receives `401` with a `WWW-Authenticate: Bearer resource_metadata="…"` header.
2. Reads the protected-resource metadata at `/.well-known/oauth-protected-resource/mcp` and the authorization-server metadata at `/.well-known/oauth-authorization-server`.
3. Registers: Hovod accepts **client ID metadata documents** (the `client_id` is an `https` URL of a JSON document, preferred) and **dynamic client registration** (RFC 7591, when `MCP_OAUTH_DCR` is on).
4. Starts the authorization code flow with **PKCE `S256`** (the only method accepted) and the `resource` parameter set to the MCP address. The response carries `iss` (RFC 9207). Redirect URIs must match exactly, except for the port of a loopback address (`http://127.0.0.1`, `http://localhost`, `http://[::1]`).
5. Exchanges the code at `/oauth/token` (form-encoded) and sends `Authorization: Bearer hvd_at_…` on every call. Access tokens last one hour; refresh tokens rotate on every use and expire after 90 days without use. Reusing an old refresh token more than 30 seconds after it was rotated disconnects the connection (within 30 seconds it is only refused).

Check from a shell that your server answers like this:

```bash
curl -si -X POST https://app.hovod.dev/mcp | head -5
curl -s https://app.hovod.dev/.well-known/oauth-protected-resource/mcp
curl -s https://app.hovod.dev/.well-known/oauth-authorization-server
```

The first must show `401` and the `WWW-Authenticate` line. The two documents must name your own address as `resource` and `issuer`. To explore the tools without writing a client, use the MCP Inspector (`npx @modelcontextprotocol/inspector`) against the address.

Other details a client author may need:

- `/mcp` accepts `POST` only and answers plain JSON (no event stream); `GET`, `PUT`, `PATCH` and `DELETE` answer `405` (`Allow: POST`); a preflight from an origin that is not allowed answers `403`. The endpoint serves both the 2026-07-28 revision and 2025-era clients that still open with `initialize`.
- Browser-based clients must have their origin in `MCP_ALLOWED_ORIGINS`; clients that run server-side or on your desktop send no `Origin` and are not affected.
- Endpoint details: [API reference](../api-reference.md#oauth-and-mcp).

Other assistants whose vendors document remote MCP with OAuth and dynamic registration also work with Hovod using this recipe. At the time of writing these include Devin Desktop (formerly Windsurf) and Le Chat. Le Chat, like Claude and ChatGPT, connects from the vendor's cloud and needs a public HTTPS address.

## What you see in Hovod

Whatever the client, the Hovod consent screen shows:

- **Who is asking**: the client's name. Clients registered through a metadata document show **Verified:** and the domain. Clients that registered dynamically show **Unverified app** and the address they will return you to.
- **Organizations it can access**: tick the organizations the client may use.
- **Access level**: **View only**, **View and edit** (preselected) or **Full control** (owners and admins only), capped by your role. See [Access levels](../mcp.md#access-levels).
- **Allow access** or **Deny**.

Every OAuth connection then appears under **AI assistants → Connected assistants**, with its recent actions (see the [activity log](../mcp.md#assistant-activity-log)) and a **Disconnect** button.

## Troubleshooting

**The client says it cannot discover the authorization server.**
Run the three `curl` checks above. A missing `WWW-Authenticate` header or a `404` on `/.well-known/…` means a proxy is swallowing those paths. See [Reverse proxy rules](../mcp.md#reverse-proxy-rules).

**Registration is refused.**
`MCP_OAUTH_DCR` is `false` on your server and the client does not publish a metadata document. Switch it on, or use an API key.

**`redirect_uri` mismatch.**
The client sent a redirect address that is not the one it registered. Remove the client's saved registration and connect again.

**Plain-HTTP or private address.**
Many clients refuse to run OAuth against plain HTTP outside `localhost`. Serve Hovod over HTTPS, or use an API key. Cloud-hosted clients cannot reach a private address at all: see [Which clients reach a private server](../mcp.md#which-clients-reach-a-private-server).

## Sources

Read on 13 December 2026:

- Gemini CLI: <https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md>
- MCP authorization: <https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization>
- Client registration and discovery: <https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration.md> and <https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery.md>
- Devin Desktop: <https://docs.devin.ai/desktop/cascade/mcp>
- Le Chat: <https://docs.mistral.ai/le-chat/knowledge-integrations/connectors/mcp-connectors>
