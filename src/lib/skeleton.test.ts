import { describe, expect, it } from "vitest";
import { visibleSkeleton } from "./skeleton";

describe("visibleSkeleton", () => {
  it("se muestra mientras la página sea aquella de la que se salió", () => {
    expect(visibleSkeleton({ section: "/calendar", from: "/notifications" }, "/notifications")).toBe("/calendar");
  });

  it("no se muestra si la página nueva ya llegó, aunque el pedido sea posterior", () => {
    expect(visibleSkeleton({ section: "/calendar", from: "/notifications" }, "/calendar")).toBeNull();
  });

  it("no se muestra sin pedido", () => {
    expect(visibleSkeleton(null, "/notifications")).toBeNull();
  });
});
