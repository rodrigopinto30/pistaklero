import { describe, expect, it } from "vitest";
import { GUEST_LIMIT, guestPreview, guestReturnPath, previewItemClass } from "./guest-preview";

describe("previewItemClass", () => {
  it("oculta las tarjetas que no entran en 2 filas según el ancho", () => {
    expect([0, 1, 2].map(previewItemClass)).toEqual(["", "", ""]);
    expect(previewItemClass(3)).toBe("max-sm:hidden");
    expect(previewItemClass(4)).toBe("max-lg:hidden");
    expect(previewItemClass(5)).toBe("max-lg:hidden");
    expect(previewItemClass(6)).toBe("max-xl:hidden");
    expect(previewItemClass(7)).toBe("max-xl:hidden");
  });

  it("las tarjetas nítidas de cada ancho son 2 filas completas", () => {
    // celular 3 (1 columna), tablet 4 (2 × 2), compu 6 (3 × 2) y pantalla ancha 8 (4 × 2, solo en las listas intercaladas)
    expect(GUEST_LIMIT).toEqual({ grid: 6, masonry: 8, masonry3: 6 });
  });
});

describe("guestPreview", () => {
  it("con más resultados que los que se piden, la zona difuminada se ve en todos los anchos", () => {
    const { zoneClass, visible } = guestPreview("grid", 6, 100);
    expect(visible).toBe(true);
    expect(zoneClass).toBe("block sm:block lg:block xl:block");
  });

  it("si se ve todo en todos los anchos, no hay zona ni aviso", () => {
    expect(guestPreview("grid", 2, 2)).toEqual({ zoneClass: "hidden sm:hidden lg:hidden xl:hidden", noteClass: "hidden sm:hidden lg:hidden xl:hidden", visible: false });
    expect(guestPreview("masonry", 0, 0).visible).toBe(false);
    expect(guestPreview("masonry", 3, 3).visible).toBe(false);
  });

  it("aparece solo en los anchos donde alguna tarjeta quedó oculta", () => {
    // 4 resultados: en celular se ven 3 (falta 1); en tablet en adelante se ven todos.
    expect(guestPreview("grid", 4, 4).zoneClass).toBe("block sm:hidden lg:hidden xl:hidden");
    // 6 resultados: se ven todos en compu, pero no en celular ni en tablet.
    expect(guestPreview("grid", 6, 6).zoneClass).toBe("block sm:block lg:hidden xl:hidden");
    // 8 resultados en una lista intercalada: todos se ven recién en pantalla ancha.
    expect(guestPreview("masonry", 8, 8).zoneClass).toBe("block sm:block lg:block xl:hidden");
  });

  it("Talento (intercaladas de hasta 3 columnas) llega a 6 nítidas, como Empleos", () => {
    expect(guestPreview("masonry3", 6, 6).zoneClass).toBe("block sm:block lg:hidden xl:hidden");
    expect(guestPreview("masonry3", 6, 100).zoneClass).toBe("block sm:block lg:block xl:block");
  });

  it("el aviso usa las mismas reglas pero como fila (flex)", () => {
    expect(guestPreview("grid", 6, 6).noteClass).toBe("flex sm:flex lg:hidden xl:hidden");
    expect(guestPreview("grid", 6, 100).noteClass).toBe("flex sm:flex lg:flex xl:flex");
  });

  it("el total no se usa para nada más que para saber si hay más", () => {
    expect(guestPreview("grid", 6, 7)).toEqual(guestPreview("grid", 6, 100_000));
  });
});

describe("guestReturnPath", () => {
  it("conserva la búsqueda y los filtros pero no la página", () => {
    expect(guestReturnPath("/es", { q: "react", remote: "1", page: "3" })).toBe("/es?q=react&remote=1");
    expect(guestReturnPath("/es/publicaciones", { tag: ["ia", "cv"], page: "2" })).toBe("/es/publicaciones?tag=ia&tag=cv");
  });

  it("sin nada que conservar, es la ruta sola", () => {
    expect(guestReturnPath("/es/empresas", {})).toBe("/es/empresas");
    expect(guestReturnPath("/es/empresas", { page: "2", q: undefined })).toBe("/es/empresas");
  });

  it("escapa lo que escribió quien busca", () => {
    expect(guestReturnPath("/es", { q: "a&b=c #d" })).toBe("/es?q=a%26b%3Dc+%23d");
  });

  it("si queda más larga que lo que acepta el destino seguro, vuelve a la lista sin filtros", () => {
    expect(guestReturnPath("/es", { q: "x".repeat(600) })).toBe("/es");
  });
});
