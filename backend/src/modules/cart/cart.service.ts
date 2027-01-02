import prisma from "../../infrastructure/prisma/client";
import type { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError";
import type { AddCartItemInput, UpdateCartItemInput } from "./cart.validation";
import { resolveCartCustomizations, replaceCartItemCustomizations } from "./cart-customization.service";

const MAX_CART_ITEM_QUANTITY = 100;

function assertVariantCartQuantity(
  availableStock: number,
  requestedTotal: number,
): void {
  if (requestedTotal > MAX_CART_ITEM_QUANTITY) {
    throw new AppError(
      `A maximum of ${MAX_CART_ITEM_QUANTITY} units is allowed per variant`,
      400,
    );
  }
  if (requestedTotal > availableStock) {
    throw new AppError("Requested quantity exceeds available stock", 409);
  }
}

async function getOrCreateUserCart(userId: string) {
  const existingCart = await prisma.cart.findUnique({
    where: { userId },
  });

  if (existingCart) {
    return existingCart;
  }

  try {
    return await prisma.cart.create({
      data: { userId },
    });
  } catch (error) {
    // Another request may have created the cart concurrently.
    const cart = await prisma.cart.findUnique({
      where: { userId },
    });

    if (cart) {
      return cart;
    }

    throw error;
  }
}

async function getCartWithItems(userId: string) {
  const cart = await getOrCreateUserCart(userId);

  const items = await prisma.cartItem.findMany({
    where: { cartId: cart.id },
    include: {
      customizations: true,
      productVariant: {
        include: {
          product: {
            include: {
              images: {
                orderBy: { sortOrder: "asc" },
              },
            },
          },
          inventory: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const quantitiesByVariant = new Map<string, number>();
  for (const item of items) {
    quantitiesByVariant.set(
      item.productVariantId,
      (quantitiesByVariant.get(item.productVariantId) ?? 0) + item.quantity,
    );
  }

  const formattedItems = items.map((item) => {
    const variant = item.productVariant;
    const inventory = variant.inventory;

    const availableStock = inventory
      ? Math.max(
          0,
          inventory.quantity -
            inventory.reservedQuantity -
            inventory.quarantineQuantity,
        )
      : 0;

    // Convert to integer kobo before calculating monetary totals.
    const customizationKobo = item.customizations.reduce(
      (sum, selection) => sum + Math.round(Number(selection.priceAdjustment) * 100),
      0,
    );
    const unitPriceKobo = Math.round(Number(variant.price) * 100) + customizationKobo;
    const lineTotalKobo = unitPriceKobo * item.quantity;

    return {
      id: item.id,
      productVariantId: variant.id,
      productId: variant.product.id,
      productSlug: variant.product.slug,
      productName: variant.product.name,
      variantName: variant.name,
      sku: variant.sku,
      image: variant.product.images.find((image) => !image.productVariantId || image.productVariantId === variant.id)?.url ?? null,
      unitPrice: unitPriceKobo / 100,
      customizations: item.customizations.map((selection) => ({
        customizationId: selection.customizationId,
        name: selection.nameSnapshot,
        value: selection.valueSnapshot,
        priceAdjustment: Number(selection.priceAdjustment),
      })),
      quantity: item.quantity,
      lineTotal: lineTotalKobo / 100,
      availableStock,
      isAvailable:
        variant.isActive &&
        variant.product.isActive &&
        availableStock >= (quantitiesByVariant.get(variant.id) ?? item.quantity),
    };
  });

  const subtotalKobo = formattedItems.reduce(
    (total, item) => total + Math.round(item.lineTotal * 100),
    0,
  );

  return {
    id: cart.id,
    items: formattedItems,
    itemCount: formattedItems.reduce((total, item) => total + item.quantity, 0),
    subtotal: subtotalKobo / 100,
    currency: "NGN",
    updatedAt: cart.updatedAt,
  };
}

async function getOrCreateGuestCart(guestSessionId: string) {
  const existingCart = await prisma.cart.findUnique({
    where: { sessionId: guestSessionId },
  });

  if (existingCart) {
    return existingCart;
  }

  try {
    return await prisma.cart.create({
      data: { sessionId: guestSessionId },
    });
  } catch (error) {
    // Another request may have created the cart concurrently.
    const cart = await prisma.cart.findUnique({
      where: { sessionId: guestSessionId },
    });

    if (cart) {
      return cart;
    }

    throw error;
  }
}

async function getGuestCartWithItems(guestSessionId: string) {
  const cart = await getOrCreateGuestCart(guestSessionId);

  const items = await prisma.cartItem.findMany({
    where: { cartId: cart.id },
    include: {
      customizations: true,
      productVariant: {
        include: {
          product: {
            include: {
              images: {
                orderBy: { sortOrder: "asc" },
              },
            },
          },
          inventory: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const quantitiesByVariant = new Map<string, number>();
  for (const item of items) {
    quantitiesByVariant.set(
      item.productVariantId,
      (quantitiesByVariant.get(item.productVariantId) ?? 0) + item.quantity,
    );
  }

  const formattedItems = items.map((item) => {
    const variant = item.productVariant;
    const inventory = variant.inventory;

    const availableStock = inventory
      ? Math.max(
          0,
          inventory.quantity -
            inventory.reservedQuantity -
            inventory.quarantineQuantity,
        )
      : 0;

    const customizationKobo = item.customizations.reduce(
      (sum, selection) => sum + Math.round(Number(selection.priceAdjustment) * 100),
      0,
    );
    const unitPriceKobo = Math.round(Number(variant.price) * 100) + customizationKobo;
    const lineTotalKobo = unitPriceKobo * item.quantity;

    return {
      id: item.id,
      productVariantId: variant.id,
      productId: variant.product.id,
      productSlug: variant.product.slug,
      productName: variant.product.name,
      variantName: variant.name,
      sku: variant.sku,
      image: variant.product.images.find((image) => !image.productVariantId || image.productVariantId === variant.id)?.url ?? null,
      unitPrice: unitPriceKobo / 100,
      customizations: item.customizations.map((selection) => ({
        customizationId: selection.customizationId,
        name: selection.nameSnapshot,
        value: selection.valueSnapshot,
        priceAdjustment: Number(selection.priceAdjustment),
      })),
      quantity: item.quantity,
      lineTotal: lineTotalKobo / 100,
      availableStock,
      isAvailable:
        variant.isActive &&
        variant.product.isActive &&
        availableStock >= (quantitiesByVariant.get(variant.id) ?? item.quantity),
    };
  });

  const subtotalKobo = formattedItems.reduce(
    (total, item) => total + Math.round(item.lineTotal * 100),
    0,
  );

  return {
    id: cart.id,
    items: formattedItems,
    itemCount: formattedItems.reduce((total, item) => total + item.quantity, 0),
    subtotal: subtotalKobo / 100,
    currency: "NGN",
    updatedAt: cart.updatedAt,
  };
}

export async function getCart(userId: string) {
  return getCartWithItems(userId);
}

export async function getGuestCart(guestSessionId: string) {
  return getGuestCartWithItems(guestSessionId);
}

export async function addCartItemInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  input: AddCartItemInput,
): Promise<void> {
  const variant = await tx.productVariant.findUnique({
    where: { id: input.productVariantId },
    include: {
      product: true,
      inventory: true,
    },
  });

  const activeVariantRows = variant
    ? await tx.$queryRaw<Array<{ id: string }>>`
        SELECT pv.id
        FROM product_variants pv
        INNER JOIN products p ON p.id = pv."productId"
        WHERE pv.id = ${input.productVariantId}::uuid
          AND pv."isActive" = true
          AND p."isActive" = true
        FOR SHARE OF pv, p
      `
    : [];

  if (
    !variant ||
    !variant.isActive ||
    !variant.product.isActive ||
    activeVariantRows.length === 0
  ) {
    throw new AppError("Product variant not found or inactive", 404);
  }

  if (!variant.inventory) {
    throw new AppError("Inventory not found for this product", 409);
  }

  const availableStock =
    variant.inventory.quantity -
    variant.inventory.reservedQuantity -
    variant.inventory.quarantineQuantity;

  const resolved = await resolveCartCustomizations(tx, variant.product.id, input.customizations ?? []);
  const configurationHash = resolved.configurationHash;

  const cart =
    (await tx.cart.findUnique({ where: { userId } })) ??
    (await tx.cart.create({ data: { userId } }));

  await tx.$queryRaw`SELECT id FROM carts WHERE id = ${cart.id}::uuid FOR UPDATE`;

  const existingItem = await tx.cartItem.findUnique({
    where: {
      cartId_productVariantId_configurationHash: {
        cartId: cart.id,
        productVariantId: variant.id,
        configurationHash,
      },
    },
  });

  const newQuantity = (existingItem?.quantity ?? 0) + input.quantity;
  const currentVariantQuantity = await tx.cartItem.aggregate({
    where: { cartId: cart.id, productVariantId: variant.id },
    _sum: { quantity: true },
  });
  await assertVariantCartQuantity(
    availableStock,
    (currentVariantQuantity._sum.quantity ?? 0) + input.quantity,
  );

  await tx.cartItem.upsert({
    where: {
      cartId_productVariantId_configurationHash: {
        cartId: cart.id,
        productVariantId: variant.id,
        configurationHash,
      },
    },
    create: {
      cartId: cart.id,
      productVariantId: variant.id,
      configurationHash,
      quantity: input.quantity,
    },
    update: { quantity: newQuantity },
  });

  const savedItem = await tx.cartItem.findUniqueOrThrow({
    where: { cartId_productVariantId_configurationHash: { cartId: cart.id, productVariantId: variant.id, configurationHash } },
    select: { id: true },
  });
  await replaceCartItemCustomizations(tx, savedItem.id, resolved.selections);

  await tx.cart.update({
    where: { id: cart.id },
    data: { updatedAt: new Date() },
  });
}

export async function addCartItem(userId: string, input: AddCartItemInput) {
  await prisma.$transaction((tx) => addCartItemInTransaction(tx, userId, input));
  return getCartWithItems(userId);
}

export async function updateCartItem(
  userId: string,
  itemId: string,
  input: UpdateCartItemInput,
) {
  await prisma.$transaction(async (tx) => {
    const item = await tx.cartItem.findFirst({
      where: {
        id: itemId,
        cart: { userId },
      },
      include: {
        productVariant: {
          include: {
            product: true,
            inventory: true,
          },
        },
      },
    });

    if (!item) {
      throw new AppError("Cart item not found", 404);
    }

    if (
      !item.productVariant.isActive ||
      !item.productVariant.product.isActive
    ) {
      throw new AppError("Product variant is inactive", 409);
    }

    const inventory = item.productVariant.inventory;

    if (!inventory) {
      throw new AppError("Inventory not found for this product", 409);
    }

    const availableStock =
      inventory.quantity -
      inventory.reservedQuantity -
      inventory.quarantineQuantity;

    await tx.$queryRaw`SELECT id FROM carts WHERE id = ${item.cartId}::uuid FOR UPDATE`;

    const currentVariantQuantity = await tx.cartItem.aggregate({
      where: { cartId: item.cartId, productVariantId: item.productVariantId },
      _sum: { quantity: true },
    });
    await assertVariantCartQuantity(
      availableStock,
      (currentVariantQuantity._sum.quantity ?? 0) - item.quantity + input.quantity,
    );

    await tx.cartItem.update({
      where: { id: item.id },
      data: { quantity: input.quantity },
    });

    await tx.cart.update({
      where: { id: item.cartId },
      data: { updatedAt: new Date() },
    });
  });

  return getCartWithItems(userId);
}

export async function removeCartItem(userId: string, itemId: string) {
  await prisma.$transaction(async (tx) => {
    const item = await tx.cartItem.findFirst({
      where: {
        id: itemId,
        cart: { userId },
      },
      select: {
        id: true,
        cartId: true,
      },
    });

    if (!item) {
      throw new AppError("Cart item not found", 404);
    }

    await tx.cartItem.delete({
      where: { id: item.id },
    });

    await tx.cart.update({
      where: { id: item.cartId },
      data: { updatedAt: new Date() },
    });
  });

  return getCartWithItems(userId);
}

export async function clearCart(userId: string) {
  const cart = await prisma.cart.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (cart) {
    await prisma.$transaction(async (tx) => {
      await tx.cartItem.deleteMany({
        where: { cartId: cart.id },
      });

      await tx.cart.update({
        where: { id: cart.id },
        data: { updatedAt: new Date() },
      });
    });
  }

  return getCartWithItems(userId);
}

async function requireGuestCart(guestSessionId: string) {
  const session = await prisma.guestSession.findFirst({
    where: {
      id: guestSessionId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });

  if (!session) {
    throw new AppError("Guest session is invalid or expired", 401);
  }

  return getOrCreateGuestCart(guestSessionId);
}

export async function addGuestCartItem(
  guestSessionId: string,
  input: AddCartItemInput,
) {
  await prisma.$transaction(async (tx) => {
    const session = await tx.guestSession.findFirst({
      where: {
        id: guestSessionId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });

    if (!session) {
      throw new AppError("Guest session is invalid or expired", 401);
    }

    const variant = await tx.productVariant.findUnique({
      where: { id: input.productVariantId },
      include: { product: true, inventory: true },
    });

    if (!variant || !variant.isActive || !variant.product.isActive) {
      throw new AppError("Product variant not found or inactive", 404);
    }

    if (!variant.inventory) {
      throw new AppError("Inventory not found for this product", 409);
    }

    const availableStock =
      variant.inventory.quantity -
      variant.inventory.reservedQuantity -
      variant.inventory.quarantineQuantity;

    const resolved = await resolveCartCustomizations(tx, variant.product.id, input.customizations ?? []);
    const configurationHash = resolved.configurationHash;

    const cart =
      (await tx.cart.findUnique({
        where: { sessionId: guestSessionId },
      })) ??
      (await tx.cart.create({
        data: { sessionId: guestSessionId },
      }));

    await tx.$queryRaw`SELECT id FROM carts WHERE id = ${cart.id}::uuid FOR UPDATE`;

    const existingItem = await tx.cartItem.findUnique({
      where: {
        cartId_productVariantId_configurationHash: {
          cartId: cart.id,
          productVariantId: variant.id,
          configurationHash,
        },
      },
    });

    const newQuantity = (existingItem?.quantity ?? 0) + input.quantity;
    const currentVariantQuantity = await tx.cartItem.aggregate({
      where: { cartId: cart.id, productVariantId: variant.id },
      _sum: { quantity: true },
    });
    await assertVariantCartQuantity(
      availableStock,
      (currentVariantQuantity._sum.quantity ?? 0) + input.quantity,
    );

    await tx.cartItem.upsert({
      where: {
        cartId_productVariantId_configurationHash: {
          cartId: cart.id,
          productVariantId: variant.id,
          configurationHash,
        },
      },
      create: {
        cartId: cart.id,
        productVariantId: variant.id,
        configurationHash,
        quantity: input.quantity,
      },
      update: { quantity: newQuantity },
    });

    const savedItem = await tx.cartItem.findUniqueOrThrow({
      where: { cartId_productVariantId_configurationHash: { cartId: cart.id, productVariantId: variant.id, configurationHash } },
      select: { id: true },
    });
    await replaceCartItemCustomizations(tx, savedItem.id, resolved.selections);

    await tx.cart.update({
      where: { id: cart.id },
      data: { updatedAt: new Date() },
    });
  });

  return getGuestCartWithItems(guestSessionId);
}

export async function updateGuestCartItem(
  guestSessionId: string,
  itemId: string,
  input: UpdateCartItemInput,
) {
  await prisma.$transaction(async (tx) => {
    const session = await tx.guestSession.findFirst({
      where: {
        id: guestSessionId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });

    if (!session) {
      throw new AppError("Guest session is invalid or expired", 401);
    }

    const item = await tx.cartItem.findFirst({
      where: {
        id: itemId,
        cart: { sessionId: guestSessionId },
      },
      include: {
        productVariant: {
          include: { product: true, inventory: true },
        },
      },
    });

    if (!item) {
      throw new AppError("Cart item not found", 404);
    }

    if (
      !item.productVariant.isActive ||
      !item.productVariant.product.isActive
    ) {
      throw new AppError("Product variant is inactive", 409);
    }

    const inventory = item.productVariant.inventory;

    if (!inventory) {
      throw new AppError("Inventory not found for this product", 409);
    }

    const availableStock =
      inventory.quantity -
      inventory.reservedQuantity -
      inventory.quarantineQuantity;

    await tx.$queryRaw`SELECT id FROM carts WHERE id = ${item.cartId}::uuid FOR UPDATE`;
    const currentVariantQuantity = await tx.cartItem.aggregate({
      where: { cartId: item.cartId, productVariantId: item.productVariantId },
      _sum: { quantity: true },
    });
    await assertVariantCartQuantity(
      availableStock,
      (currentVariantQuantity._sum.quantity ?? 0) - item.quantity + input.quantity,
    );

    await tx.cartItem.update({
      where: { id: item.id },
      data: { quantity: input.quantity },
    });

    await tx.cart.update({
      where: { id: item.cartId },
      data: { updatedAt: new Date() },
    });
  });

  return getGuestCartWithItems(guestSessionId);
}

export async function removeGuestCartItem(
  guestSessionId: string,
  itemId: string,
) {
  await prisma.$transaction(async (tx) => {
    const session = await tx.guestSession.findFirst({
      where: {
        id: guestSessionId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });

    if (!session) {
      throw new AppError("Guest session is invalid or expired", 401);
    }

    const item = await tx.cartItem.findFirst({
      where: {
        id: itemId,
        cart: { sessionId: guestSessionId },
      },
      select: { id: true, cartId: true },
    });

    if (!item) {
      throw new AppError("Cart item not found", 404);
    }

    await tx.cartItem.delete({ where: { id: item.id } });

    await tx.cart.update({
      where: { id: item.cartId },
      data: { updatedAt: new Date() },
    });
  });

  return getGuestCartWithItems(guestSessionId);
}

export async function clearGuestCart(guestSessionId: string) {
  const cart = await requireGuestCart(guestSessionId);

  await prisma.$transaction(async (tx) => {
    await tx.cartItem.deleteMany({
      where: { cartId: cart.id },
    });

    await tx.cart.update({
      where: { id: cart.id },
      data: { updatedAt: new Date() },
    });
  });

  return getGuestCartWithItems(guestSessionId);
}


export async function mergeGuestCartIntoUserCart(
  userId: string,
  guestSessionId: string,
) {
  return prisma.$transaction(async (tx) => {
    const session = await tx.guestSession.findFirst({
      where: {
        id: guestSessionId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });

    if (!session) {
      throw new AppError("Guest session is invalid or expired", 401);
    }

    const guestCart = await tx.cart.findUnique({
      where: { sessionId: guestSessionId },
      include: { items: { include: { customizations: true } } },
    });

    if (!guestCart || guestCart.items.length === 0) {
      return {
        merged: false,
        message: "No guest cart items to merge",
        adjustedItems: [],
      };
    }

    const userCart = await tx.cart.findUnique({
      where: { userId },
    });

    const adjustedItems: Array<{
      productVariantId: string;
      reason: string;
      requestedQuantity: number;
      mergedQuantity: number;
    }> = [];

    // If the user has no cart, transfer ownership while preserving items.
    if (!userCart) {
      const remainingStockByVariant = new Map<string, number>();
      for (const guestItem of guestCart.items) {
        const variant = await tx.productVariant.findUnique({
          where: { id: guestItem.productVariantId },
          include: {
            product: true,
            inventory: true,
          },
        });

        const requestedQuantity = guestItem.quantity;

        // Keep inactive or otherwise unavailable products for user review.
        if (
          !variant ||
          !variant.isActive ||
          !variant.product.isActive ||
          !variant.inventory
        ) {
          const retainedQuantity = Math.min(
            MAX_CART_ITEM_QUANTITY,
            requestedQuantity,
          );

          if (retainedQuantity !== requestedQuantity) {
            adjustedItems.push({
              productVariantId: guestItem.productVariantId,
              reason: "Quantity limited by the maximum allowed quantity",
              requestedQuantity,
              mergedQuantity: retainedQuantity,
            });
          }

          if (retainedQuantity !== guestItem.quantity) {
            await tx.cartItem.update({
              where: { id: guestItem.id },
              data: { quantity: retainedQuantity },
            });
          }

          continue;
        }

        const availableStock = Math.max(
          0,
          variant.inventory.quantity -
            variant.inventory.reservedQuantity -
            variant.inventory.quarantineQuantity,
        );

        // Keep zero-stock items for review instead of removing them.
        const remainingStock = remainingStockByVariant.get(variant.id) ?? availableStock;
        // Preserve each configuration's requested quantity rather than silently
        // trimming a line when only partial stock remains. The cart formatter
        // marks every line for this variant unavailable when their total exceeds stock.
        const retainedQuantity = Math.min(
          MAX_CART_ITEM_QUANTITY,
          requestedQuantity,
        );
        if (availableStock > 0) {
          remainingStockByVariant.set(
            variant.id,
            Math.max(0, remainingStock - retainedQuantity),
          );
        }

        if (
          retainedQuantity !== requestedQuantity ||
          (availableStock > 0 && requestedQuantity > remainingStock)
        ) {
          adjustedItems.push({
            productVariantId: guestItem.productVariantId,
            reason:
              availableStock === 0 || requestedQuantity > remainingStock
                ? "Insufficient remaining stock for this configuration; retained for review"
                : "Quantity limited by the maximum allowed quantity",
            requestedQuantity,
            mergedQuantity: retainedQuantity,
          });
        }

        if (retainedQuantity !== guestItem.quantity) {
          await tx.cartItem.update({
            where: { id: guestItem.id },
            data: { quantity: retainedQuantity },
          });
        }
      }

      await tx.cart.update({
        where: { id: guestCart.id },
        data: {
          userId,
          sessionId: null,
          updatedAt: new Date(),
        },
      });

      return {
        merged: true,
        message: "Guest cart transferred to user",
        adjustedItems,
      };
    }

    // Both guest and user carts exist. Merge their items by variant.
    for (const guestItem of guestCart.items) {
      const variant = await tx.productVariant.findUnique({
        where: { id: guestItem.productVariantId },
        include: {
          product: true,
          inventory: true,
        },
      });

      const existingItem = await tx.cartItem.findUnique({
        where: {
          cartId_productVariantId_configurationHash: {
            cartId: userCart.id,
            productVariantId: guestItem.productVariantId,
            configurationHash: guestItem.configurationHash,
          },
        },
      });

      const existingQuantity = existingItem?.quantity ?? 0;
      const requestedQuantity = existingQuantity + guestItem.quantity;

      // Preserve unavailable products in the user's cart for review.
      if (
        !variant ||
        !variant.isActive ||
        !variant.product.isActive ||
        !variant.inventory
      ) {
        const retainedQuantity = Math.min(
          MAX_CART_ITEM_QUANTITY,
          requestedQuantity,
        );

        await tx.cartItem.upsert({
          where: {
            cartId_productVariantId_configurationHash: {
              cartId: userCart.id,
              productVariantId: guestItem.productVariantId,
              configurationHash: guestItem.configurationHash,
            },
          },
          create: {
            cartId: userCart.id,
            productVariantId: guestItem.productVariantId,
            configurationHash: guestItem.configurationHash,
            quantity: retainedQuantity,
          },
          update: {
            quantity: retainedQuantity,
          },
        });

        adjustedItems.push({
          productVariantId: guestItem.productVariantId,
          reason: "Product unavailable; retained for review",
          requestedQuantity,
          mergedQuantity: retainedQuantity,
        });

        if (!existingItem && guestItem.customizations.length) {
          const target = await tx.cartItem.findUniqueOrThrow({
            where: { cartId_productVariantId_configurationHash: {
              cartId: userCart.id,
              productVariantId: guestItem.productVariantId,
              configurationHash: guestItem.configurationHash,
            } },
            select: { id: true },
          });
          await tx.cartItemCustomization.createMany({
            data: guestItem.customizations.map((selection) => ({
              cartItemId: target.id,
              customizationId: selection.customizationId,
              optionId: selection.optionId,
              inputValue: selection.inputValue,
              nameSnapshot: selection.nameSnapshot,
              valueSnapshot: selection.valueSnapshot,
              priceAdjustment: selection.priceAdjustment,
            })),
          });
        }

        await tx.cartItem.delete({
          where: { id: guestItem.id },
        });

        continue;
      }

      const availableStock = Math.max(
        0,
        variant.inventory.quantity -
          variant.inventory.reservedQuantity -
          variant.inventory.quarantineQuantity,
      );

      // If stock is zero, preserve the requested quantity for review.
      // The cart formatter will mark the item as unavailable.
      const targetVariantQuantity = await tx.cartItem.aggregate({
        where: { cartId: userCart.id, productVariantId: guestItem.productVariantId },
        _sum: { quantity: true },
      });
      const alreadyInUserCart = targetVariantQuantity._sum.quantity ?? 0;
      const remainingStock = Math.max(0, availableStock - alreadyInUserCart);
      const retainedQuantity =
        availableStock === 0 || remainingStock === 0
          ? Math.min(MAX_CART_ITEM_QUANTITY, requestedQuantity)
          : Math.min(
              requestedQuantity,
              MAX_CART_ITEM_QUANTITY,
              existingQuantity + remainingStock,
            );

      await tx.cartItem.upsert({
        where: {
          cartId_productVariantId_configurationHash: {
            cartId: userCart.id,
            productVariantId: guestItem.productVariantId,
            configurationHash: guestItem.configurationHash,
          },
        },
        create: {
          cartId: userCart.id,
          productVariantId: guestItem.productVariantId,
          configurationHash: guestItem.configurationHash,
          quantity: retainedQuantity,
        },
        update: {
          quantity: retainedQuantity,
        },
      });

      if (retainedQuantity !== requestedQuantity || (availableStock > 0 && remainingStock === 0)) {
        adjustedItems.push({
          productVariantId: guestItem.productVariantId,
          reason:
            availableStock === 0 || remainingStock === 0
              ? "No remaining stock for this configuration; retained for review"
              : "Quantity limited by available stock or maximum allowed quantity",
          requestedQuantity,
          mergedQuantity: retainedQuantity,
        });
      }

      if (!existingItem && guestItem.customizations.length) {
        const target = await tx.cartItem.findUniqueOrThrow({
          where: { cartId_productVariantId_configurationHash: {
            cartId: userCart.id,
            productVariantId: guestItem.productVariantId,
            configurationHash: guestItem.configurationHash,
          } },
          select: { id: true },
        });
        await tx.cartItemCustomization.createMany({
          data: guestItem.customizations.map((selection) => ({
            cartItemId: target.id,
            customizationId: selection.customizationId,
            optionId: selection.optionId,
            inputValue: selection.inputValue,
            nameSnapshot: selection.nameSnapshot,
            valueSnapshot: selection.valueSnapshot,
            priceAdjustment: selection.priceAdjustment,
          })),
        });
      }

      // Remove the guest copy only after its quantity is handled.
      await tx.cartItem.delete({
        where: { id: guestItem.id },
      });
    }

    await tx.cart.update({
      where: { id: userCart.id },
      data: { updatedAt: new Date() },
    });

    // Remove the guest cart once all its items have been processed.
    const remainingItems = await tx.cartItem.count({
      where: { cartId: guestCart.id },
    });

    if (remainingItems === 0) {
      await tx.cart.delete({
        where: { id: guestCart.id },
      });
    }

    return {
      merged: true,
      message: "Guest cart merged into user cart",
      adjustedItems,
    };
  });
}

