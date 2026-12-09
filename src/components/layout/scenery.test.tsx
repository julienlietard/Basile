import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { biomeFor } from "./biomes";
import { Scenery } from "./Scenery";

describe("page scenery", () => {
  it("gives each screen its landscape, sub-pages included", () => {
    expect(biomeFor("/")).toBe("highlands");
    expect(biomeFor("/market")).toBe("steppe");
    expect(biomeFor("/market/T4_BAG")).toBe("steppe");
    expect(biomeFor("/builds/abc/edit")).toBe("mountains");
    expect(biomeFor("/unknown")).toBe("highlands");
  });

  it("is decorative and draws day and night skies for the theme to pick", () => {
    const { container } = render(<Scenery biome="swamp" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("data-biome", "swamp");
    expect(svg.querySelector('[class~="light:inline"]')).not.toBeNull();
    expect(svg.querySelector('[class~="light:hidden"]')).not.toBeNull();
  });
});
