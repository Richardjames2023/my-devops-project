import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError";

export interface CartCustomizationInput {
  customizationId: string;
  optionId?: string | undefined;
  value?: string | boolean | undefined;
}

export interface ResolvedCartCustomization {
  customizationId: string;
  optionId: string | null;
  inputValue: string | null;
  nameSnapshot: string;
  valueSnapshot: string;
  priceAdjustment: Prisma.Decimal;
}

export async function resolveCartCustomizations(
  tx: Prisma.TransactionClient,
  productId: string,
  submitted: CartCustomizationInput[] = [],
): Promise<{ configurationHash: string; selections: ResolvedCartCustomization[] }> {
  const definitions = await tx.productCustomization.findMany({
    where: { productId, isActive: true },
    include: { options: { orderBy: { sortOrder: "asc" } } },
    orderBy: { sortOrder: "asc" },
  });

  const byId = new Map(definitions.map((item) => [item.id, item]));
  const submittedIds = submitted.map((item) => item.customizationId);
  if (new Set(submittedIds).size !== submittedIds.length) {
    throw new AppError("A customisation can only be selected once", 400);
  }
  if (submitted.some((item) => !byId.has(item.customizationId))) {
    throw new AppError("One or more customisations are invalid or unavailable", 400);
  }

  const selections: ResolvedCartCustomization[] = [];
  for (const definition of definitions) {
    const selection = submitted.find((item) => item.customizationId === definition.id);
    if (!selection) {
      if (definition.isRequired) {
        throw new AppError(`Please complete the "${definition.name}" customisation`, 400);
      }
      continue;
    }

    if (definition.type === "TEXT") {
      if (typeof selection.value !== "string" || selection.optionId) {
        throw new AppError(`Enter a valid value for "${definition.name}"`, 400);
      }
      const value = selection.value.trim();
      if (!value && !definition.isRequired) continue;
      if (!value ||
          (definition.minLength != null && value.length < definition.minLength) ||
          (definition.maxLength != null && value.length > definition.maxLength)) {
        throw new AppError(`The value for "${definition.name}" is outside the allowed length`, 400);
      }
      selections.push({
        customizationId: definition.id,
        optionId: null,
        inputValue: value,
        nameSnapshot: definition.name,
        valueSnapshot: value,
        priceAdjustment: definition.priceAdjustment,
      });
      continue;
    }

    if (definition.type === "BOOLEAN") {
      if (typeof selection.value !== "boolean" || selection.optionId) {
        throw new AppError(`Choose a valid value for "${definition.name}"`, 400);
      }
      selections.push({
        customizationId: definition.id,
        optionId: null,
        inputValue: selection.value ? "true" : "false",
        nameSnapshot: definition.name,
        valueSnapshot: selection.value ? "Yes" : "No",
        priceAdjustment: selection.value ? definition.priceAdjustment : new Prisma.Decimal(0),
      });
      continue;
    }

    if (definition.type === "SELECT") {
      if (!selection.optionId || selection.value !== undefined) {
        throw new AppError(`Choose an option for "${definition.name}"`, 400);
      }
      const option = definition.options.find((item) => item.id === selection.optionId);
      if (!option) {
        throw new AppError(`The selected option for "${definition.name}" is invalid`, 400);
      }
      selections.push({
        customizationId: definition.id,
        optionId: option.id,
        inputValue: null,
        nameSnapshot: definition.name,
        valueSnapshot: option.label,
        priceAdjustment: option.priceAdjustment,
      });
      continue;
    }

    throw new AppError(`Unsupported customisation type for "${definition.name}"`, 409);
  }

  const canonical = selections
    .map((item) => ({
      customizationId: item.customizationId,
      optionId: item.optionId,
      inputValue: item.inputValue,
    }))
    .sort((a, b) => a.customizationId.localeCompare(b.customizationId));

  return {
    configurationHash: canonical.length
      ? createHash("sha256").update(JSON.stringify(canonical)).digest("hex")
      : "default",
    selections,
  };
}

export async function replaceCartItemCustomizations(
  tx: Prisma.TransactionClient,
  cartItemId: string,
  selections: ResolvedCartCustomization[],
): Promise<void> {
  await tx.cartItemCustomization.deleteMany({ where: { cartItemId } });
  if (!selections.length) return;
  await tx.cartItemCustomization.createMany({
    data: selections.map((item) => ({ cartItemId, ...item })),
  });
}
