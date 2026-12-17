import { describe, expect, it } from "vitest";
import { replaceProductConfigurationSchema } from "../src/modules/products/product-configuration.validation";

describe("product configuration validation", () => {
  it("accepts variant options and supported customization types", () => {
    const result = replaceProductConfigurationSchema.safeParse({
      options: [{
        name: "Colour",
        isRequired: true,
        values: [{ value: "black", label: "Black" }, { value: "blue", label: "Blue" }],
      }],
      variants: [{
        variantId: "7e6d4a9a-6a6c-4d35-a0c2-0b7a1c0e3a10",
        selections: [{ optionName: "Colour", value: "black" }],
      }],
      customizations: [
        { name: "Engraving", type: "TEXT", minLength: 1, maxLength: 40 },
        {
          name: "Packaging",
          type: "SELECT",
          options: [{ label: "Gift box", value: "gift-box", priceAdjustment: "250" }],
        },
        { name: "Gift wrap", type: "BOOLEAN", priceAdjustment: "100" },
      ],
    });

    expect(result.success).toBe(true);
  });

  it("rejects duplicate option names and duplicate option values case-insensitively", () => {
    const duplicateNames = replaceProductConfigurationSchema.safeParse({
      options: [
        { name: "Colour", values: [{ value: "black", label: "Black" }] },
        { name: "colour", values: [{ value: "blue", label: "Blue" }] },
      ],
    });
    expect(duplicateNames.success).toBe(false);

    const duplicateValues = replaceProductConfigurationSchema.safeParse({
      options: [{
        name: "Colour",
        values: [{ value: "Black", label: "Black" }, { value: "black", label: "Dark" }],
      }],
    });
    expect(duplicateValues.success).toBe(false);
  });

  it("requires SELECT choices and rejects choices on TEXT or BOOLEAN customizations", () => {
    const missingSelectChoices = replaceProductConfigurationSchema.safeParse({
      customizations: [{ name: "Packaging", type: "SELECT" }],
    });
    expect(missingSelectChoices.success).toBe(false);

    const textWithChoices = replaceProductConfigurationSchema.safeParse({
      customizations: [{
        name: "Engraving",
        type: "TEXT",
        options: [{ label: "A", value: "a" }],
      }],
    });
    expect(textWithChoices.success).toBe(false);
  });

  it("rejects invalid text length ranges", () => {
    const result = replaceProductConfigurationSchema.safeParse({
      customizations: [{
        name: "Engraving",
        type: "TEXT",
        minLength: 20,
        maxLength: 5,
      }],
    });
    expect(result.success).toBe(false);
  });
});
