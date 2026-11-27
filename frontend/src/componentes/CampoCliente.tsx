import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { api } from "../api/cliente";
import type { ClienteSugerido } from "../api/tipos";
import { formatoFecha } from "../lib/formato";
import { useRetardado } from "../lib/useRetardado";

/**
 * Nombre del cliente con sugerencias de clientes anteriores (de recibos y facturas).
 * Al elegir uno se completan su teléfono y cédula, como en la APK.
 */
export default function CampoCliente({
  valor,
  alCambiar,
  alElegir,
  autoFocus,
}: {
  valor: string;
  alCambiar: (nombre: string) => void;
  alElegir: (cliente: ClienteSugerido) => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(-1);
  const q = useRetardado(valor.trim(), 200);
  const sugerencias = useQuery({
    queryKey: ["clientes", q],
    queryFn: () => api<ClienteSugerido[]>(`/clientes?${new URLSearchParams({ q })}`),
    enabled: q.length >= 2,
    staleTime: 30_000,
  });
  // No sugerir el mismo nombre que ya está escrito.
  const lista = (sugerencias.data ?? []).filter((c) => c.nombre.toLowerCase() !== valor.trim().toLowerCase());
  const visible = abierto && lista.length > 0;

  function elegir(c: ClienteSugerido) {
    alElegir(c);
    setAbierto(false);
    setActivo(-1);
  }

  return (
    <div className="relative flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        Nombre del cliente
      </label>
      <input
        id={id}
        value={valor}
        onChange={(e) => {
          alCambiar(e.target.value);
          setAbierto(true);
          setActivo(-1);
        }}
        onFocus={() => setAbierto(true)}
        onBlur={() => setTimeout(() => setAbierto(false), 150)}
        onKeyDown={(e) => {
          if (!visible) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActivo((i) => Math.min(i + 1, lista.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActivo((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && activo >= 0 && lista[activo]) {
            e.preventDefault();
            elegir(lista[activo]);
          } else if (e.key === "Escape") {
            setAbierto(false);
          }
        }}
        required
        maxLength={120}
        autoComplete="off"
        autoCapitalize="words"
        autoFocus={autoFocus}
        role="combobox"
        aria-expanded={visible}
        aria-controls={`${id}-lista`}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-marca focus:ring-2 focus:ring-marca/20 sm:text-sm"
      />
      {visible && (
        <ul id={`${id}-lista`} role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg bg-white shadow-lg ring-1 ring-slate-200">
          {lista.map((c, i) => (
            <li key={c.nombre} role="option" aria-selected={i === activo}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => elegir(c)}
                className={`w-full px-3 py-2 text-left hover:bg-slate-50 ${i === activo ? "bg-slate-100" : ""}`}
              >
                <p className="text-sm font-medium">{c.nombre}</p>
                <p className="text-xs text-slate-500">
                  {[c.telefono, c.cedula && `CC ${c.cedula}`, `${c.visitas} ${c.visitas === 1 ? "visita" : "visitas"}`, `última ${formatoFecha(c.ultima_visita)}`]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
