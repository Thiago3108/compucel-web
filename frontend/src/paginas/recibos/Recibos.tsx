import { useInfiniteQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { api } from "../../api/cliente";
import type { EstadoRecibo, PaginaRecibos } from "../../api/tipos";
import { Aviso, Boton, Campo, Cargando, Chip, Encabezado, Vacio } from "../../componentes/ui";
import { formatoFecha, pesos } from "../../lib/formato";
import { useRetardado } from "../../lib/useRetardado";
import { ChipEstado, Cuenta } from "./comun";

const POR_PAGINA = 50;
const PESTANAS: (EstadoRecibo | "TODOS")[] = ["SIN_ARREGLAR", "ARREGLADO", "ENTREGADO", "TODOS"];
const PLURAL: Record<EstadoRecibo, string> = { SIN_ARREGLAR: "Sin arreglar", ARREGLADO: "Arreglados", ENTREGADO: "Entregados" };

export default function Recibos() {
  // Filtros en la URL: al volver del detalle se conserva la pestaña y la búsqueda.
  const [params, setParams] = useSearchParams();
  const pestana = (params.get("estado") as EstadoRecibo | "TODOS" | null) ?? "SIN_ARREGLAR";
  const texto = params.get("q") ?? "";
  const desde = params.get("desde") ?? "";
  const hasta = params.get("hasta") ?? "";
  const q = useRetardado(texto.trim());

  function cambiar(clave: string, valor: string) {
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (valor) n.set(clave, valor);
        else n.delete(clave);
        return n;
      },
      { replace: true },
    );
  }

  const consulta = useInfiniteQuery({
    queryKey: ["recibos", q, pestana, desde, hasta],
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ q, offset: String(pageParam), limite: String(POR_PAGINA) });
      if (pestana !== "TODOS") qs.set("estado", pestana);
      if (desde) qs.set("desde", desde);
      if (hasta) qs.set("hasta", hasta);
      return api<PaginaRecibos>(`/recibos?${qs}`);
    },
    initialPageParam: 0,
    getNextPageParam: (ultima, paginas) => {
      const n = paginas.reduce((s, p) => s + p.items.length, 0);
      return n < ultima.total ? n : undefined;
    },
    placeholderData: (anterior) => anterior,
  });
  const recibos = consulta.data?.pages.flatMap((p) => p.items) ?? [];
  const primera = consulta.data?.pages[0];
  const conteos = primera?.conteos;

  let contenido: ReactNode;
  if (consulta.isPending) contenido = <Cargando />;
  else if (consulta.isError) contenido = <Aviso>{consulta.error.message}</Aviso>;
  else if (recibos.length === 0) {
    contenido = (
      <Vacio titulo={q || desde || hasta ? "Sin resultados" : "No hay recibos aquí"}>
        {q ? `Nada coincide con «${q}».` : pestana === "SIN_ARREGLAR" && "Registra un equipo con «Nuevo recibo»."}
      </Vacio>
    );
  } else {
    contenido = (
      <>
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          {recibos.map((r) => (
            <li key={r.id}>
              <Link to={`/recibos/${r.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 sm:px-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    <span className="text-slate-400">#{r.id}</span> {r.referencia_celular}
                  </p>
                  <p className="truncate text-sm text-slate-500">
                    {r.nombre_cliente} · {r.telefono_cliente}
                    {r.precio > 0 && ` · ${pesos(r.precio)}`}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {r.estado === "ENTREGADO" ? (
                    <span className="text-xs text-slate-500">{r.fecha_entrega_real && formatoFecha(r.fecha_entrega_real)}</span>
                  ) : (
                    <Cuenta fecha={r.fecha_entrega_estimada} />
                  )}
                  {pestana === "TODOS" && <ChipEstado estado={r.estado} />}
                </div>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
          <span>
            {recibos.length} de {primera?.total ?? 0}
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
        titulo="Recibos de reparación"
        accion={
          <Link to="/recibos/nuevo" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-marca px-4 py-2 text-sm font-medium text-white hover:bg-marca-oscuro">
            <Plus className="size-4" aria-hidden /> Nuevo recibo
          </Link>
        }
      />
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Estado">
        {PESTANAS.map((p) => (
          <Chip key={p} activo={pestana === p} onClick={() => cambiar("estado", p === "SIN_ARREGLAR" ? "" : p)}>
            {p === "TODOS" ? "Todos" : PLURAL[p]}
            {p !== "TODOS" && conteos && <span className="ml-1 opacity-75">{conteos[p]}</span>}
          </Chip>
        ))}
      </div>
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            value={texto}
            onChange={(e) => cambiar("q", e.target.value)}
            placeholder="Cliente, teléfono, cédula, equipo o #número"
            aria-label="Buscar recibos"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-base outline-none focus:border-marca focus:ring-2 focus:ring-marca/20 sm:text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:w-80">
          <Campo etiqueta="Llegó desde" type="date" value={desde} max={hasta || undefined} onChange={(e) => cambiar("desde", e.target.value)} />
          <Campo etiqueta="Hasta" type="date" value={hasta} min={desde || undefined} onChange={(e) => cambiar("hasta", e.target.value)} />
        </div>
      </div>
      {contenido}
    </>
  );
}
