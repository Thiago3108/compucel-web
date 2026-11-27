import { describe, expect, it } from "vitest";

import type { Ajustes, Factura, Recibo } from "../api/tipos";
import { aEscpos, codificar } from "./escpos";
import { aLosLados, aTexto, envolver, ticketFactura, ticketRecibo } from "./ticket";

const NEGOCIO: Ajustes = {
  nombre: "COMPUCEL",
  eslogan: "Servicio técnico",
  direccion: "Calle 1 # 2-3",
  ciudad: "",
  telefonos: "300 000 0000",
  nit: "",
  responsable: "Pedro",
  nota_legal: "Garantía de 30 días en la mano de obra.",
  umbral_stock_bajo: 2,
};

const RECIBO: Recibo = {
  id: 7,
  nombre_cliente: "Carlos Pérez",
  telefono_cliente: "3001234567",
  cedula_cliente: "",
  referencia_celular: "Samsung A10",
  procedimiento: "Cambio de pantalla y revisión del pin de carga",
  clave_dispositivo: null,
  precio: 120000,
  abono: 30000,
  fecha_registro: "2026-11-27T20:00:00Z",
  fecha_entrega_estimada: "2026-11-28T20:00:00Z",
  estado: "SIN_ARREGLAR",
  fecha_arreglado: null,
  fecha_entrega_real: null,
  usuario_nombre: null,
};

const FACTURA: Factura = {
  id: 12,
  fecha: "2026-11-27T20:00:00Z",
  nombre_cliente: "Carlos Pérez",
  cedula_cliente: "1098",
  total: 105000,
  abono_aplicado: 30000,
  a_pagar: 75000,
  recibo_id: 7,
  usuario_nombre: "Ana",
  servicio: 15000,
  descripcion_servicio: "Mano de obra",
  recibo_referencia: "Samsung A10",
  articulos: [{ producto_id: 1, nombre: "Pantalla Samsung A10 original con marco", cantidad: 1, precio_unitario: 90000, subtotal: 90000, costo_unitario: null }],
};

describe("texto monoespaciado", () => {
  it("envuelve sin cortar palabras y respeta el ancho", () => {
    const r = envolver("Cambio de pantalla y revisión del pin de carga", 16);
    expect(r.every((x) => x.length <= 16)).toBe(true);
    expect(r.join(" ")).toBe("Cambio de pantalla y revisión del pin de carga");
  });
  it("corta una palabra más larga que el ancho", () => {
    expect(envolver("ABCDEFGHIJ", 4)).toEqual(["ABCD", "EFGH", "IJ"]);
  });
  it("alinea etiqueta y valor a los lados", () => {
    expect(aLosLados("TOTAL:", "$90.000", 20)).toBe("TOTAL:       $90.000");
    expect(aLosLados("TOTAL:", "$90.000", 20)).toHaveLength(20);
  });
});

describe.each([32, 48] as const)("tickets en %i columnas", (ancho) => {
  it("ninguna línea normal se pasa del ancho", () => {
    for (const t of [ticketRecibo(RECIBO, NEGOCIO, ancho), ticketFactura(FACTURA, NEGOCIO, ancho)]) {
      for (const l of t) expect(l.texto.length * (l.grande ? 2 : 1)).toBeLessThanOrEqual(ancho);
    }
  });

  it("recibo: datos, saldo y nota legal; omite lo vacío", () => {
    const texto = aTexto(ticketRecibo(RECIBO, NEGOCIO, ancho), ancho);
    expect(texto).toContain("RECIBO DE REPARACION #7");
    expect(texto).toContain("Samsung A10");
    expect(texto).toMatch(/Saldo:\s+\$90\.000/);
    expect(texto).toContain("Garantía");
    expect(texto).not.toContain("NIT"); // vacío en Ajustes
    expect(texto).not.toMatch(/CC:/); // sin cédula
  });

  it("factura: servicio como primera línea, total, abono y saldo pagado", () => {
    const texto = aTexto(ticketFactura(FACTURA, NEGOCIO, ancho), ancho);
    expect(texto.indexOf("Mano de obra")).toBeLessThan(texto.indexOf("Pantalla Samsung"));
    expect(texto).toMatch(/TOTAL:\s+\$105\.000/);
    expect(texto).toMatch(/Abono:\s+-\$30\.000/);
    expect(texto).toMatch(/SALDO PAGADO:\s+\$75\.000/);
  });
});

describe("ESC/POS", () => {
  it("codifica el español en PC437", () => {
    expect(codificar("áéíóú ñÑ ¿¡")).toEqual([0xa0, 0x82, 0xa1, 0xa2, 0xa3, 0x20, 0xa4, 0xa5, 0x20, 0xa8, 0xad]);
  });
  it("cambia lo que no existe en PC437", () => {
    expect(codificar("Óscar ✓")).toEqual([...new TextEncoder().encode("Oscar "), 0x3f]);
  });
  it("inicializa, elige PC437 y corta solo si se pide", () => {
    const con = aEscpos([{ texto: "Hola", centro: true }], { ancho: 32, cortar: true });
    expect(Array.from(con.slice(0, 5))).toEqual([0x1b, 0x40, 0x1b, 0x74, 0x00]);
    expect(Array.from(con.slice(-4))).toEqual([0x1d, 0x56, 0x42, 0x00]);
    const sin = aEscpos([{ texto: "Hola" }], { ancho: 32, cortar: false });
    expect(Array.from(sin.slice(-3))).toEqual([0x1b, 0x64, 4]);
  });
});
