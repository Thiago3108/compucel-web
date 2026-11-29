/**
 * Descarga una tabla como CSV para abrir en Excel.
 * Excel en español usa ";" como separador y necesita el BOM para leer bien las tildes.
 * Los valores de plata van como números enteros (sin "$" ni puntos de miles) para poder
 * sumarlos y filtrarlos en Excel.
 */

export interface Columna<T> {
  titulo: string;
  valor: (fila: T) => string | number | null | undefined;
}

function celda(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const texto = typeof v === "number" ? String(v).replace(".", ",") : v;
  return /[";\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export function aCsv<T>(columnas: Columna<T>[], filas: T[]): string {
  const lineas = [columnas.map((c) => celda(c.titulo)).join(";"), ...filas.map((f) => columnas.map((c) => celda(c.valor(f))).join(";"))];
  return `﻿${lineas.join("\r\n")}`;
}

export function descargarCsv<T>(nombre: string, columnas: Columna<T>[], filas: T[]) {
  const url = URL.createObjectURL(new Blob([aCsv(columnas, filas)], { type: "text/csv;charset=utf-8" }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre.endsWith(".csv") ? nombre : `${nombre}.csv`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
