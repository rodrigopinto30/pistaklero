import { describe, expect, it } from "vitest";
import { type CalendarEvent, compareEvents, eventDays, eventInputSchema, groupByDay, layoutBlocks, minutesInDay } from "./events";

// Las horas locales de estos tests son las de Buenos Aires (UTC-3, sin horario de verano).
process.env.TZ = "America/Argentina/Buenos_Aires";

const base: CalendarEvent = { id: "e1", kind: "meeting", title: "Entrevista", description: "", location: "", meetingUrl: "", allDay: false, startsAt: "2026-12-19T13:00:00.000Z", endsAt: "2026-12-19T14:00:00.000Z", timezone: null };
const input = { title: "Entrevista", kind: "meeting", description: "", location: "", meetingUrl: "", allDay: false, startsAt: "2026-12-19T13:00:00.000Z", endsAt: "2026-12-19T14:00:00.000Z" };

describe("eventInputSchema", () => {
  it("acepta un evento con hora", () => {
    expect(eventInputSchema.safeParse(input).success).toBe(true);
  });

  it("recorta el título y exige uno", () => {
    expect(eventInputSchema.parse({ ...input, title: "  Cumple  " }).title).toBe("Cumple");
    expect(eventInputSchema.safeParse({ ...input, title: "   " }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...input, title: "a".repeat(121) }).success).toBe(false);
  });

  it("el fin no puede ser anterior al inicio ni pasar de 31 días", () => {
    const early = eventInputSchema.safeParse({ ...input, endsAt: "2026-12-19T12:00:00.000Z" });
    expect(early.success).toBe(false);
    expect(early.error?.issues[0]).toMatchObject({ path: ["endsAt"], message: "end_before_start" });
    expect(eventInputSchema.safeParse({ ...input, endsAt: "2027-02-01T00:00:00.000Z" }).success).toBe(false);
  });

  it("los de todo el día van de medianoche UTC a medianoche UTC, con al menos un día", () => {
    const allDay = { ...input, allDay: true, startsAt: "2026-12-25T00:00:00.000Z", endsAt: "2026-12-26T00:00:00.000Z" };
    expect(eventInputSchema.safeParse(allDay).success).toBe(true);
    expect(eventInputSchema.safeParse({ ...allDay, startsAt: "2026-12-25T03:00:00.000Z", endsAt: "2026-12-26T03:00:00.000Z" }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...allDay, endsAt: "2026-12-25T00:00:00.000Z" }).success).toBe(false);
  });

  it("el enlace de la reunión es siempre https y queda normalizado (agrega el esquema que falta y rechaza el resto)", () => {
    expect(eventInputSchema.parse({ ...input, meetingUrl: "meet.google.com/abc-defg-hij" }).meetingUrl).toBe("https://meet.google.com/abc-defg-hij");
    expect(eventInputSchema.parse({ ...input, meetingUrl: "http://zoom.us/j/123" }).meetingUrl).toBe("https://zoom.us/j/123");
    // Las mayúsculas del esquema y del dominio, los acentos y los espacios del camino se normalizan.
    expect(eventInputSchema.parse({ ...input, meetingUrl: "HTTPS://Meet.Google.com/Abc" }).meetingUrl).toBe("https://meet.google.com/Abc");
    expect(eventInputSchema.parse({ ...input, meetingUrl: "https://ejemplo.com/ñandú" }).meetingUrl).toBe("https://ejemplo.com/%C3%B1and%C3%BA");
    expect(eventInputSchema.parse({ ...input, meetingUrl: "https://a.example.com/con espacio" }).meetingUrl).toBe("https://a.example.com/con%20espacio");
    for (const bad of ["javascript:alert(1)", "https://con espacio.com/a", "https://a b.com", "ftp://x.com/a", "no es un enlace", `https://a.example.com/${"x".repeat(500)}`]) {
      expect(eventInputSchema.safeParse({ ...input, meetingUrl: bad }).success, bad).toBe(false);
    }
  });

  it("las fechas quedan entre 1900 y 2100 (lo que muestra el calendario)", () => {
    expect(eventInputSchema.safeParse({ ...input, startsAt: "9999-01-01T00:00:00.000Z", endsAt: "9999-01-01T01:00:00.000Z" }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...input, startsAt: "1800-01-01T00:00:00.000Z", endsAt: "1800-01-01T01:00:00.000Z" }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...input, startsAt: "2100-12-31T22:00:00.000Z", endsAt: "2100-12-31T23:00:00.000Z" }).success).toBe(true);
  });

  it("valida la zona horaria y normaliza los saltos de línea de las notas", () => {
    expect(eventInputSchema.safeParse({ ...input, timezone: "America/Argentina/Buenos_Aires" }).success).toBe(true);
    expect(eventInputSchema.safeParse({ ...input, timezone: "Mala; zona" }).success).toBe(false);
    expect(eventInputSchema.parse({ ...input, description: "uno\r\ndos" }).description).toBe("uno\ndos");
  });

  it("no acepta instantes sin zona ni ids que no sean uuid", () => {
    expect(eventInputSchema.safeParse({ ...input, startsAt: "2026-12-19T10:00:00" }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...input, id: "no-es-uuid" }).success).toBe(false);
  });
});

