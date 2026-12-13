import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { and, eq, desc, sql } from 'drizzle-orm';
import { z } from 'zod/v3';
import { nanoid } from 'nanoid';
import { assets, comments, ASSET_STATUS, ID_LENGTH, REACTION_EMOJIS, readPublicSettings } from '@hovod/db';
import { db } from '../db.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';
import { hasOrgReadAccess } from '../middleware/auth.js';
import { findAssetOrFail } from '../services/asset.js';
import { canModerateComments, deleteAssetComment } from '../services/comment-moderation.js';
import { REACTION_RATE_LIMIT, getReactionState, reactionSessionId, reactionStateQuery, resolveReactionTarget, setReaction } from '../services/reactions.js';

function emailToGravatarHash(email: string): string {
  return createHash('md5').update(email.trim().toLowerCase()).digest('hex');
}

const createCommentBody = z.object({
  authorName: z.string().trim().min(1).max(100),
  authorEmail: z.string().email().max(255),
  body: z.string().trim().min(1).max(2000),
  timestampSec: z.number().int().nonnegative().optional(),
});

const listCommentsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

const createReactionBody = z.object({
  emoji: z.enum(REACTION_EMOJIS),
  sessionId: reactionSessionId,
  /** Desired state; without it the reaction is toggled. */
  active: z.boolean().optional(),
});

/** The ready asset behind a playback id. */
async function findPlaybackAsset(playbackId: string) {
  const [asset] = await db
    .select({ id: assets.id, orgId: assets.orgId, publicSettings: assets.publicSettings })
    .from(assets)
    .where(and(eq(assets.playbackId, playbackId), eq(assets.status, ASSET_STATUS.READY)))
    .limit(1);

  if (!asset) throw new NotFoundError('Playback not found');
  return asset;
}

const commentsDisabled = () => new AppError(403, 'Comments are turned off for this video', 'interactions_disabled');

/**
 * The ready asset behind a playback id, if its comments are on. When the owner
 * turns `publicSettings.showComments` off, nobody can post a comment: the
 * hidden section must not stay writable through the API.
 */
async function resolveCommentTarget(playbackId: string): Promise<{ id: string }> {
  const asset = await findPlaybackAsset(playbackId);
  if (!readPublicSettings(asset.publicSettings).showComments) throw commentsDisabled();
  return { id: asset.id };
}

export async function commentRoutes(app: FastifyInstance) {
  /* POST /v1/playback/:playbackId/comments — Create a comment (public) */
  app.post<{ Params: { playbackId: string }; Body: z.infer<typeof createCommentBody> }>(
    '/v1/playback/:playbackId/comments',
    async (request, reply) => {
      const { playbackId } = request.params;
      const body = createCommentBody.parse(request.body);
      const asset = await resolveCommentTarget(playbackId);

      const id = nanoid(ID_LENGTH.COMMENT);
      const now = new Date();

      await db.insert(comments).values({
        id,
        assetId: asset.id,
        playbackId,
        authorName: body.authorName,
        authorEmail: body.authorEmail,
        body: body.body,
        timestampSec: body.timestampSec ?? null,
        createdAt: now,
      });

      reply.code(201);
      return {
        data: {
          id,
          authorName: body.authorName,
          emailHash: emailToGravatarHash(body.authorEmail),
          body: body.body,
          timestampSec: body.timestampSec ?? null,
          createdAt: now.toISOString(),
        },
      };
    },
  );

  /*
   * GET /v1/playback/:playbackId/comments — List comments (public). While the
   * video's comments are off, only its organization can still read them (a
   * member session or one of its API keys), so stored comments can be moderated.
   */
  app.get<{ Params: { playbackId: string }; Querystring: z.infer<typeof listCommentsQuery> }>(
    '/v1/playback/:playbackId/comments',
    async (request) => {
      const { playbackId } = request.params;
      const { limit, offset } = listCommentsQuery.parse(request.query);
      const asset = await findPlaybackAsset(playbackId);
      if (!readPublicSettings(asset.publicSettings).showComments && !(await hasOrgReadAccess(request, asset.orgId))) {
        throw commentsDisabled();
      }

      const [rows, countResult] = await Promise.all([
        db
          .select()
          .from(comments)
          .where(eq(comments.playbackId, playbackId))
          .orderBy(desc(comments.createdAt))
          .limit(limit)
          .offset(offset),
        db
          .select({ count: sql<number>`COUNT(*)` })
          .from(comments)
          .where(eq(comments.playbackId, playbackId)),
      ]);

      return {
        data: {
          comments: rows.map((c) => ({
            id: c.id,
            authorName: c.authorName,
            emailHash: emailToGravatarHash(c.authorEmail),
            body: c.body,
            timestampSec: c.timestampSec,
            createdAt: c.createdAt.toISOString(),
          })),
          total: Number(countResult[0].count),
        },
      };
    },
  );

  /* DELETE /v1/assets/:id/comments/:commentId — Remove a comment (owners and admins) */
  app.delete<{ Params: { id: string; commentId: string } }>(
    '/v1/assets/:id/comments/:commentId',
    async (request) => {
      // The role first: a caller who may not moderate learns nothing about which assets exist.
      const allowed = await canModerateComments(db, {
        orgId: request.orgId!,
        userId: request.userId,
        apiKeyId: request.apiKeyId,
      });
      if (!allowed) throw new AppError(403, 'Only owners and admins can delete comments');
      const asset = await findAssetOrFail(request.params.id, request.orgId);

      const deleted = await deleteAssetComment(db, asset.id, request.params.commentId);
      if (!deleted) throw new NotFoundError('Comment not found');

      return { data: { id: request.params.commentId, deleted: true } };
    },
  );

  /* ─── Reactions ─────────────────────────────────────────── */

  /* POST /v1/playback/:playbackId/reactions — Add, remove or toggle a reaction (public) */
  app.post<{ Params: { playbackId: string }; Body: z.infer<typeof createReactionBody> }>(
    '/v1/playback/:playbackId/reactions',
    { config: { rateLimit: REACTION_RATE_LIMIT } },
    async (request) => {
      const body = createReactionBody.parse(request.body);
      const target = await resolveReactionTarget(request.params.playbackId);
      return { data: await setReaction(target, body.sessionId, body.emoji, body.active) };
    },
  );

  /* GET /v1/playback/:playbackId/reactions — Get reaction counts (public) */
  app.get<{ Params: { playbackId: string }; Querystring: { sessionId?: string } }>(
    '/v1/playback/:playbackId/reactions',
    async (request) => {
      const { sessionId } = reactionStateQuery.parse(request.query);
      const target = await resolveReactionTarget(request.params.playbackId);
      return { data: await getReactionState(target.playbackId, sessionId) };
    },
  );
}
