import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { api } from "../api/cliente";
import type { PaginaMovimientos, Producto, TipoMovimiento } from "../api/tipos";
import { Aviso, Boton, Campo, Cargando, Chip, Encabezado, Metrica, Vacio } from "../componentes/ui";
import { formatoFechaHora } from "../lib/formato";

const POR_PAGINA = 50;

/**
 * Historial de entradas y salidas. Los filtros viven en la URL (?producto=&tipo=&desde=&hasta=)
 * para poder llegar aquí desde un producto y compartir o recargar la vista.
 */
export default function Movimientos() {
  const [params, setParams] = useSearchParams();
  const productoId = params.get("producto");
  const tipo = (params.get("tipo") as TipoMovimiento | null) ?? null;
  const desde = params.get("desde") ?? "";
  const hasta = params.get("hasta") ?? "";

  function cambiar(clave: string, valor: string | null) {
    setParams(
      (p) => {
        const nuevo = new URLSearchParams(p);
        if (valor) nuevo.set(clave, valor);
        else nuevo.delete(clave);
        return nuevo;
      },
      { replace: true },
    );
  }

  const producto = useQuery({
    queryKey: ["producto", productoId],
    queryFn: () => api<Producto>(`/productos/${productoId}`),
    enabled: productoId !== null,
  });

  const consulta = useInfiniteQuery({
    queryKey: ["movimientos", productoId, tipo, desde, hasta],
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ offset: String(pageParam), limite: String(POR_PAGINA) });
      if (productoId) qs.set("producto_id", productoId);
      if (tipo) qs.set("tipo", tipo);
      if (desde) qs.set("desde", desde);
      if (hasta) qs.set("hasta", hasta);
      return api<PaginaMovimientos>(`/movimientos?${qs}`);
    },
    initialPageParam: 0,
    getNextPageParam: (ultima, paginas) => {
      const cargados = paginas.reduce((n, p) => n + p.items.length, 0);
      return cargados < ultima.total ? cargados : undefined;
    },
    placeholderData: (anterior) => anterior,
  });
  const movimientos = consulta.data?.pages.flatMap((p) => p.items) ?? [];
  const primera = consulta.data?.pages[0];
  const hayFiltros = Boolean(tipo || desde || hasta);

  let contenido: ReactNode;
  if (consulta.isPending) contenido = <Cargando />;
  else if (consulta.isError) contenido = <Aviso>{consulta.error.message}</Aviso>;
  else if (movimientos.length === 0) {
    contenido = (
      <Vacio titulo="Sin movimientos">
        {hayFiltros ? "No hay movimientos con los filtros seleccionados." : "Aquí aparecen las compras, ventas y ajustes de stock."}
      </Vacio>
    );
  } else {
    contenido = (
      <>
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          {movimientos.map((m) => {
            const entrada = m.tipo === "ENTRADA";
            return (
              <li key={m.id} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{m.razon}</p>
                  <p className="truncate text-sm text-slate-500">
                    {!productoId && (
                      <>
                        <button type="button" onClick={() => cambiar("producto", String(m.producto_id))} className="text-marca hover:underline">
                          {m.producto_nombre}
                        </button>
                        {" · "}
                      </>
                    )}
                    {formatoFechaHora(m.fecha)}
                    {m.usuario_nombre && ` · ${m.usuario_nombre}`}
                  </p>
                </div>
                <span className={`text-lg font-semibold tabular-nums ${entrada ? "text-emerald-700" : "text-red-700"}`}>
                  {entrada ? "+" : "−"}
                  {m.cantidad}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
          <span>
            {movimientos.length} de {primera?.total ?? 0}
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
        titulo="Movimientos de stock"
        descripcion={productoId ? undefined : "Entradas y salidas de todos los productos, con quién las hizo."}
      />

      {productoId && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-marca-suave py-1 pl-3 pr-1 text-sm font-medium text-marca">
            {producto.data?.nombre ?? "Producto"}
            <button type="button" onClick={() => cambiar("producto", null)} className="rounded-full p-0.5 hover:bg-marca/10" aria-label="Ver todos los productos">
              <X className="size-4" />
            </button>
          </span>
          {producto.data && (
            <span className="text-sm text-slate-500">
              Stock actual: <strong className="text-slate-800">{producto.data.stock}</strong>
            </span>
          )}
          <Link to="/inventario" className="text-sm text-marca hover:underline">
            Ir al inventario
          </Link>
        </div>
      )}

      {primera && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-md">
          <Metrica etiqueta="Entradas" valor={<span className="text-emerald-700">+{primera.entradas}</span>} />
          <Metrica etiqueta="Salidas" valor={<span className="text-red-700">−{primera.salidas}</span>} />
        </div>
      )}

      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex gap-2" role="group" aria-label="Tipo">
          <Chip activo={!tipo} onClick={() => cambiar("tipo", null)}>Todos</Chip>
          <Chip activo={tipo === "ENTRADA"} onClick={() => cambiar("tipo", "ENTRADA")}>Entradas</Chip>
          <Chip activo={tipo === "SALIDA"} onClick={() => cambiar("tipo", "SALIDA")}>Salidas</Chip>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-2 sm:max-w-sm">
          <Campo etiqueta="Desde" type="date" value={desde} max={hasta || undefined} onChange={(e) => cambiar("desde", e.target.value)} />
          <Campo etiqueta="Hasta" type="date" value={hasta} min={desde || undefined} onChange={(e) => cambiar("hasta", e.target.value)} />
        </div>
        {(desde || hasta) && (
          <Boton
            variante="fantasma"
            onClick={() => {
              cambiar("desde", null);
              cambiar("hasta", null);
            }}
          >
            Quitar fechas
          </Boton>
        )}
      </div>

      {contenido}
    </>
  );
}
