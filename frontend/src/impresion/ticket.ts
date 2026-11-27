/**
 * Tickets de recibo y factura, independientes de la impresora.
 *
 * Un ticket es una lista de líneas de texto con un poco de formato (centrado, negrita,
 * tamaño doble). Después se convierte a ESC/POS (impresoras térmicas por USB, serial o
 * Bluetooth) o a HTML (imprimir desde el navegador). Las plantillas siguen las de la APK
 * (res/raw/recibo_template.txt y factura_template.txt).
 */

import type { Ajustes, Factura, Recibo } from "../api/tipos";

/** Caracteres por línea: papel de 58 mm = 32, de 80 mm = 48 (fuente A estándar). */
export type Ancho = 32 | 48;

export interface Linea {
  texto: string;
  centro?: boolean;
  negrita?: boolean;
  /** Doble alto y ancho: ocupa el doble, así que el texto debe caber en la mitad del ancho. */
  grande?: boolean;
}

export type Ticket = Linea[];

// --- Utilidades de texto (monoespaciado) ------------------------------------------------

const miles = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
export const dinero = (n: number) => `$${miles.format(n)}`;

const FECHA = new Intl.DateTimeFormat("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
export const fecha = (iso: string) => FECHA.format(new Date(iso)).replace(",", "");

/** Parte un texto en renglones de `ancho` sin cortar palabras (salvo que no quepan). */
export function envolver(texto: string, ancho: number): string[] {
  const renglones: string[] = [];
  for (const parrafo of texto.replace(/\r\n/g, "\n").split("\n")) {
    let actual = "";
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      let p = palabra;
      while (p.length > ancho) {
        if (actual) {
          renglones.push(actual);
          actual = "";
        }
        renglones.push(p.slice(0, ancho));
        p = p.slice(ancho);
      }
      if (!actual) actual = p;
      else if (actual.length + 1 + p.length <= ancho) actual += ` ${p}`;
      else {
        renglones.push(actual);
        actual = p;
      }
    }
    renglones.push(actual);
  }
  return renglones;
}

/** "TOTAL:" a la izquierda y "$90.000" a la derecha en el mismo renglón. */
export function aLosLados(izquierda: string, derecha: string, ancho: number): string {
  const espacio = ancho - izquierda.length - derecha.length;
  if (espacio >= 1) return izquierda + " ".repeat(espacio) + derecha;
  return `${izquierda.slice(0, Math.max(ancho - derecha.length - 1, 0))} ${derecha}`;
}

/** Etiqueta + valor; si el valor es largo sigue en los renglones siguientes, alineado. */
function campo(etiqueta: string, valor: string, ancho: number): Linea[] {
  const sangria = etiqueta.length + 1;
  const renglones = envolver(valor, ancho - sangria);
  return renglones.map((r, i) => ({ texto: (i === 0 ? `${etiqueta} ` : " ".repeat(sangria)) + r }));
}

const separador = (ancho: number, c = "-"): Linea => ({ texto: c.repeat(ancho) });
const vacia: Linea = { texto: "" };

/** Encabezado con los datos del negocio (Ajustes). Las líneas sin dato no se imprimen. */
function encabezado(n: Ajustes, ancho: Ancho, conEslogan: boolean): Linea[] {
  const lineas: Linea[] = [];
  for (const r of envolver(n.nombre, ancho / 2)) lineas.push({ texto: r, centro: true, grande: true, negrita: true });
  const extra = [
    conEslogan ? n.eslogan : "",
    n.direccion,
    n.ciudad,
    n.telefonos && `Tel: ${n.telefonos}`,
    n.nit && `NIT: ${n.nit}`,
  ];
  for (const dato of extra.filter(Boolean)) for (const r of envolver(dato, ancho)) lineas.push({ texto: r, centro: true });
  return lineas;
}

// --- Recibo de reparación -------------------------------------------------------------

