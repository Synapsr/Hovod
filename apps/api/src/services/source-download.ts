import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { SOURCE_ARCHIVE, type assets } from '@hovod/db';
import { env } from '../env.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';
import { s3Client, s3PublicClient } from '../s3.js';

export async function sourceDownload(asset: Pick<typeof assets.$inferSelect, 'sourceKey' | 'title'> & { sourceArchive: string | null }) {
  if (asset.sourceArchive === SOURCE_ARCHIVE.PENDING) {
    throw new AppError(409, 'Original is still being archived. Try again later.', 'archive_pending');
  }
  if (asset.sourceArchive === SOURCE_ARCHIVE.ATTENTION) {
    throw new AppError(503, 'Original archival requires operator attention.', 'archive_attention');
  }
  if (!asset.sourceKey) throw new NotFoundError('No source file available');

  const object = { Bucket: env.S3_BUCKET, Key: asset.sourceKey };
  const head = await s3Client.send(new HeadObjectCommand(object)).catch((err) => {
    if (err.$metadata?.httpStatusCode === 404 || err.name === 'NotFound' || err.name === 'NoSuchKey') {
      throw new NotFoundError('Original source file not found');
    }
    throw new AppError(503, 'Unable to verify the original source file. Try again later.');
  });
  const downloadUrl = await getSignedUrl(s3PublicClient, new GetObjectCommand({
    ...object,
    ResponseContentDisposition: `attachment; filename="${encodeURIComponent(asset.title)}.mp4"`,
  }), { expiresIn: 3600 });
  return { downloadUrl, fileSizeBytes: head.ContentLength ?? null };
}
