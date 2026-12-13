import { PutBucketCorsCommand, type S3Client } from '@aws-sdk/client-s3';

export async function configureBucketCors(s3Client: S3Client, bucket: string): Promise<void> {
  await s3Client.send(new PutBucketCorsCommand({
    Bucket: bucket,
    CORSConfiguration: {
      CORSRules: [{
        AllowedOrigins: ['*'],
        AllowedMethods: ['GET', 'HEAD', 'PUT'],
        AllowedHeaders: ['*'],
        ExposeHeaders: ['ETag'],
        MaxAgeSeconds: 86400,
      }],
    },
  }));
}
