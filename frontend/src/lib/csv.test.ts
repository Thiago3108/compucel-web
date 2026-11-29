import { describe, expect, it } from "vitest";

import { aCsv } from "./csv";

describe("CSV para Excel", () => {
  it("usa ; y BOM, comillas cuando hace falta y coma decimal", () => {
    const csv = aCsv(
      [
        { titulo: "Producto", valor: (f: { n: string; v: number }) => f.n },
        { titulo: "Valor", valor: (f) => f.v },
      ],
      [
        { n: 'Pantalla "A10"; original', v: 90000 },
        { n: "Mica", v: 0.25 },
      ],
    );
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual(["Producto;Valor", '"Pantalla ""A10""; original";90000', "Mica;0,25"]);
  });
});
