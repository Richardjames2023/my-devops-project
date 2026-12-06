import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import type { ReplaceProductConfigurationInput } from "./product-configuration.validation";

export async function getProductConfiguration(productId: string) {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      options: {
        orderBy: { sortOrder: "asc" },
        include: { values: { orderBy: { sortOrder: "asc" } } },
      },
      variants: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          sku: true,
          name: true,
          isDefault: true,
          optionValues: {
            include: {
              option: { select: { id: true, name: true } },
              optionValue: { select: { id: true, value: true, label: true } },
            },
          },
        },
      },
      customizations: {
        orderBy: { sortOrder: "asc" },
        include: { options: { orderBy: { sortOrder: "asc" } } },
      },
    },
  });
  if (!product) throw new AppError("Product not found", 404);
  return product;
}

export async function replaceProductConfiguration(
  productId: string,
  input: ReplaceProductConfigurationInput,
) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`,
    );
    if (locked.length === 0) throw new AppError("Product not found", 404);

    const variants = await tx.productVariant.findMany({
      where: { productId },
      select: { id: true },
    });
    const variantIds = new Set(variants.map((variant) => variant.id));

    if (input.options.length > 0) {
      if (input.variants.length !== variants.length) {
        throw new AppError("Every product variant must have an option selection when product options are configured", 400);
      }
      const submittedVariantIds = input.variants.map((item) => item.variantId);
      if (new Set(submittedVariantIds).size !== submittedVariantIds.length ||
          submittedVariantIds.some((id) => !variantIds.has(id))) {
        throw new AppError("Variant option assignments contain duplicate or unrelated variants", 400);
      }
    } else if (input.variants.length > 0) {
      throw new AppError("Variant option assignments require product options", 400);
    }

    const optionDefinitions = new Map<string, { id: string; values: Map<string, string>; required: boolean }>();
    for (const option of input.options) {
      const created = await tx.productOption.create({
        data: {
          productId,
          name: option.name,
          isRequired: option.isRequired,
          sortOrder: option.sortOrder,
          values: {
            create: option.values.map((value) => ({
              value: value.value,
              label: value.label,
              sortOrder: value.sortOrder,
            })),
          },
        },
        include: { values: true },
      });
      optionDefinitions.set(option.name.toLowerCase(), {
        id: created.id,
        required: option.isRequired,
        values: new Map(created.values.map((value) => [value.value, value.id])),
      });
    }

    for (const assignment of input.variants) {
      const selections = new Map(assignment.selections.map((selection) => [
        selection.optionName.toLowerCase(),
        selection.value,
      ]));
      if (selections.size !== assignment.selections.length) {
        throw new AppError("A variant cannot have more than one value for the same option", 400);
      }
      if (selections.size !== input.options.length) {
        throw new AppError("Each variant must have exactly one value for every configured option", 400);
      }
      for (const [optionName, definition] of optionDefinitions) {
        const value = selections.get(optionName);
        const optionValueId = value ? definition.values.get(value) : undefined;
        if (!optionValueId) {
          throw new AppError(`Variant option selection is invalid for "${optionName}"`, 400);
        }
        await tx.productVariantOptionValue.create({
          data: {
            variantId: assignment.variantId,
            optionId: definition.id,
            optionValueId,
          },
        });
      }
    }

    // Existing cart selections prevent destructive replacement; order records retain snapshots.
    const existingCustomizations = await tx.productCustomization.findMany({
      where: { productId },
      select: { id: true },
    });
    if (existingCustomizations.length) {
      const activeSelections = await tx.cartItemCustomization.count({
        where: { customizationId: { in: existingCustomizations.map((item) => item.id) } },
      });
      if (activeSelections) {
        throw new AppError("This product has customisations selected in active carts. Clear those cart selections before replacing its configuration.", 409);
      }
    }

    await tx.productOption.deleteMany({ where: { productId } });
    await tx.productCustomization.deleteMany({ where: { productId } });

    // Options were created above; re-create them after removing the previous configuration.
    // The deletion is intentionally performed before insertion to keep replacement atomic.
    for (const option of input.options) {
      const created = await tx.productOption.create({
        data: {
          productId,
          name: option.name,
          isRequired: option.isRequired,
          sortOrder: option.sortOrder,
          values: { create: option.values.map((value) => ({
            value: value.value, label: value.label, sortOrder: value.sortOrder,
          })) },
        },
        include: { values: true },
      });
      const byName = new Map(input.variants.map((assignment) => [
        assignment.variantId,
        new Map(assignment.selections.map((selection) => [selection.optionName.toLowerCase(), selection.value])),
      ]));
      for (const assignment of input.variants) {
        const selectedValue = byName.get(assignment.variantId)?.get(option.name.toLowerCase());
        const selected = created.values.find((value) => value.value === selectedValue);
        if (!selected) throw new AppError(`Invalid value for option "${option.name}"`, 400);
        await tx.productVariantOptionValue.create({
          data: { variantId: assignment.variantId, optionId: created.id, optionValueId: selected.id },
        });
      }
    }

    for (const item of input.customizations) {
      await tx.productCustomization.create({
        data: {
          productId,
          name: item.name,
          type: item.type,
          isRequired: item.isRequired,
          priceAdjustment: item.priceAdjustment,
          minLength: item.minLength ?? null,
          maxLength: item.maxLength ?? null,
          sortOrder: item.sortOrder,
          isActive: item.isActive,
          options: { create: item.options.map((option) => ({
            label: option.label,
            value: option.value,
            priceAdjustment: option.priceAdjustment,
            sortOrder: option.sortOrder,
          })) },
        },
      });
    }

    return tx.product.findUniqueOrThrow({
      where: { id: productId },
      select: {
        id: true,
        options: { orderBy: { sortOrder: "asc" }, include: { values: { orderBy: { sortOrder: "asc" } } } },
        variants: { orderBy: { createdAt: "asc" }, select: { id: true, sku: true, name: true, optionValues: { include: { option: true, optionValue: true } } } },
        customizations: { orderBy: { sortOrder: "asc" }, include: { options: { orderBy: { sortOrder: "asc" } } } },
      },
    });
  });
}
