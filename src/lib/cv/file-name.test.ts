import { describe, expect, it } from "vitest";
import { contentDisposition, cvFileName } from "./file-name";

describe("cvFileName", () => {
  it("deja el nombre legible y siempre termina en .pdf", () => {
    expect(cvFileName("CV Juan Pérez 2026.PDF")).toBe("CV Juan Pérez 2026.pdf");
    expect(cvFileName("C:\\Users\\ana\\cv.pdf")).toBe("cv.pdf");
    expect(cvFileName('../../"malo"\n<script>.pdf')).toBe("malo script.pdf");
    expect(cvFileName("")).toBe("cv.pdf");
    expect(cvFileName("x".repeat(300) + ".pdf")).toHaveLength(104);
  });

  it("saca los caracteres que cambian la dirección del texto (para disfrazar la extensión)", () => {
    expect(cvFileName("CV_\u202Efdp.exe.pdf")).toBe("CV_ fdp.exe.pdf");
    expect(cvFileName("a\u2066b\u0085c.pdf")).toBe("a b c.pdf");
  });
});

describe("contentDisposition", () => {
  it("manda el nombre en UTF-8 y una versión ASCII", () => {
    expect(contentDisposition("attachment", "CV Carla diseño.pdf")).toBe(
      `attachment; filename="CV Carla diseno.pdf"; filename*=UTF-8''CV%20Carla%20dise%C3%B1o.pdf`,
    );
    expect(contentDisposition("inline", "CV (2026) 'final'.pdf")).toBe(
      `inline; filename="CV (2026) 'final'.pdf"; filename*=UTF-8''CV%20%282026%29%20%27final%27.pdf`,
    );
    expect(contentDisposition("attachment", "履歴書.pdf")).toBe(`attachment; filename="___.pdf"; filename*=UTF-8''%E5%B1%A5%E6%AD%B4%E6%9B%B8.pdf`);
  });
});
