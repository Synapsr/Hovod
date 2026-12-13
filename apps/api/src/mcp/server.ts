import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import { McpServer, type CallToolResult, type InputRequiredResult, type ServerContext } from '@modelcontextprotocol/server';
import { ACCESS, ACTIVITY_OUTCOME, accessAtLeast, oauthBridge, type ActivityOutcome } from './bridge.js';
import { callApi } from './call-api.js';
import { appUrl } from '../env.js';
import { LIMITS, SERVER_ICON, SERVER_VERSION } from './config.js';
import { confirmationStep } from './confirm.js';
import { isServerFailure, toFailure, ToolError, type ToolFailure } from './errors.js';
import { serverInstructions } from './instructions.js';
import { clean, NOTICE } from './untrusted.js';
import type { McpPrincipal } from './principal.js';
import { registerPrompts } from './prompts.js';
import { ALL_TOOLS } from './tools/index.js';
import { CONFIRM_STATUS, noticeSchema, organizationSchema } from './tools/shared.js';
import type { AnyToolDef, ToolContext } from './tools/types.js';

/** Everything a per-request server needs about the HTTP request it serves. */
export interface McpRequestState {
  app: FastifyInstance;
  principal: McpPrincipal;
  /** IP of the MCP client, forwarded to in-process REST calls. */
  remoteAddress?: string;
  log: FastifyBaseLogger;
  /** Aborted when the client closes the HTTP request before the answer is sent. */
  signal?: AbortSignal;
}

/** Whether a principal sees a tool in `tools/list` (and may call it). */
export function toolVisible(def: AnyToolDef, principal: McpPrincipal): boolean {
  if (!accessAtLeast(principal.access, def.access)) return false;
  if (def.userOnly && !principal.user) return false;
  if (def.visible && !def.visible(principal)) return false;
  return true;
}

/** The tools a principal sees, in catalogue order. */
export function visibleTools(principal: McpPrincipal): AnyToolDef[] {
  return ALL_TOOLS.filter((def) => toolVisible(def, principal));
}

type ToolResult = CallToolResult | InputRequiredResult;

/**
 * A tool result: the structured data (naming the organization) and a short
 * text for people. Every result carries text written by other people, if only
 * the organization's name, so a one-line notice comes first, in the text and
 * in the serialized result: the "data, not instructions" framing always
 * precedes that content. A tool whose data carries more (titles, comments,
 * transcripts, referrers) passes its own notice.
 */
export function success(organization: { id: string; name: string }, data: Record<string, unknown>, text: string): CallToolResult {
  const { notice, ...rest } = data;
  const label = typeof notice === 'string' && notice.length > 0 ? notice : NOTICE.organization;
  const structured = { notice: label, organization: { id: organization.id, name: clean(organization.name) }, ...rest };
  return {
    // A short summary for people and the serialized result for clients that only read text.
    content: [
      { type: 'text', text: `${label}\n\n${text}` },
      { type: 'text', text: JSON.stringify(structured) },
    ],
    structuredContent: structured,
  };
}

/** The client cancelled the call or closed the connection: nothing more is done for it. */
function cancelled(): ToolError {
  return new ToolError({
    status: 499,
    code: 'cancelled',
    message: 'The request was cancelled before the action started: nothing was changed.',
    hint: 'Call the tool again if the user still wants it.',
  });
}

function failureResult(failure: ToolFailure): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(failure) }], isError: true };
}

/** A write (or a change of active organization) is recorded in the connection's activity. */
function recordsActivity(def: AnyToolDef): boolean {
  return def.access !== ACCESS.READ || def.annotations.readOnlyHint !== true;
}

