import { Download } from "lucide-react";
import type { ReactNode } from "react";

import { Boton } from "../../componentes/ui";
import { type Columna, descargarCsv } from "../../lib/csv";

export interface Periodo {
  desde: string;
  hasta: string;
}

export function qsPeriodo(p: Periodo, extra: Record<string, string> = {}) {
  return new URLSearchParams({ desde: p.desde, hasta: p.hasta, ...extra }).toString();
}

export interface ColumnaTabla<T> extends Columna<T> {
  /** Cómo se ve en pantalla (por defecto, el mismo valor del CSV). */
  mostrar?: (fila: T) => ReactNode;
  derecha?: boolean;
}

/** Tabla de informe con botón para descargarla como CSV (Excel). */
export function TablaInforme<T>({
  titulo,
  descripcion,
  archivo,
  columnas,
  filas,
  clave,
  vacio,
}: {
  titulo: string;
  descripcion?: ReactNode;
  archivo: string;
  columnas: ColumnaTabla<T>[];
  filas: T[];
  clave: (fila: T) => string | number;
  vacio: string;
}) {
  return (
    <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 pb-2 pt-4">
        <div>
          <h2 className="font-semibold">{titulo}</h2>
          {descripcion && <p className="text-sm text-slate-500">{descripcion}</p>}
        </div>
        <Boton variante="secundario" className="min-h-8 py-1" disabled={filas.length === 0} onClick={() => descargarCsv(archivo, columnas, filas)}>
          <Download className="size-4" aria-hidden /> Excel
        </Boton>
      </div>
      {filas.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-slate-500">{vacio}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                {columnas.map((c) => (
                  <th key={c.titulo} scope="col" className={`whitespace-nowrap px-4 py-2 font-medium ${c.derecha ? "text-right" : ""}`}>
                    {c.titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filas.map((f) => (
                <tr key={clave(f)} className="hover:bg-slate-50">
                  {columnas.map((c) => (
                    <td key={c.titulo} className={`px-4 py-2 ${c.derecha ? "whitespace-nowrap text-right tabular-nums" : ""}`}>
                      {c.mostrar ? c.mostrar(f) : c.valor(f)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function porcentaje(v: number | null | undefined) {
  return v === null || v === undefined ? "—" : `${(v * 100).toLocaleString("es-CO", { maximumFractionDigits: 1 })} %`;
}
