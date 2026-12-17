import { fileTypeFromBuffer } from "file-type";
import type { Express } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { getCloudinary } from "../../config/cloudinary";
import { logger } from "../../config/logger";
import { enqueueCloudinaryCleanup, deleteCloudinaryAsset } from "../../infrastructure/cloudinary/cloudinary-cleanup";
import type { UpdateProductImageInput } from "./product-image.validation";
import { MAX_PRODUCT_IMAGES } from "./product-image.upload";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

type UploadedProductAsset = {
  publicId: string;
  secureUrl: string;
};

function uploadToCloudinary(
  productId: string,
  buffer: Buffer,
): Promise<UploadedProductAsset> {
  const cloudinary = getCloudinary();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `products/${productId}`,
        resource_type: "image",
        type: "upload",
        overwrite: false,
      },
      (error, result) => {
        if (error || !result) {
          logger.error("Cloudinary product image upload failed", undefined, { providerStatusCode: error?.http_code, errorName: error?.name ?? "UnknownError" });
          reject(new AppError("Product image upload failed", 502));
          return;
        }

        resolve({
          publicId: result.public_id,
          secureUrl: result.secure_url,
        });
      },
    );

    stream.end(buffer);
  });
}

async function validateImageFiles(files: Express.Multer.File[]) {
  if (files.length === 0) {
    throw new AppError("Upload at least one product image", 400);
  }

  if (files.length > MAX_PRODUCT_IMAGES) {
    throw new AppError("A product can have a maximum of 10 images", 400);
  }

  const validated: Express.Multer.File[] = [];

  for (const file of files) {
    const detected = await fileTypeFromBuffer(file.buffer);

    if (!detected || !ALLOWED_IMAGE_TYPES.has(detected.mime)) {
      throw new AppError(
        `File "${file.originalname}" is not a supported image`,
        400,
      );
    }

    if (detected.mime !== file.mimetype) {
      throw new AppError(
        `File "${file.originalname}" has a mismatched file type`,
        400,
      );
    }

    validated.push(file);
  }

  return validated;
}

export async function listProductImages(productId: string) {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      images: {
        orderBy: [
          { isPrimary: "desc" },
          { sortOrder: "asc" },
          { createdAt: "asc" },
          { id: "asc" },
        ],
        select: {
          id: true,
          url: true,
          altText: true,
          sortOrder: true,
          isPrimary: true,
          productVariantId: true,
          createdAt: true,
        },
      },
    },
  });

  if (!product) {
    throw new AppError("Product not found", 404);
  }

  return product.images;
}

