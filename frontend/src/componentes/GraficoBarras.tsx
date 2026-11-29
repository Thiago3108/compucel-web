import { useState } from "react";

export interface Barra {
  clave: string;
  /** Texto corto bajo la barra (se muestran solo algunos si hay muchas barras). */
  etiqueta: string;
  valor: number;
  /** Líneas del tooltip (la primera en negrita es el valor formateado). */
  detalle: string[];
}

/**
 * Columnas de una sola serie (el título de la tarjeta la nombra: sin leyenda).
 * Barras de máx. 24px, punta redondeada y base recta sobre una línea base; cada columna
 * completa es el área de hover/foco con su tooltip; tabla oculta para lectores de pantalla.
 */
export default function GraficoBarras({ barras, titulo, alto = 160 }: { barras: Barra[]; titulo: string; alto?: number }) {
  const [activo, setActivo] = useState<number | null>(null);
  const maximo = Math.max(...barras.map((b) => b.valor), 1);
  // Como mucho ~8 etiquetas en el eje para que no se pisen.
  const cada = Math.max(1, Math.ceil(barras.length / 8));

  return (
    <figure className="m-0">
      <div className="relative flex items-end gap-px border-b border-slate-200" style={{ height: alto }} onMouseLeave={() => setActivo(null)}>
        {barras.map((b, i) => {
          const h = b.valor > 0 ? Math.max((b.valor / maximo) * (alto - 8), 3) : 0;
          return (
            <div
              key={b.clave}
              tabIndex={0}
              role="img"
              aria-label={b.detalle.join(", ")}
              onMouseEnter={() => setActivo(i)}
              onFocus={() => setActivo(i)}
              onBlur={() => setActivo(null)}
              className="relative flex h-full min-w-0 flex-1 items-end justify-center rounded-t outline-none focus-visible:bg-slate-100"
            >
              <div className={`w-[70%] max-w-6 rounded-t bg-marca ${activo !== null && activo !== i ? "opacity-40" : ""}`} style={{ height: h }} />
              {activo === i && (
                <div
                  role="tooltip"
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-white shadow ${
                    i < barras.length / 4 ? "left-0" : i > (barras.length * 3) / 4 ? "right-0" : "left-1/2 -translate-x-1/2"
                  }`}
                >
                  {b.detalle.map((d, j) => (
                    <div key={j} className={j === 1 ? "font-semibold" : ""}>
                      {d}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-px" aria-hidden>
        {barras.map((b, i) => (
          <span key={b.clave} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[11px] text-slate-500">
            {i % cada === 0 ? b.etiqueta : ""}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{titulo}</caption>
        <tbody>
          {barras.map((b) => (
            <tr key={b.clave}>
              <td>{b.detalle.join(" · ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
