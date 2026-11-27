import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArchiveRestore, ArrowLeftRight, Plus, ScanBarcode, Search, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useSearchParams } from "react-router";

import { ErrorApi, api } from "../../api/cliente";
import type { Pagina, Producto, ResumenInventario, TipoMovimiento, Usuario } from "../../api/tipos";
import Escaner from "../../componentes/Escaner";
import { Aviso, Boton, Cargando, Chip, Dialogo, Encabezado, Metrica, Vacio } from "../../componentes/ui";
import { enMiles, pesos } from "../../lib/formato";
import { useRetardado } from "../../lib/useRetardado";
import BadgeStock from "./BadgeStock";
import DetalleProducto from "./DetalleProducto";
import FormMovimiento from "./FormMovimiento";
import FormProducto from "./FormProducto";
import { useArchivar } from "./consultas";

type Filtro = "activos" | "stock_bajo" | "archivados";
const POR_PAGINA = 50;

type Modal =
  | { tipo: "nuevo"; codigo?: string }
  | { tipo: "editar"; producto: Producto }
  | { tipo: "detalle"; producto: Producto }
  | { tipo: "movimiento"; producto: Producto; tipoMov?: TipoMovimiento; razon?: string }
  | { tipo: "escanear" }
  | null;

interface Mensaje {
  texto: string;
  accion?: { texto: string; alPulsar: () => void };
}

