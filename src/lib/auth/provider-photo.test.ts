import { describe, expect, it } from "vitest";
import { providerPhotoFrom } from "./provider-photo";

describe("providerPhotoFrom", () => {
  it("reconoce las fotos de Google y GitHub", () => {
    expect(providerPhotoFrom("https://lh3.googleusercontent.com/a/abc=s96-c")).toEqual({
      url: "https://lh3.googleusercontent.com/a/abc=s96-c",
      provider: "Google",
    });
    expect(providerPhotoFrom("https://avatars.githubusercontent.com/u/1?v=4")?.provider).toBe("GitHub");
  });

  it("ignora lo que no viene de esos orígenes (la CSP no lo dejaría ver)", () => {
    expect(providerPhotoFrom(null)).toBeNull();
    expect(providerPhotoFrom("")).toBeNull();
    expect(providerPhotoFrom("no es una url")).toBeNull();
    expect(providerPhotoFrom("http://lh3.googleusercontent.com/a/abc")).toBeNull();
    expect(providerPhotoFrom("https://lh3.googleusercontent.com.evil.com/a")).toBeNull();
    expect(providerPhotoFrom("https://example.com/foto.png")).toBeNull();
  });
});