export function ticketRecibo(r: Recibo, n: Ajustes, ancho: Ancho): Ticket {
  const t: Ticket = [...encabezado(n, ancho, true)];
  if (n.responsable) t.push({ texto: n.responsable, centro: true });
  t.push(separador(ancho, "="), { texto: `RECIBO DE REPARACION #${r.id}`, centro: true, negrita: true }, separador(ancho, "="));
  t.push(...campo("Fecha:", fecha(r.fecha_registro), ancho));
  t.push(...campo("Entrega:", fecha(r.fecha_entrega_estimada), ancho));
  t.push(vacia);
  t.push(...campo("Cliente:", r.nombre_cliente, ancho));
  if (r.cedula_cliente) t.push(...campo("CC:", r.cedula_cliente, ancho));
  t.push(...campo("Tel:", r.telefono_cliente, ancho));
  t.push(vacia);
  t.push(...campo("Equipo:", r.referencia_celular, ancho).map((l) => ({ ...l, negrita: true })));
  t.push(...campo("Procedimiento:", r.procedimiento, ancho));
  t.push(vacia);
  if (r.precio > 0) t.push({ texto: aLosLados("Valor:", dinero(r.precio), ancho) });
  if (r.abono > 0) {
    t.push({ texto: aLosLados("Abono:", dinero(r.abono), ancho) });
    if (r.precio > 0) t.push({ texto: aLosLados("Saldo:", dinero(Math.max(r.precio - r.abono, 0)), ancho), negrita: true });
  }
  // Cuadrícula para dibujar el patrón de desbloqueo a mano (como en la APK).
  t.push(vacia);
  const clave = r.clave_dispositivo ? `Clave: ${r.clave_dispositivo}` : "Clave: ________";
  t.push({ texto: "*   *   *" }, { texto: `*   *   *   ${clave}`.slice(0, ancho) }, { texto: "*   *   *" });
  if (n.nota_legal) {
    t.push(vacia);
    for (const r2 of envolver(n.nota_legal, ancho)) t.push({ texto: r2 });
  }
  t.push(vacia, { texto: "Firma cliente: ____________________".slice(0, ancho) });
  if (n.responsable) t.push(vacia, { texto: `Tecnico: ${n.responsable}` });
  return t;
}

// --- Factura --------------------------------------------------------------------------

export function ticketFactura(f: Factura, n: Ajustes, ancho: Ancho): Ticket {
  const t: Ticket = [...encabezado(n, ancho, false)];
  t.push(separador(ancho, "="), { texto: `FACTURA DE VENTA #${f.id}`, centro: true, negrita: true }, separador(ancho, "="));
  t.push(...campo("Fecha:", fecha(f.fecha), ancho));
  t.push(...campo("Cliente:", f.nombre_cliente, ancho));
  if (f.cedula_cliente) t.push(...campo("CC:", f.cedula_cliente, ancho));
  if (f.recibo_id !== null) t.push(...campo("Recibo:", `#${f.recibo_id}${f.recibo_referencia ? ` ${f.recibo_referencia}` : ""}`, ancho));
  t.push(separador(ancho));

  // Cada artículo: nombre (puede ocupar varios renglones) y debajo "cant x unitario   total".
  const lineas = [
    ...(f.servicio > 0 ? [{ nombre: f.descripcion_servicio || "Servicio tecnico", cantidad: 1, precio_unitario: f.servicio, subtotal: f.servicio }] : []),
    ...f.articulos,
  ];
  for (const a of lineas) {
    for (const r of envolver(a.nombre, ancho)) t.push({ texto: r });
    t.push({ texto: aLosLados(`  ${a.cantidad} x ${dinero(a.precio_unitario)}`, dinero(a.subtotal), ancho) });
  }
  t.push(separador(ancho));
  t.push({ texto: aLosLados("TOTAL:", dinero(f.total), ancho), negrita: true });
  if (f.abono_aplicado > 0) {
    t.push({ texto: aLosLados("Abono:", `-${dinero(f.abono_aplicado)}`, ancho) });
    t.push({ texto: aLosLados("SALDO PAGADO:", dinero(f.a_pagar), ancho), negrita: true });
  }
  t.push(separador(ancho), { texto: "Gracias por su compra!", centro: true }, { texto: "Conserve este comprobante", centro: true });
  return t;
}

// --- Prueba de impresión --------------------------------------------------------------

export function ticketPrueba(n: Ajustes, ancho: Ancho): Ticket {
  return [
    ...encabezado(n, ancho, true),
    separador(ancho, "="),
    { texto: "PRUEBA DE IMPRESION", centro: true, negrita: true },
    separador(ancho, "="),
    { texto: `Ancho: ${ancho} caracteres` },
    { texto: "1234567890".repeat(5).slice(0, ancho) },
    { texto: "Acentos: áéíóú ñÑ ¿? ¡!" },
    { texto: aLosLados("TOTAL:", dinero(123456), ancho), negrita: true },
    { texto: `${fecha(new Date().toISOString())}`, centro: true },
  ];
}

// --- Texto plano (vista previa y pruebas) ---------------------------------------------

export function aTexto(t: Ticket, ancho: Ancho): string {
  return t
    .map((l) => {
      const ocupa = l.grande ? l.texto.length * 2 : l.texto.length;
      return l.centro && ocupa < ancho ? " ".repeat(Math.floor((ancho - ocupa) / 2)) + l.texto : l.texto;
    })
    .join("\n");
}
