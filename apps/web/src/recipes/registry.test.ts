import { describe, it, expect } from "vitest";
import { RECIPES, recipeHasPreviewStep } from "./registry";
import { getTool } from "@/tools/registry";

describe("RECIPES", () => {
  it("covers every category with several recipes", () => {
    for (const c of ["forms", "scan", "office", "privacy"]) {
      expect(RECIPES.filter((r) => r.category === c).length, c).toBeGreaterThanOrEqual(3);
    }
  });

  it("marks a recipe as preview when one of its steps is", () => {
    const recipe = RECIPES.find((r) => r.slug === "merge-compress")!;
    expect(recipeHasPreviewStep(recipe)).toBe(false);
    const compress = getTool("compress")!;
    const status = compress.status;
    try {
      compress.status = "preview";
      expect(recipeHasPreviewStep(recipe)).toBe(true);
      expect(recipeHasPreviewStep(RECIPES.find((r) => r.slug === "merge-number-pages")!)).toBe(false);
    } finally {
      compress.status = status;
    }
  });
});
