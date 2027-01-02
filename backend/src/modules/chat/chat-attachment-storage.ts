import { createHash, createHmac } from "node:crypto";
import { randomUUID } from "node:crypto";
import { env } from "../../config/env";

function getConfig() {
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) {
    throw new Error("Private chat attachment storage is not configured. Set the R2 environment variables.");
  }
  return {
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    bucket: env.R2_BUCKET_NAME,
  };
}

function sha256(value: Buffer | string) {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: Buffer | string, value: string) {
  return createHmac("sha256", key).update(value).digest();
}

function encodePath(value: string) {
  return value.split("/").map((segment) => encodeURIComponent(segment)).join("/");
}

async function signedRequest(method: "PUT" | "GET" | "DELETE", key: string, body?: Buffer, contentType?: string) {
  const config = getConfig();
  const url = new URL(`${config.endpoint}/${encodeURIComponent(config.bucket)}/${encodePath(key)}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256(body ?? Buffer.alloc(0));
  const headers: Record<string, string> = {
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) headers["content-type"] = contentType;
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers).sort().map((name) => `${name}:${(headers[name] ?? "").trim()}\n`).join("");
  const canonicalRequest = [method, url.pathname, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonicalRequest)].join("\n");
  const dateKey = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const regionKey = hmac(dateKey, "auto");
  const serviceKey = hmac(regionKey, "s3");
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const response = await fetch(url, {
    method,
    headers: { ...headers, Authorization: authorization },
    ...(method === "PUT" ? { body: new Uint8Array(body ?? Buffer.alloc(0)) } : {}),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`R2 request failed (${response.status}): ${detail}`);
  }
  return response;
}

export function createChatAttachmentStorageKey(conversationId: string, mimeType: string) {
  const extension = mimeType === "image/jpeg" ? "jpg"
    : mimeType === "image/png" ? "png"
    : mimeType === "image/webp" ? "webp" : "pdf";
  return `support-chat/${conversationId}/${randomUUID()}.${extension}`;
}

export async function putChatAttachmentObject(input: { key: string; body: Buffer; contentType: string }) {
  await signedRequest("PUT", input.key, input.body, input.contentType);
}

export async function getChatAttachmentObject(key: string) {
  const response = await signedRequest("GET", key);
  return { body: Buffer.from(await response.arrayBuffer()), contentType: response.headers.get("content-type") ?? "application/octet-stream" };
}

export async function deleteChatAttachmentObject(key: string) {
  await signedRequest("DELETE", key);
}
