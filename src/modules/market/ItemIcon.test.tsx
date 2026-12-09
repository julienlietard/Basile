import { describe, expect, it } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { ItemIcon } from "./ItemIcon";

describe("ItemIcon", () => {
  it("loads from the local icon scheme, never from the Internet", () => {
    const { container } = render(<ItemIcon itemId="T4_BAG@1" quality={2} size={32} />);
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toMatch(
      /^(http:\/\/bnicon\.localhost|bnicon:\/\/localhost)\//,
    );
    expect(img?.getAttribute("src")).toContain("T4_BAG%401?quality=2");
    expect(img).toHaveAttribute("alt", "");
  });

  it("shows a neutral placeholder when the icon cannot be loaded", () => {
    const { container } = render(<ItemIcon itemId="T4_UNKNOWN" />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("span[aria-hidden]")).not.toBeNull();
  });
});