export default function Inventario({ usuario }: { usuario: Usuario }) {
  const esAdmin = usuario.rol === "ADMIN";
  const [texto, setTexto] = useState("");
  const q = useRetardado(texto.trim());
  // ?filtro=stock_bajo llega desde el Inicio.
  const [params] = useSearchParams();
  const [filtro, setFiltro] = useState<Filtro>(() => (params.get("filtro") === "stock_bajo" ? "stock_bajo" : "activos"));
  const [modal, setModal] = useState<Modal>(null);
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);
  const [buscandoCodigo, setBuscandoCodigo] = useState(false);
  const [errorCodigo, setErrorCodigo] = useState("");
  const archivar = useArchivar();

  const resumen = useQuery({
    queryKey: ["resumen-inventario"],
    queryFn: () => api<ResumenInventario>("/productos/resumen"),
  });
  const umbral = resumen.data?.umbral_stock_bajo ?? 2;

  const lista = useInfiniteQuery({
    queryKey: ["productos", q, filtro],
    queryFn: ({ pageParam }) =>
      api<Pagina<Producto>>(
        `/productos?${new URLSearchParams({ q, filtro, offset: String(pageParam), limite: String(POR_PAGINA) })}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (ultima, paginas) => {
      const cargados = paginas.reduce((n, p) => n + p.items.length, 0);
      return cargados < ultima.total ? cargados : undefined;
    },
    placeholderData: (anterior) => anterior, // no parpadear mientras se escribe
  });
  const productos = lista.data?.pages.flatMap((p) => p.items) ?? [];
  const total = lista.data?.pages[0]?.total ?? 0;

  const cerrar = () => setModal(null);
  const abrirEscaner = () => {
    setMensaje(null);
    setErrorCodigo("");
    setModal({ tipo: "escanear" });
  };

  // Escaneo en Inventario (como en la APK): si el producto existe se registra una entrada
  // por compra; si no existe, se abre el formulario de producto nuevo con el código.
  async function alEscanear(codigo: string) {
    setModal(null);
    setBuscandoCodigo(true);
    try {
      const producto = await api<Producto>(`/productos/codigo/${encodeURIComponent(codigo)}`);
      setModal({ tipo: "movimiento", producto, tipoMov: "ENTRADA", razon: "Compra" });
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 404) setModal({ tipo: "nuevo", codigo });
      else setErrorCodigo(e instanceof Error ? e.message : "No se pudo buscar el código");
    } finally {
      setBuscandoCodigo(false);
    }
  }

  let contenido: ReactNode;
  if (lista.isPending) contenido = <Cargando />;
  else if (lista.isError) contenido = <Aviso>{lista.error.message}</Aviso>;
  else if (productos.length === 0) {
    contenido = (
      <Vacio titulo={q ? "Sin resultados" : filtro === "archivados" ? "No hay productos archivados" : filtro === "stock_bajo" ? "Ningún producto con stock bajo" : "El inventario está vacío"}>
        {q ? `Nada coincide con «${q}».` : filtro === "activos" && "Agrega tu primer producto con «Nuevo producto»."}
      </Vacio>
    );
  } else {
    contenido = (
      <>
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          {productos.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
              <button type="button" onClick={() => setModal({ tipo: "detalle", producto: p })} className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-2 focus-visible:outline-marca">
                <p className="truncate font-medium">{p.nombre}</p>
                <p className="truncate text-sm text-slate-500">
                  {pesos(p.precio_venta)}
                  {p.costo !== null && <span className="text-slate-400"> · costo {pesos(p.costo)}</span>}
                  {p.ubicacion && <span> · {p.ubicacion}</span>}
                </p>
              </button>
              <BadgeStock stock={p.stock} umbral={umbral} />
              {filtro === "archivados" ? (
                <Boton
                  variante="fantasma"
                  className="px-2"
                  title="Restaurar"
                  aria-label={`Restaurar ${p.nombre}`}
                  cargando={archivar.isPending && archivar.variables?.id === p.id}
                  onClick={() => archivar.mutate({ id: p.id, archivar: false })}
                >
                  <ArchiveRestore className="size-5" />
                </Boton>
              ) : (
                <Boton variante="fantasma" className="px-2" title="Entrada o salida" aria-label={`Entrada o salida de ${p.nombre}`} onClick={() => setModal({ tipo: "movimiento", producto: p })}>
                  <ArrowLeftRight className="size-5" />
                </Boton>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
          <span>
            {productos.length} de {total}
          </span>
          {lista.hasNextPage && (
            <Boton variante="secundario" cargando={lista.isFetchingNextPage} onClick={() => lista.fetchNextPage()}>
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
        titulo="Inventario"
        accion={
          <div className="flex gap-2">
            <Boton variante="secundario" onClick={abrirEscaner} cargando={buscandoCodigo}>
              <ScanBarcode className="size-4" aria-hidden /> Escanear
            </Boton>
            <Boton onClick={() => setModal({ tipo: "nuevo" })}>
              <Plus className="size-4" aria-hidden /> Nuevo producto
            </Boton>
          </div>
        }
      />

      {resumen.data && (
        <div className={`mb-4 grid gap-3 ${esAdmin ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
          <Metrica etiqueta="Productos" valor={enMiles(resumen.data.productos)} />
          <Metrica etiqueta="Unidades" valor={enMiles(resumen.data.unidades)} />
          <button type="button" onClick={() => setFiltro("stock_bajo")} className="text-left">
            <Metrica
              etiqueta={`Stock bajo (≤ ${resumen.data.umbral_stock_bajo})`}
              valor={<span className={resumen.data.stock_bajo ? "text-amber-700" : ""}>{resumen.data.stock_bajo}</span>}
              className="h-full hover:ring-amber-300"
            />
          </button>
          {resumen.data.valor_costo !== null && <Metrica etiqueta="Valor a costo" valor={pesos(resumen.data.valor_costo)} />}
        </div>
      )}

      {mensaje && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200" role="status">
          <span>{mensaje.texto}</span>
          <div className="flex gap-1">
            {mensaje.accion && (
              <Boton variante="fantasma" className="min-h-8 py-1 text-emerald-800" onClick={mensaje.accion.alPulsar}>
                {mensaje.accion.texto}
              </Boton>
            )}
            <button type="button" onClick={() => setMensaje(null)} className="rounded p-1 hover:bg-emerald-100" aria-label="Cerrar mensaje">
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}
      {errorCodigo && <div className="mb-3"><Aviso>{errorCodigo}</Aviso></div>}

      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Buscar por nombre o código"
            aria-label="Buscar productos"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-base outline-none focus:border-marca focus:ring-2 focus:ring-marca/20 sm:text-sm"
          />
        </div>
        <div className="flex gap-2" role="group" aria-label="Filtro">
          <Chip activo={filtro === "activos"} onClick={() => setFiltro("activos")}>Todos</Chip>
          <Chip activo={filtro === "stock_bajo"} onClick={() => setFiltro("stock_bajo")}>Stock bajo</Chip>
          {esAdmin && (
            <Chip activo={filtro === "archivados"} onClick={() => setFiltro("archivados")}>Archivados</Chip>
          )}
        </div>
      </div>

      {contenido}

      <Escaner abierto={modal?.tipo === "escanear"} alCerrar={cerrar} alDetectar={alEscanear} />

      <Dialogo abierto={modal?.tipo === "nuevo"} titulo="Nuevo producto" alCerrar={cerrar}>
        {modal?.tipo === "nuevo" && (
          <FormProducto
            codigoInicial={modal.codigo}
            esAdmin={esAdmin}
            alGuardar={(p) => {
              cerrar();
              setMensaje({ texto: `«${p.nombre}» agregado al inventario.` });
            }}
          />
        )}
      </Dialogo>

      <Dialogo abierto={modal?.tipo === "editar"} titulo="Editar producto" alCerrar={cerrar}>
        {modal?.tipo === "editar" && (
          <FormProducto producto={modal.producto} esAdmin={esAdmin} alGuardar={(p) => setModal({ tipo: "detalle", producto: p })} />
        )}
      </Dialogo>

      <Dialogo abierto={modal?.tipo === "movimiento"} titulo="Entrada o salida de stock" alCerrar={cerrar}>
        {modal?.tipo === "movimiento" && (
          <FormMovimiento
            producto={modal.producto}
            tipoInicial={modal.tipoMov}
            razonInicial={modal.razon}
            alTerminar={(p) => {
              const vieneDeEscaneo = modal.razon === "Compra" && modal.tipoMov === "ENTRADA";
              cerrar();
              setMensaje({
                texto: `Listo: «${p.nombre}» quedó con ${p.stock} en stock.`,
                accion: vieneDeEscaneo ? { texto: "Escanear otro", alPulsar: abrirEscaner } : undefined,
              });
            }}
          />
        )}
      </Dialogo>

      <Dialogo abierto={modal?.tipo === "detalle"} titulo="Producto" alCerrar={cerrar}>
        {modal?.tipo === "detalle" && (
          <DetalleProducto
            producto={modal.producto}
            esAdmin={esAdmin}
            umbral={umbral}
            alMover={() => setModal({ tipo: "movimiento", producto: modal.producto })}
            alEditar={() => setModal({ tipo: "editar", producto: modal.producto })}
            alArchivar={(p) => {
              cerrar();
              setMensaje({
                texto: p.activo ? `«${p.nombre}» restaurado.` : `«${p.nombre}» archivado. Lo encuentras en «Archivados».`,
              });
            }}
          />
        )}
      </Dialogo>
    </>
  );
}
