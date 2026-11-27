/**
 * ESC/POS: el lenguaje de casi todas las impresoras térmicas (Epson, Xprinter, GOOJPRT,
 * las genéricas de 58/80 mm...). Solo se usan comandos básicos que todas entienden.
 *
 * El texto se codifica en la página de códigos PC437 (la misma que usaba la APK), que trae
 * á é í ó ú ñ Ñ ü ¿ ¡. Lo que no exista en PC437 se cambia por su letra sin tilde o por "?".
 */

import type { Ancho, Ticket } from "./ticket";

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

// Caracteres del español que no son ASCII, con su código en PC437.
const PC437: Record<string, number> = {
  á: 0xa0, é: 0x82, í: 0xa1, ó: 0xa2, ú: 0xa3, ñ: 0xa4, Ñ: 0xa5, ü: 0x81, Ü: 0x9a,
  É: 0x90, "¿": 0xa8, "¡": 0xad, "°": 0xf8, "·": 0xfa,
};

export function codificar(texto: string): number[] {
  const bytes: number[] = [];
  for (const c of texto) {
    const code = c.codePointAt(0)!;
    if (code >= 0x20 && code < 0x7f) bytes.push(code);
    else if (PC437[c] !== undefined) bytes.push(PC437[c]);
    else {
      // Á -> A, Ó -> O, etc.; lo demás (emojis, comillas tipográficas...) -> "?"
      const base = c.normalize("NFD").replace(/[̀-ͯ]/g, "");
      const b = base.codePointAt(0) ?? 0x3f;
      bytes.push(base.length === 1 && b >= 0x20 && b < 0x7f ? b : 0x3f);
    }
  }
  return bytes;
}

export interface OpcionesEscpos {
  ancho: Ancho;
  /** Cortar el papel al final (las impresoras sin cortador ignoran el comando). */
  cortar: boolean;
}

export function aEscpos(ticket: Ticket, { cortar }: OpcionesEscpos): Uint8Array {
  const b: number[] = [
    ESC, 0x40, // inicializar
    ESC, 0x74, 0x00, // página de códigos PC437
  ];
  for (const l of ticket) {
    b.push(ESC, 0x61, l.centro ? 1 : 0); // alineación
    b.push(ESC, 0x45, l.negrita ? 1 : 0); // negrita
    b.push(GS, 0x21, l.grande ? 0x11 : 0x00); // doble alto y ancho
    b.push(...codificar(l.texto), LF);
  }
  b.push(ESC, 0x61, 0, ESC, 0x45, 0, GS, 0x21, 0);
  b.push(ESC, 0x64, 4); // avanzar 4 renglones para que el texto pase la cuchilla
  if (cortar) b.push(GS, 0x56, 0x42, 0x00); // corte parcial
  return Uint8Array.from(b);
}
