import { useQuery } from "@tanstack/react-query";
import { Phone } from "lucide-react";
import { Link, useSearchParams } from "react-router";

import { api } from "../api/cliente";
import type { HistorialCliente } from "../api/tipos";
import { Aviso, Cargando, Metrica, Tarjeta } from "../componentes/ui";
import { formatoFecha, formatoFechaHora, pesos } from "../lib/formato";
import { ChipEstado } from "./recibos/comun";

/** Todo lo de un cliente (como ClienteScreen de la APK): sus equipos y sus compras. */
export default function Cliente() {
  const [params] = useSearchParams();
  const nombre = params.get("nombre") ?? "";
  const consulta = useQuery({
    queryKey: ["clientes", "historial", nombre.trim().toLowerCase()],
    queryFn: () => api<HistorialCliente>(`/clientes/historial?${new URLSearchParams({ nombre })}`),
    enabled: nombre.trim().length > 0,
  });

  if (!nombre.trim()) return <Aviso>Falta el nombre del cliente.</Aviso>;
  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;
  const c = consulta.data;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-sm text-slate-500">Cliente</p>
        <h1 className="text-xl font-semibold sm:text-2xl">{c.nombre}</h1>
        <p className="flex flex-wrap gap-x-3 text-sm text-slate-600">
          {c.telefono && (
            <a href={`tel:${c.telefono}`} className="inline-flex items-center gap-1 text-marca hover:underline">
              <Phone className="size-3.5" aria-hidden /> {c.telefono}
            </a>
          )}
          {c.cedula && <span>CC {c.cedula}</span>}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:max-w-xl">
        <Metrica etiqueta="Equipos" valor={c.recibos.length} />
        <Metrica etiqueta="Facturas" valor={c.facturas.length} />
        <Metrica etiqueta="Total facturado" valor={pesos(c.total_facturado)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta className="p-0 sm:p-0">
          <h2 className="px-4 pb-2 pt-4 font-semibold">Recibos</h2>
          {c.recibos.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-slate-500">Ningún equipo en reparación.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {c.recibos.map((r) => (
                <li key={r.id}>
                  <Link to={`/recibos/${r.id}`} className="flex items-center gap-3 px-4 py-2 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        <span className="text-slate-400">#{r.id}</span> {r.referencia_celular}
                      </p>
                      <p className="text-xs text-slate-500">{formatoFecha(r.fecha_registro)}</p>
                    </div>
                    <ChipEstado estado={r.estado} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
        <Tarjeta className="p-0 sm:p-0">
          <h2 className="px-4 pb-2 pt-4 font-semibold">Facturas</h2>
          {c.facturas.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-slate-500">Sin compras.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {c.facturas.map((f) => (
                <li key={f.id}>
                  <Link to={`/facturas/${f.id}`} className="flex items-center gap-3 px-4 py-2 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        <span className="text-slate-400">#{f.id}</span> {f.recibo_id !== null ? `Cobro recibo #${f.recibo_id}` : "Venta"}
                      </p>
                      <p className="text-xs text-slate-500">{formatoFechaHora(f.fecha)}</p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums">{pesos(f.total)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}
