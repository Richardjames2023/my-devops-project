import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  update: vi.fn(),
  uploadStream: vi.fn(),
  privateDownloadUrl: vi.fn(),
  deleteAsset: vi.fn(),
  enqueueCleanup: vi.fn(),
}));

vi.mock("../src/infrastructure/prisma/client", () => ({
  default: {
    agentVehicle: {
      findFirst: mocks.findFirst,
      update: mocks.update,
    },
  },
}));

vi.mock("../src/config/cloudinary", () => ({
  getCloudinary: () => ({
    uploader: {
      upload_stream: mocks.uploadStream,
    },
    utils: {
      private_download_url: mocks.privateDownloadUrl,
    },
  }),
}));

vi.mock("../src/infrastructure/cloudinary/cloudinary-cleanup", () => ({
  deleteCloudinaryAsset: mocks.deleteAsset,
  enqueueCloudinaryCleanup: mocks.enqueueCleanup,
}));

import {
  getAgentVehicleDocumentUrlForOwner,
  uploadAgentVehicleDocumentForOwner,
} from "../src/modules/delivery/agent-vehicle-document.service";

const vehicle = {
  id: "6c3c3f24-81b6-4bd5-8e0a-44a79224d123",
  registrationDocumentPublicId: null,
  insuranceDocumentPublicId: null,
  roadworthinessDocumentPublicId: null,
};

const pngBuffer = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]);

describe("delivery agent vehicle document storage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue(vehicle);
    mocks.update.mockResolvedValue({});
    mocks.uploadStream.mockImplementation((options, callback) => ({
      end: () => callback(null, { public_id: options.public_id }),
    }));
    mocks.privateDownloadUrl.mockReturnValue("https://cloudinary.example/signed-document");
    mocks.deleteAsset.mockResolvedValue(undefined);
    mocks.enqueueCleanup.mockResolvedValue(undefined);
  });

  it("uploads verified file content to authenticated raw storage and persists only its asset ID", async () => {
    const result = await uploadAgentVehicleDocumentForOwner(
      "agent-staff-id",
      vehicle.id,
      "registration",
      {
        buffer: pngBuffer,
        size: pngBuffer.length,
        mimetype: "image/png",
        originalname: "registration.png",
      } as Express.Multer.File,
    );

    expect(result).toMatchObject({
      vehicleId: vehicle.id,
      documentType: "registration",
      uploaded: true,
    });
    expect(mocks.uploadStream).toHaveBeenCalledWith(
      expect.objectContaining({
        resource_type: "raw",
        type: "authenticated",
        overwrite: false,
      }),
      expect.any(Function),
    );
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: vehicle.id },
      data: { registrationDocumentPublicId: expect.stringMatching(/^delivery-agent-vehicles\//) },
    });
  });

  it("rejects files whose detected content does not match an allowed MIME type", async () => {
    await expect(uploadAgentVehicleDocumentForOwner(
      "agent-staff-id",
      vehicle.id,
      "insurance",
      {
        buffer: Buffer.from("not a document"),
        size: 14,
        mimetype: "application/pdf",
        originalname: "insurance.pdf",
      } as Express.Multer.File,
    )).rejects.toMatchObject({ statusCode: 400 });

    expect(mocks.uploadStream).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("creates a time-limited authenticated download URL only after checking vehicle ownership", async () => {
    mocks.findFirst.mockResolvedValue({
      ...vehicle,
      registrationDocumentPublicId: "delivery-agent-vehicles/vehicle-id/registration.png",
    });
    const result = await getAgentVehicleDocumentUrlForOwner(
      "agent-staff-id",
      vehicle.id,
      "registration",
    );

    expect(result.url).toBe("https://cloudinary.example/signed-document");
    expect(new Date(result.expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(mocks.privateDownloadUrl).toHaveBeenCalledWith(
      expect.any(String),
      "png",
      expect.objectContaining({
        resource_type: "raw",
        type: "authenticated",
        expires_at: expect.any(Number),
        attachment: true,
      }),
    );
  });

  it("does not upload documents for a vehicle that does not belong to the agent", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(uploadAgentVehicleDocumentForOwner(
      "another-agent",
      vehicle.id,
      "registration",
      {
        buffer: pngBuffer,
        size: pngBuffer.length,
        mimetype: "image/png",
        originalname: "registration.png",
      } as Express.Multer.File,
    )).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.uploadStream).not.toHaveBeenCalled();
  });
});
