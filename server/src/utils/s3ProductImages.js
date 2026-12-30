'use strict';

const crypto = require('crypto');

const IMAGE_TYPES = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif'
});

function validateImageUpload({ contentType, fileName, sizeBytes }) {
  if (!Object.prototype.hasOwnProperty.call(IMAGE_TYPES, contentType)) {
    return { error: 'Only JPEG, PNG, WebP and AVIF images are supported.' };
  }
  if (typeof fileName !== 'string' || !fileName.trim() || fileName.length > 180) {
    return { error: 'A valid image file name is required.' };
  }
  if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > 5 * 1024 * 1024) {
    return { error: 'Image size must be between 1 byte and 5 MB.' };
  }
  return { value: { extension: IMAGE_TYPES[contentType] } };
}

async function createProductImageUpload({ contentType, fileName, sizeBytes }) {
  const validation = validateImageUpload({ contentType, fileName, sizeBytes });
  if (validation.error) {
    const error = new Error(validation.error);
    error.statusCode = 400;
    throw error;
  }

  const bucket = process.env.AWS_S3_PRODUCT_BUCKET;
  const region = process.env.AWS_REGION;
  const cloudFrontUrl = String(process.env.AWS_CLOUDFRONT_URL || '').replace(/\/+$/, '');
  if (!bucket || !region || !cloudFrontUrl) {
    const error = new Error('AWS product image storage is not configured.');
    error.statusCode = 503;
    throw error;
  }

  // The AWS SDK default credential chain uses an ECS task role in production.
  // Never accept long-lived access keys from request data or browser code.
  const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
  const { createPresignedPost } = require('@aws-sdk/s3-presigned-post');
  const client = new S3Client({ region });
  const key = 'products/' + crypto.randomUUID() + '.' + validation.value.extension;
  const presigned = await createPresignedPost(client, {
    Bucket: bucket,
    Key: key,
    Expires: 300,
    Fields: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=31536000, immutable' },
    Conditions: [
      ['content-length-range', 1, 5 * 1024 * 1024],
      ['eq', '$Content-Type', contentType],
      ['eq', '$Cache-Control', 'public, max-age=31536000, immutable']
    ]
  });

  return {
    uploadUrl: presigned.url,
    fields: presigned.fields,
    objectKey: key,
    imageUrl: cloudFrontUrl + '/' + key,
    method: 'POST',
    expiresInSeconds: 300
  };
}

module.exports = { validateImageUpload, createProductImageUpload };