describe("los días que toca un evento", () => {
  it("con hora: usa la zona del navegador", () => {
    // 01:00Z del 20 son las 22:00 del 19 en Buenos Aires.
    expect(eventDays({ ...base, startsAt: "2026-12-20T01:00:00.000Z", endsAt: "2026-12-20T02:00:00.000Z" })).toEqual(["2026-12-19"]);
  });
  it("si cruza la medianoche local, toca los dos días", () => {
    expect(eventDays({ ...base, startsAt: "2026-12-20T02:00:00.000Z", endsAt: "2026-12-20T04:00:00.000Z" })).toEqual(["2026-12-19", "2026-12-20"]);
  });
  it("si termina justo a medianoche, no toca el día siguiente", () => {
    expect(eventDays({ ...base, startsAt: "2026-12-20T01:00:00.000Z", endsAt: "2026-12-20T03:00:00.000Z" })).toEqual(["2026-12-19"]);
  });
  it("todo el día: son fechas fijas, iguales en cualquier zona", () => {
    expect(eventDays({ ...base, allDay: true, startsAt: "2026-12-25T00:00:00.000Z", endsAt: "2026-12-26T00:00:00.000Z" })).toEqual(["2026-12-25"]);
    expect(eventDays({ ...base, allDay: true, startsAt: "2026-12-25T00:00:00.000Z", endsAt: "2026-12-28T00:00:00.000Z" })).toEqual(["2026-12-25", "2026-12-26", "2026-12-27"]);
  });
  it("sin duración, toca un solo día", () => {
    expect(eventDays({ ...base, endsAt: base.startsAt })).toEqual(["2026-12-19"]);
  });
});

describe("orden y agrupado", () => {
  it("primero los de todo el día, después por hora", () => {
    const late = { ...base, id: "late", startsAt: "2026-12-19T20:00:00.000Z", endsAt: "2026-12-19T21:00:00.000Z" };
    const allDay = { ...base, id: "all", allDay: true, startsAt: "2026-12-19T00:00:00.000Z", endsAt: "2026-12-20T00:00:00.000Z" };
    const groups = groupByDay([late, base, allDay]);
    expect(groups.get("2026-12-19")?.map((event) => event.id)).toEqual(["all", "e1", "late"]);
    expect([late, base].sort(compareEvents).map((event) => event.id)).toEqual(["e1", "late"]);
  });
});

describe("minutos dentro del día", () => {
  it("se recorta a las 0:00 y las 24:00 del día local", () => {
    const night = { ...base, startsAt: "2026-12-20T01:00:00.000Z", endsAt: "2026-12-20T05:00:00.000Z" }; // 22:00 del 19 a 02:00 del 20
    expect(minutesInDay(night, "2026-12-19")).toEqual({ start: 22 * 60, end: 24 * 60 });
    expect(minutesInDay(night, "2026-12-20")).toEqual({ start: 0, end: 2 * 60 });
  });
});

describe("layoutBlocks", () => {
  it("lo que no se superpone ocupa todo el ancho", () => {
    const placed = layoutBlocks([{ id: "a", start: 0, end: 60 }, { id: "b", start: 60, end: 120 }]);
    expect(placed.map((block) => [block.column, block.columns])).toEqual([[0, 1], [0, 1]]);
  });
  it("lo que se superpone se reparte el ancho", () => {
    const placed = layoutBlocks([{ id: "a", start: 0, end: 90 }, { id: "b", start: 30, end: 120 }]);
    expect(placed.map((block) => [block.id, block.column, block.columns])).toEqual([["a", 0, 2], ["b", 1, 2]]);
  });
  it("una cadena de eventos reutiliza la primera columna libre", () => {
    const placed = layoutBlocks([{ id: "a", start: 0, end: 60 }, { id: "b", start: 30, end: 90 }, { id: "c", start: 60, end: 120 }]);
    expect(placed.map((block) => [block.id, block.column, block.columns])).toEqual([["a", 0, 2], ["b", 1, 2], ["c", 0, 2]]);
  });
  it("un evento sin duración ocupa al menos media hora y no se pisa con el siguiente", () => {
    const placed = layoutBlocks([{ id: "a", start: 600, end: 600 }, { id: "b", start: 610, end: 700 }]);
    expect(placed.map((block) => [block.id, block.column, block.columns])).toEqual([["a", 0, 2], ["b", 1, 2]]);
  });
});
