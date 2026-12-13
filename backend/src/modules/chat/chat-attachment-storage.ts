import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "../../config/env";

let client: S3Client | null = null;

function getR2Config() {
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) {
    throw new Error("Private chat attachment storage is not configured. Set the R2 environment variables.");
  }
  return {
    bucket: env.R2_BUCKET_NAME,
    client: client ??= new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
    }),
  };
}

export function createChatAttachmentStorageKey(conversationId: string, mimeType: string) {
  const extension = mimeType === "image/jpeg" ? "jpg"
    : mimeType === "image/png" ? "png"
    : mimeType === "image/webp" ? "webp" : "pdf";
  return `support-chat/${conversationId}/${randomUUID()}.${extension}`;
}

export async function putChatAttachmentObject(input: {
  key: string; body: Buffer; contentType: string;
}) {
  const { client: s3, bucket } = getR2Config();
  await s3.send(new PutObjectCommand({
    Bucket: bucket, Key: input.key, Body: input.body, ContentType: input.contentType,
    Metadata: { purpose: "temporary-support-chat-attachment" },
  }));
}

export async function getChatAttachmentObject(key: string) {
  const { client: s3, bucket } = getR2Config();
  const result = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!result.Body) throw new Error("Attachment object has no content");
  const body = await result.Body.transformToByteArray();
  return { body: Buffer.from(body), contentType: result.ContentType ?? "application/octet-stream" };
}

export async function deleteChatAttachmentObject(key: string) {
  const { client: s3, bucket } = getR2Config();
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
