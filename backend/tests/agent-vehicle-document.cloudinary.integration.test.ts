import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getCloudinary } from "../src/config/cloudinary";
import { env } from "../src/config/env";

const enabled = process.env.RUN_CLOUDINARY_INTEGRATION === "true";
const uploadedPublicIds: string[] = [];

describe.skipIf(!enabled)("Cloudinary authenticated raw vehicle document integration", () => {
  afterAll(async () => {
    if (uploadedPublicIds.length === 0) return;
    const cloudinary = getCloudinary();
    await Promise.all(uploadedPublicIds.map(async (publicId) => {
      const result = await cloudinary.uploader.destroy(publicId, {
        resource_type: "raw",
        type: "authenticated",
        invalidate: true,
      });
      if (result.result !== "ok" && result.result !== "not found") {
        throw new Error("Cloudinary integration asset cleanup was not confirmed");
      }
    }));
  }, 30_000);

  it("uploads an authenticated raw PDF, blocks unsigned access, serves a signed download, and deletes it", async () => {
    const cloudinary = getCloudinary();
    const publicId = `integration-tests/vehicle-documents/${randomUUID()}.pdf`;
    const pdf = Buffer.from("%PDF-1.4\\nVehicle document integration test\\n%%EOF\\n", "utf8");

    const upload = await new Promise<{ public_id: string; resource_type: string; type: string }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({
        resource_type: "raw",
        type: "authenticated",
        public_id: publicId,
        overwrite: false,
        use_filename: false,
        unique_filename: false,
      }, (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Cloudinary returned no upload result"));
          return;
        }
        resolve({
          public_id: result.public_id,
          resource_type: result.resource_type,
          type: result.type,
        });
      });
      stream.end(pdf);
    });

    uploadedPublicIds.push(upload.public_id);
    expect(upload.public_id).toBe(publicId);
    expect(upload.resource_type).toBe("raw");
    expect(upload.type).toBe("authenticated");

    const unsignedUrl = `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/raw/authenticated/${upload.public_id}`;
    const unsignedResponse = await fetch(unsignedUrl);
    expect([401, 403, 404]).toContain(unsignedResponse.status);

    const expiresAt = Math.floor(Date.now() / 1000) + 5 * 60;
    const signedUrl = cloudinary.utils.private_download_url(upload.public_id, "pdf", {
      resource_type: "raw",
      type: "authenticated",
      expires_at: expiresAt,
      attachment: true,
    });
    const signedResponse = await fetch(signedUrl);
    expect(signedResponse.status).toBe(200);
    expect(Buffer.from(await signedResponse.arrayBuffer())).toEqual(pdf);
  }, 30_000);
});
