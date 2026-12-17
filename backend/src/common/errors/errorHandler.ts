import type { ErrorRequestHandler } from "express";
import { Prisma } from "@prisma/client";
import { AppError } from "./AppError";
import { logger } from "../../config/logger";
import multer from "multer";

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === "LIMIT_FILE_SIZE";
    res.status(tooLarge ? 413 : 400).json({
      message: tooLarge ? "Each attachment must be smaller than 10 MB" : "Invalid attachment upload. You can attach up to 5 files per message.",
    });
    return;
  }

  if (error instanceof AppError) {
    if (!error.isOperational) logger.error("Non-operational application error", error, { statusCode: error.statusCode });
    res.status(error.statusCode).json({
      message: error.message,
      ...(error.code ? { code: error.code } : {}),
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const target = error.meta?.target;
    const fields = Array.isArray(target)
      ? target.map(String)
      : [String(target ?? "")];
    const emailConflict = fields.some((field) => /email/i.test(field));
    const phoneConflict = fields.some((field) => /phone/i.test(field));
    const code = emailConflict
      ? "EMAIL_ALREADY_EXISTS"
      : phoneConflict
        ? "PHONE_ALREADY_EXISTS"
        : undefined;
    const message = emailConflict
      ? "Unable to create account"
      : phoneConflict
        ? "This phone number cannot be used for this registration."
        : "A resource with this value already exists";

    res.status(409).json({
      message,
      ...(code ? { code } : {}),
    });
    return;
  }

  logger.error("Unhandled request error", error);
  res.status(500).json({ message: "Internal server error" });
};
