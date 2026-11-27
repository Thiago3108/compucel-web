import { useState } from "react";

import { pesos } from "../../lib/formato";

const DIA = new Intl.DateTimeFormat("es-CO", { weekday: "short" });
const FECHA = new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "short" });

function mayuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function deIso(fecha: string): Date {
  const [a, m, d] = fecha.split("-").map(Number);
  return new Date(a!, m! - 1, d!);
}

/**
 * Ingresos de los últimos 7 días: una sola serie (el título la nombra, sin leyenda).
 * Barras de máx. 24px con punta redondeada de 4px y base recta sobre una línea base;
 * cada columna completa es el área de hover/foco con su tooltip; tabla oculta para lectores.
 */
export default function GraficoIngresos({ dias }: { dias: { fecha: string; total: number }[] }) {
  const [activo, setActivo] = useState<number | null>(null);
  const maximo = Math.max(...dias.map((d) => d.total), 1);
  const ALTO = 112; // px del área de las barras

  return (
    <figure className="m-0">
      <div className="relative flex items-end gap-1 border-b border-slate-200" style={{ height: ALTO }} onMouseLeave={() => setActivo(null)}>
        {dias.map((d, i) => {
          const alto = d.total > 0 ? Math.max((d.total / maximo) * (ALTO - 8), 4) : 0;
          const esHoy = i === dias.length - 1;
          const etiqueta = `${FECHA.format(deIso(d.fecha))}: ${pesos(d.total)}`;
          return (
            <div
              key={d.fecha}
              tabIndex={0}
              role="img"
              aria-label={etiqueta}
              onMouseEnter={() => setActivo(i)}
              onFocus={() => setActivo(i)}
              onBlur={() => setActivo(null)}
              className="relative flex h-full flex-1 cursor-default items-end justify-center rounded-t outline-none focus-visible:bg-slate-100"
            >
              <div
                className={`w-full max-w-6 rounded-t bg-marca transition-opacity ${activo !== null && activo !== i ? "opacity-40" : ""}`}
                style={{ height: alto }}
              />
              {activo === i && (
                <div
                  role="tooltip"
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-white shadow ${
                    i === 0 ? "left-0" : i === dias.length - 1 ? "right-0" : "left-1/2 -translate-x-1/2"
                  }`}
                >
                  {mayuscula(FECHA.format(deIso(d.fecha)))}
                  <br />
                  <strong>{pesos(d.total)}</strong>
                </div>
              )}
              {esHoy && activo === null && d.total > 0 && (
                <span className="absolute text-[11px] font-medium text-slate-700" style={{ bottom: alto + 2 }}>
                  {pesos(d.total)}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1" aria-hidden>
        {dias.map((d, i) => (
          <span key={d.fecha} className={`flex-1 text-center text-[11px] ${i === dias.length - 1 ? "font-semibold text-slate-800" : "text-slate-500"}`}>
            {i === dias.length - 1 ? "Hoy" : mayuscula(DIA.format(deIso(d.fecha)).replace(".", ""))}
          </span>
        ))}
      </div>
      {/* Vista de tabla para lectores de pantalla */}
      <table className="sr-only">
        <caption>Ingresos por día, últimos 7 días</caption>
        <tbody>
          {dias.map((d) => (
            <tr key={d.fecha}>
              <th scope="row">{FECHA.format(deIso(d.fecha))}</th>
              <td>{pesos(d.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
