import { useInfiniteQuery } from "@tanstack/react-query";
import { Plus, Search, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { api } from "../../api/cliente";
import type { PaginaFacturas } from "../../api/tipos";
import { Aviso, Boton, Campo, Cargando, Encabezado, Metrica, Vacio } from "../../componentes/ui";
import { formatoFechaHora, hoyIso, pesos } from "../../lib/formato";
import { useRetardado } from "../../lib/useRetardado";

const POR_PAGINA = 50;

export default function Facturas() {
  const [params, setParams] = useSearchParams();
  const texto = params.get("q") ?? "";
  const desde = params.get("desde") ?? "";
  const hasta = params.get("hasta") ?? "";
  const q = useRetardado(texto.trim());

  function cambiar(cambios: Record<string, string>) {
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        for (const [k, v] of Object.entries(cambios)) {
          if (v) n.set(k, v);
          else n.delete(k);
        }
        return n;
      },
      { replace: true },
    );
  }

  const consulta = useInfiniteQuery({
    queryKey: ["facturas", q, desde, hasta],
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ q, offset: String(pageParam), limite: String(POR_PAGINA) });
      if (desde) qs.set("desde", desde);
      if (hasta) qs.set("hasta", hasta);
      return api<PaginaFacturas>(`/facturas?${qs}`);
    },
    initialPageParam: 0,
    getNextPageParam: (ultima, paginas) => {
      const n = paginas.reduce((s, p) => s + p.items.length, 0);
      return n < ultima.total ? n : undefined;
    },
    placeholderData: (anterior) => anterior,
  });
  const facturas = consulta.data?.pages.flatMap((p) => p.items) ?? [];
  const primera = consulta.data?.pages[0];
  const hoy = hoyIso();
  const esHoy = desde === hoy && hasta === hoy;

  let contenido: ReactNode;
  if (consulta.isPending) contenido = <Cargando />;
  else if (consulta.isError) contenido = <Aviso>{consulta.error.message}</Aviso>;
  else if (facturas.length === 0) {
    contenido = <Vacio titulo="Sin facturas">{q || desde || hasta ? "No hay facturas con estos filtros." : "Crea una con «Nueva factura» o cobrando un recibo."}</Vacio>;
  } else {
    contenido = (
      <>
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          {facturas.map((f) => (
            <li key={f.id}>
              <Link to={`/facturas/${f.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 sm:px-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    <span className="text-slate-400">#{f.id}</span> {f.nombre_cliente}
                  </p>
                  <p className="flex items-center gap-1 truncate text-sm text-slate-500">
                    {f.recibo_id !== null && <Wrench className="size-3.5 shrink-0" aria-label="Cobro de recibo" />}
                    {formatoFechaHora(f.fecha)}
                    {f.usuario_nombre && ` · ${f.usuario_nombre}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold tabular-nums">{pesos(f.total)}</p>
                  {f.abono_aplicado > 0 && <p className="text-xs text-slate-500">pagó {pesos(f.a_pagar)}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
          <span>
            {facturas.length} de {primera?.total ?? 0}
          </span>
          {consulta.hasNextPage && (
            <Boton variante="secundario" cargando={consulta.isFetchingNextPage} onClick={() => consulta.fetchNextPage()}>
              Cargar más
            </Boton>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      <Encabezado
        titulo="Facturas"
        accion={
          <Link to="/facturas/nueva" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-marca px-4 py-2 text-sm font-medium text-white hover:bg-marca-oscuro">
            <Plus className="size-4" aria-hidden /> Nueva factura
          </Link>
        }
      />
      {primera && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-md">
          <Metrica etiqueta={desde || hasta ? "Vendido en el periodo" : "Vendido (todas)"} valor={pesos(primera.suma_total)} />
          <Metrica etiqueta="Facturas" valor={primera.total} />
        </div>
      )}
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            value={texto}
            onChange={(e) => cambiar({ q: e.target.value })}
            placeholder="Cliente o #número"
            aria-label="Buscar facturas"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-base outline-none focus:border-marca focus:ring-2 focus:ring-marca/20 sm:text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:w-80">
          <Campo etiqueta="Desde" type="date" value={desde} max={hasta || undefined} onChange={(e) => cambiar({ desde: e.target.value })} />
          <Campo etiqueta="Hasta" type="date" value={hasta} min={desde || undefined} onChange={(e) => cambiar({ hasta: e.target.value })} />
        </div>
        <Boton variante={esHoy ? "primario" : "secundario"} onClick={() => cambiar(esHoy ? { desde: "", hasta: "" } : { desde: hoy, hasta: hoy })}>
          Hoy
        </Boton>
      </div>
      {contenido}
    </>
  );
}
