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

function hmac(key, value, encoding) {
  return crypto.createHmac('sha256', key).update(value, 'utf8').digest(encoding);
}

function createSigningKey(secretAccessKey, dateStamp, region) {
  const dateKey = hmac('AWS4' + secretAccessKey, dateStamp);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, 's3');
  return hmac(serviceKey, 'aws4_request');
}

async function loadAwsCredentials() {
  if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    return {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      sessionToken: process.env.AWS_SESSION_TOKEN
    };
  }

  // ECS task roles expose short-lived credentials through this runtime-only endpoint.
  const relativeUri = process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI;
  const fullUri = process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI;
  const credentialsUrl = relativeUri
    ? 'http://169.254.170.2' + relativeUri
    : fullUri;
  if (!credentialsUrl || !/^https?:\/\//i.test(credentialsUrl)) {
    const error = new Error('AWS credentials are unavailable. Configure an ECS task role or runtime credentials.');
    error.statusCode = 503;
    throw error;
  }
  const response = await fetch(credentialsUrl);
  if (!response.ok) throw new Error('AWS task-role credentials could not be loaded.');
  const credentials = await response.json();
  if (!credentials.AccessKeyId || !credentials.SecretAccessKey) {
    throw new Error('AWS task-role credentials response is invalid.');
  }
  return {
    accessKeyId: credentials.AccessKeyId,
    secretAccessKey: credentials.SecretAccessKey,
    sessionToken: credentials.Token
  };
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

  const credentials = await loadAwsCredentials();
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = dateStamp + '/' + region + '/s3/aws4_request';
  const key = 'products/' + crypto.randomUUID() + '.' + validation.value.extension;
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString();
  const fields = {
    key,
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'x-amz-algorithm': 'AWS4-HMAC-SHA256',
    'x-amz-credential': credentials.accessKeyId + '/' + credentialScope,
    'x-amz-date': amzDate
  };
  if (credentials.sessionToken) fields['x-amz-security-token'] = credentials.sessionToken;

  const conditions = [
    { bucket },
    { key },
    { 'Content-Type': contentType },
    { 'Cache-Control': 'public, max-age=31536000, immutable' },
    { 'x-amz-algorithm': 'AWS4-HMAC-SHA256' },
    { 'x-amz-credential': fields['x-amz-credential'] },
    { 'x-amz-date': amzDate },
    ['content-length-range', 1, 5 * 1024 * 1024]
  ];
  if (credentials.sessionToken) conditions.push({ 'x-amz-security-token': credentials.sessionToken });

  const policy = Buffer.from(JSON.stringify({ expiration: expiresAt, conditions })).toString('base64');
  const signingKey = createSigningKey(credentials.secretAccessKey, dateStamp, region);
  const signature = hmac(signingKey, policy, 'hex');
  fields.Policy = policy;
  fields['x-amz-signature'] = signature;

  return {
    uploadUrl: 'https://' + bucket + '.s3.' + region + '.amazonaws.com/',
    fields,
    objectKey: key,
    imageUrl: cloudFrontUrl + '/' + key,
    method: 'POST',
    expiresInSeconds: 300
  };
}

module.exports = { validateImageUpload, createProductImageUpload, createSigningKey };
