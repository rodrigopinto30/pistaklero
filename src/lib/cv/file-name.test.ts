import { describe, expect, it } from "vitest";
import { cvFileName } from "./file-name";

describe("cvFileName", () => {
  it("deja el nombre legible y siempre termina en .pdf", () => {
    expect(cvFileName("CV Juan Pérez 2026.PDF")).toBe("CV Juan Pérez 2026.pdf");
    expect(cvFileName("C:\\Users\\ana\\cv.pdf")).toBe("cv.pdf");
    expect(cvFileName('../../"malo"\n<script>.pdf')).toBe("malo script.pdf");
    expect(cvFileName("")).toBe("cv.pdf");
    expect(cvFileName("x".repeat(300) + ".pdf")).toHaveLength(104);
  });
});