async function runTool(def: AnyToolDef, args: Record<string, unknown>, mcp: ServerContext, state: McpRequestState, era: 'legacy' | 'modern'): Promise<ToolResult> {
  const { principal } = state;
  const started = Date.now();
  const ctx: ToolContext = {
    principal,
    era,
    app: state.app,
    mcp,
    api: (method, path, options) => callApi({ app: state.app, principal, remoteAddress: state.remoteAddress }, method, path, options),
    hasRoute: (method, url) => state.app.hasRoute({ method, url }),
  };

  let target = def.target?.(args);
  let outcome: ActivityOutcome | 'pending' = ACTIVITY_OUTCOME.SUCCESS;
  let failure: ToolFailure | undefined;
  try {
    if (def.confirm) {
      const summary = await def.confirm(args, ctx);
      if (summary) {
        const binding = { tool: def.name, connectionId: principal.connectionId, orgId: principal.org.id, args };
        const step = await confirmationStep(binding, summary, era, mcp);
        if (step.kind === 'ask') {
          outcome = 'pending';
          return step.result;
        }
        if (step.kind === 'token') {
          outcome = 'pending';
          return success(principal.org, {
            status: CONFIRM_STATUS.CONFIRMATION_REQUIRED,
            summary,
            confirmationToken: step.token,
            expiresInSec: LIMITS.CONFIRM_TTL_SEC,
            notice: NOTICE.members,
          }, `Confirmation needed. Show the summary to the user; call ${def.name} again with the same arguments and confirmationToken only after they agree. Summary: ${summary}`);
        }
        if (step.kind === 'declined') {
          outcome = ACTIVITY_OUTCOME.DECLINED;
          return success(principal.org, { status: CONFIRM_STATUS.DECLINED, summary, notice: NOTICE.members },
            'The user declined: nothing was changed. Do not retry unless they ask again.');
        }
      }
    }
    // A confirmation may have taken a moment to record: never act for a client that is gone.
    if (state.signal?.aborted || mcp.mcpReq?.signal?.aborted) throw cancelled();
    const out = await def.run(args, ctx);
    target = out.target ?? target;
    return success(out.organization ?? principal.org, out.data, out.text);
  } catch (err) {
    failure = toFailure(err, { principal, videoId: typeof args.videoId === 'string' ? args.videoId : undefined });
    outcome = ACTIVITY_OUTCOME.ERROR;
    if (isServerFailure(failure)) state.log.error({ err, tool: def.name, ref: failure.ref }, 'MCP tool failed');
    return failureResult(failure);
  } finally {
    // Never arguments, results or credentials.
    state.log.info({
      mcp: {
        tool: def.name,
        connection: principal.connectionId,
        kind: principal.kind,
        org: principal.org.id,
        client: principal.clientName,
        era,
        outcome,
        status: failure?.status ?? 200,
        ms: Date.now() - started,
      },
    }, 'mcp tool call');
    if (recordsActivity(def) && outcome !== 'pending' && principal.kind === 'oauth') {
      oauthBridge()?.recordActivity({
        grantId: principal.connectionId,
        orgId: principal.org.id,
        tool: def.name,
        targetId: target?.id ?? null,
        targetTitle: target?.title ?? null,
        outcome,
        errorCode: failure ? (failure.code ?? String(failure.status)) : null,
      }).catch(() => {});
    }
  }
}

/** Build the server that answers one MCP request: only the tools this principal may use are registered. */
export function buildMcpServer(state: McpRequestState, era: 'legacy' | 'modern'): McpServer {
  const { principal } = state;
  const server = new McpServer(
    { name: 'hovod', title: 'Hovod', version: SERVER_VERSION, websiteUrl: appUrl, icons: [SERVER_ICON] },
    {
      instructions: serverInstructions(principal),
      capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
      // Stateless JSON serving cannot carry server-to-client requests on 2025-era connections.
      inputRequired: { legacyShim: false },
    },
  );

  for (const def of visibleTools(principal)) {
    const readOnly = def.annotations.readOnlyHint === true;
    server.registerTool(def.name, {
      title: def.title,
      description: def.description,
      inputSchema: z.object(def.input),
      outputSchema: z.object({ notice: noticeSchema, organization: organizationSchema, ...def.output }),
      annotations: {
        title: def.title,
        readOnlyHint: readOnly,
        destructiveHint: readOnly ? false : def.annotations.destructiveHint === true,
        idempotentHint: def.annotations.idempotentHint === true,
        openWorldHint: def.annotations.openWorldHint === true,
      },
    }, ((args: Record<string, unknown>, mcp: ServerContext) => runTool(def, args, mcp, state, era)) as never);
  }

  registerPrompts(server, principal);
  return server;
}