export async function createProductImages(
  productId: string,
  files: Express.Multer.File[],
  productVariantId: string | null = null,
) {
  const validatedFiles = await validateImageFiles(files);

  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true },
  });

  if (!product) {
    throw new AppError("Product not found", 404);
  }

  if (productVariantId) {
    const variant = await prisma.productVariant.findFirst({
      where: { id: productVariantId, productId },
      select: { id: true },
    });
    if (!variant) throw new AppError("Product variant not found for this product", 404);
  }

  const currentCount = await prisma.productImage.count({
    where: { productId },
  });

  if (currentCount + validatedFiles.length > MAX_PRODUCT_IMAGES) {
    throw new AppError("A product can have a maximum of 10 images", 409);
  }

  const uploadedAssets: UploadedProductAsset[] = [];

  try {
    for (const file of validatedFiles) {
      uploadedAssets.push(
        await uploadToCloudinary(productId, file.buffer),
      );
    }

    return await prisma.$transaction(async (tx) => {
      const lockedProducts = await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`,
      );

      if (lockedProducts.length === 0) {
        throw new AppError("Product not found", 404);
      }

      const existingImages = await tx.productImage.findMany({
        where: { productId },
        orderBy: [{ sortOrder: "desc" }, { createdAt: "asc" }],
        select: { sortOrder: true, isPrimary: true },
      });

      if (existingImages.length + uploadedAssets.length > MAX_PRODUCT_IMAGES) {
        throw new AppError("A product can have a maximum of 10 images", 409);
      }

      let nextSortOrder =
        existingImages.reduce(
          (highest, image) => Math.max(highest, image.sortOrder),
          -1,
        ) + 1;
      let hasPrimary = existingImages.some((image) => image.isPrimary);

      const created = [];

      for (const asset of uploadedAssets) {
        const image = await tx.productImage.create({
          data: {
            productId,
            productVariantId,
            url: asset.secureUrl,
            publicId: asset.publicId,
            sortOrder: nextSortOrder,
            isPrimary: !hasPrimary,
          },
          select: {
            id: true,
            url: true,
            altText: true,
            sortOrder: true,
            isPrimary: true,
            createdAt: true,
          },
        });

        created.push(image);
        nextSortOrder += 1;
        hasPrimary = true;
      }

      return created;
    });
  } catch (error) {
    const cleanupResults = await Promise.allSettled(
      uploadedAssets.map((asset) => deleteCloudinaryAsset(asset.publicId)),
    );

    for (const [index, result] of cleanupResults.entries()) {
      if (result.status === "rejected") {
        const asset = uploadedAssets[index];
        try {
          if (asset) await enqueueCloudinaryCleanup(asset.publicId);
        } catch (queueError) {
          logger.error("Cloudinary cleanup task could not be persisted", undefined, { productId, errorName: queueError instanceof Error ? queueError.name : "UnknownError" });
        }
        logger.error("Cloudinary product image cleanup failed after a database write error", undefined, { productId, errorName: result.reason instanceof Error ? result.reason.name : "UnknownError" });
      }
    }

    throw error;
  }
}

export async function updateProductImage(
  productId: string,
  imageId: string,
  input: UpdateProductImageInput,
) {
  return prisma.$transaction(async (tx) => {
    const lockedProducts = await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`,
    );

    if (lockedProducts.length === 0) {
      throw new AppError("Product not found", 404);
    }

    const currentImage = await tx.productImage.findFirst({
      where: { id: imageId, productId },
    });

    if (!currentImage) {
      throw new AppError("Product image not found", 404);
    }

    if (input.isPrimary === true) {
      await tx.productImage.updateMany({
        where: { productId, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    if (input.isPrimary === false && currentImage.isPrimary) {
      const replacement = await tx.productImage.findFirst({
        where: { productId, id: { not: imageId } },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      });

      if (!replacement) {
        throw new AppError(
          "A product must retain one primary image; upload another image first",
          400,
        );
      }

      await tx.productImage.update({
        where: { id: replacement.id },
        data: { isPrimary: true },
      });
    }

    const data: Prisma.ProductImageUpdateInput = {};

    if (input.altText !== undefined) data.altText = input.altText;
    if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;
    if (input.isPrimary !== undefined) data.isPrimary = input.isPrimary;
    if (input.productVariantId !== undefined) {
      if (input.productVariantId !== null) {
        const variant = await tx.productVariant.findFirst({
          where: { id: input.productVariantId, productId },
          select: { id: true },
        });
        if (!variant) throw new AppError("Product variant not found for this product", 404);
      }
      data.variant = input.productVariantId
        ? { connect: { id: input.productVariantId } }
        : { disconnect: true };
    }

    return tx.productImage.update({
      where: { id: imageId },
      data,
      select: {
        id: true,
        url: true,
        altText: true,
        sortOrder: true,
        isPrimary: true,
        productVariantId: true,
        createdAt: true,
      },
    });
  });
}

export async function deleteProductImage(productId: string, imageId: string) {
  const deletedImage = await prisma.$transaction(async (tx) => {
    const lockedProducts = await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`,
    );

    if (lockedProducts.length === 0) {
      throw new AppError("Product not found", 404);
    }

    const image = await tx.productImage.findFirst({
      where: { id: imageId, productId },
    });

    if (!image) {
      throw new AppError("Product image not found", 404);
    }

    if (image.isPrimary) {
      const replacement = await tx.productImage.findFirst({
        where: { productId, id: { not: imageId } },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      });

      if (replacement) {
        await tx.productImage.update({
          where: { id: replacement.id },
          data: { isPrimary: true },
        });
      }
    }

    if (image.publicId) {
      await enqueueCloudinaryCleanup(image.publicId, tx);
    }
    await tx.productImage.delete({ where: { id: imageId } });
    return image;
  });

  let cloudinaryCleanupPending = false;

  if (deletedImage.publicId) {
    try {
      await deleteCloudinaryAsset(deletedImage.publicId);
      await prisma.cloudinaryCleanupTask.deleteMany({ where: { publicId: deletedImage.publicId, status: "PENDING" } });
    } catch (error) {
      cloudinaryCleanupPending = true;
      logger.error("Product image was removed from the database but Cloudinary cleanup failed", undefined, { productImageId: deletedImage.id, errorName: error instanceof Error ? error.name : "UnknownError" });
    }
  }

  return {
    id: deletedImage.id,
    deleted: true,
    cloudinaryCleanupPending,
  };
}
