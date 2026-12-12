import multer from "multer";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../../common/errors/AppError";

export const MAX_AGENT_VEHICLE_DOCUMENT_SIZE = 10 * 1024 * 1024;

const ALLOWED_DOCUMENT_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 1,
    fileSize: MAX_AGENT_VEHICLE_DOCUMENT_SIZE,
    fields: 0,
    parts: 1,
  },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_DOCUMENT_TYPES.has(file.mimetype)) {
      callback(new AppError("Only PDF, JPEG, and PNG documents are allowed", 400));
      return;
    }
    callback(null, true);
  },
});

export function uploadAgentVehicleDocument(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  upload.single("document")(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        next(new AppError("Vehicle documents must be 10 MB or smaller", 413));
        return;
      }
      if (error.code === "LIMIT_UNEXPECTED_FILE") {
        next(new AppError('Use the multipart field name "document"', 400));
        return;
      }
      next(new AppError("Invalid vehicle document upload", 400));
      return;
    }
    next(error);
  });
}
