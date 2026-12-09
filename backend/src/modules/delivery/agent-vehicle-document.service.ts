import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { fileTypeFromBuffer } from "file-type";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { getCloudinary } from "../../config/cloudinary";
import { logger } from "../../config/logger";
import {
  deleteCloudinaryAsset,
  enqueueCloudinaryCleanup,
} from "../../infrastructure/cloudinary/cloudinary-cleanup";

export const AGENT_VEHICLE_DOCUMENT_TYPES = [
  "registration",
  "insurance",
  "roadworthiness",
] as const;
export type AgentVehicleDocumentType = typeof AGENT_VEHICLE_DOCUMENT_TYPES[number];

function getStoredPublicId(vehicle: VehicleDocumentRecord, type: AgentVehicleDocumentType) {
  switch (type) {
    case "registration": return vehicle.registrationDocumentPublicId;
    case "insurance": return vehicle.insuranceDocumentPublicId;
    case "roadworthiness": return vehicle.roadworthinessDocumentPublicId;
  }
}

const allowedMimeTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 5 * 60;

type UploadedAsset = { publicId: string };

function getDocumentField(type: AgentVehicleDocumentType) {
  return documentFields[type];
}

type VehicleDocumentRecord = {
  id: string;
  registrationDocumentPublicId: string | null;
  insuranceDocumentPublicId: string | null;
  roadworthinessDocumentPublicId: string | null;
};

async function getOwnedVehicle(staffAccountId: string, vehicleId: string): Promise<VehicleDocumentRecord> {
  const vehicle = await prisma.agentVehicle.findFirst({
    where: {
      id: vehicleId,
      isActive: true,
      profile: { is: { staffAccountId } },
    },
    select: {
      id: true,
      registrationDocumentPublicId: true,
      insuranceDocumentPublicId: true,
      roadworthinessDocumentPublicId: true,
    },
  });
  if (!vehicle) throw new AppError("Vehicle not found", 404);
  return vehicle;
}

async function getActiveVehicle(vehicleId: string): Promise<VehicleDocumentRecord> {
  const vehicle = await prisma.agentVehicle.findFirst({
    where: { id: vehicleId, isActive: true },
    select: {
      id: true,
      registrationDocumentPublicId: true,
      insuranceDocumentPublicId: true,
      roadworthinessDocumentPublicId: true,
    },
  });
  if (!vehicle) throw new AppError("Active vehicle not found", 404);
  return vehicle;
}

function uploadAuthenticatedDocument(
  vehicleId: string,
  file: Express.Multer.File,
  extension: string,
): Promise<UploadedAsset> {
  const cloudinary = getCloudinary();
  const publicId = `delivery-agent-vehicles/${vehicleId}/${randomUUID()}.${extension}`;
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: "raw",
        type: "authenticated",
        public_id: publicId,
        overwrite: false,
        use_filename: false,
        unique_filename: false,
        context: { vehicleId },
      },
      (error, result) => {
        if (error || !result) {
          logger.error("Cloudinary vehicle document upload failed", undefined, {
            providerStatusCode: error?.http_code,
            errorName: error?.name ?? "UnknownError",
          });
          reject(new AppError("Vehicle document upload failed", 502));
          return;
        }
        resolve({ publicId: result.public_id });
      },
    );
    stream.end(file.buffer);
  });
}

async function cleanupUploadedAsset(publicId: string, vehicleId: string) {
  try {
    await deleteCloudinaryAsset(publicId, "raw", "authenticated");
  } catch (error) {
    try {
      await enqueueCloudinaryCleanup(publicId, prisma, {
        resourceType: "raw",
        deliveryType: "authenticated",
      });
    } catch (queueError) {
      logger.error("Vehicle document cleanup could not be queued", undefined, {
        vehicleId,
        errorName: queueError instanceof Error ? queueError.name : "UnknownError",
      });
    }
    logger.error("Vehicle document cleanup failed", undefined, {
      vehicleId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
  }
}

export async function uploadAgentVehicleDocumentForOwner(
  staffAccountId: string,
  vehicleId: string,
  type: AgentVehicleDocumentType,
  file: Express.Multer.File | undefined,
) {
  if (!file) throw new AppError("Select a document to upload", 400);
  if (file.size > MAX_DOCUMENT_SIZE) throw new AppError("Vehicle documents must be 10 MB or smaller", 413);
  const detected = await fileTypeFromBuffer(file.buffer);
  if (!detected || !allowedMimeTypes.has(detected.mime) || detected.mime !== file.mimetype) {
    throw new AppError("The uploaded file is not a valid PDF, JPEG, or PNG document", 400);
  }

  const current = await getOwnedVehicle(staffAccountId, vehicleId);
  const uploaded = await uploadAuthenticatedDocument(vehicleId, file, detected.ext);
  try {
    await prisma.agentVehicle.update({
      where: { id: vehicleId },
      data: type === "registration"
        ? { registrationDocumentPublicId: uploaded.publicId }
        : type === "insurance"
          ? { insuranceDocumentPublicId: uploaded.publicId }
          : { roadworthinessDocumentPublicId: uploaded.publicId },
    });
  } catch (error) {
    await cleanupUploadedAsset(uploaded.publicId, vehicleId);
    throw error;
  }

  const previousPublicId = getStoredPublicId(current, type);
  if (typeof previousPublicId === "string" && previousPublicId !== uploaded.publicId) {
    await cleanupUploadedAsset(previousPublicId, vehicleId);
  }
  return { vehicleId, documentType: type, uploaded: true };
}

export async function getAgentVehicleDocumentUrlForOwner(
  staffAccountId: string,
  vehicleId: string,
  type: AgentVehicleDocumentType,
) {
  const vehicle = await getOwnedVehicle(staffAccountId, vehicleId);
  return createSignedDocumentUrl(getStoredPublicId(vehicle, type), vehicleId);
}

export async function getAgentVehicleDocumentUrlForReviewer(
  vehicleId: string,
  type: AgentVehicleDocumentType,
) {
  const vehicle = await getActiveVehicle(vehicleId);
  return createSignedDocumentUrl(vehicle[getDocumentField(type) as keyof typeof vehicle], vehicleId);
}

function createSignedDocumentUrl(publicId: unknown, vehicleId: string) {
  if (typeof publicId !== "string" || !publicId) {
    throw new AppError("Vehicle document not found", 404);
  }
  const cloudinary = getCloudinary();
  const expiresAt = Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SECONDS;
  const extension = publicId.split(".").pop();
  const url = cloudinary.utils.private_download_url(publicId, extension ?? "", {
    resource_type: "raw",
    type: "authenticated",
    expires_at: expiresAt,
    attachment: true,
  });
  return {
    url,
    expiresAt: new Date(expiresAt * 1000).toISOString(),
  };
}
