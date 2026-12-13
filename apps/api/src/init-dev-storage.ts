import { setTimeout as sleep } from 'node:timers/promises';
import { CreateBucketCommand, HeadBucketCommand, PutBucketPolicyCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import { S3_PATHS } from '@hovod/db';
import { z } from 'zod/v3';
import { configureBucketCors } from './bucket-cors.js';

const env = z.object({
  S3_BUCKET: z.string().min(1),
  S3_REGION: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
}).parse(process.env);

// Never apply this replacement policy to a deployment's external S3_ENDPOINT.
const client = new S3Client({
  endpoint: 'http://rustfs:9000',
  forcePathStyle: true,
  region: env.S3_REGION,
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  },
  maxAttempts: 1,
  requestHandler: { connectionTimeout: 2000, requestTimeout: 5000, throwOnRequestTimeout: true },
});
const Bucket = env.S3_BUCKET;

for (let attempt = 1; ; attempt++) {
  try {
    await client.send(new HeadBucketCommand({ Bucket }));
    break;
  } catch (error) {
    if (error instanceof Error && error.name === 'NotFound') {
      await client.send(new CreateBucketCommand({ Bucket }));
      break;
    }
    if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 403) {
      console.error('RustFS denied access. Check the S3 credentials in .env against the existing volume.');
      process.exit(1);
    }
    if (attempt >= 30) throw error;
    await sleep(1000);
  }
}

await client.send(new PutBucketPolicyCommand({
  Bucket,
  Policy: JSON.stringify({
    Version: '2012-10-17',
    Statement: [{
      Effect: 'Allow',
      Principal: '*',
      Action: 's3:GetObject',
      Resource: [S3_PATHS.PLAYBACK_PREFIX, S3_PATHS.SETTINGS_PREFIX]
        .map(prefix => `arn:aws:s3:::${Bucket}/${prefix}/*`),
    }],
  }),
}));
await configureBucketCors(client, Bucket);
console.log(`Configured local bucket ${Bucket} for playback and browser uploads.`);
