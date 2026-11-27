import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Pencil, Plus, ScanBarcode, Search, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { ErrorApi, api } from "../../api/cliente";
import type { LineaPedido, ListaPedido, Pagina, PedidoDetalle, PedidoResumen, Producto } from "../../api/tipos";
import Escaner from "../../componentes/Escaner";
import { Aviso, Boton, Campo, CampoDinero, Cargando, Chip, Dialogo, Encabezado, Tarjeta, Vacio } from "../../componentes/ui";
import { formatoFechaHora, pesos } from "../../lib/formato";
import { useRetardado } from "../../lib/useRetardado";
import { useRefrescarInventario } from "../inventario/consultas";

const CLAVE_LISTA = ["pedidos", "lista"];

/** Lo que se pide al proveedor y su recepción al inventario (solo admin, como la APK). */
export default function Pedidos() {
  const [vista, setVista] = useState<"lista" | "historial">("lista");
  return (
    <>
      <Encabezado titulo="Pedidos" descripcion="Lo que hay que pedir al proveedor; al recibirlo entra al inventario." />
      <div className="mb-4 flex gap-2" role="group" aria-label="Vista">
        <Chip activo={vista === "lista"} onClick={() => setVista("lista")}>Por pedir</Chip>
        <Chip activo={vista === "historial"} onClick={() => setVista("historial")}>Recibidos</Chip>
      </div>
      {vista === "lista" ? <Lista /> : <Historial />}
    </>
  );
}

// --- Lista por pedir ------------------------------------------------------------------

type Edicion = { linea?: LineaPedido; producto?: Producto; nombre?: string; codigo?: string } | null;

function useCambiarLista() {
  const qc = useQueryClient();
  return (lista: ListaPedido) => {
    qc.setQueryData(CLAVE_LISTA, lista);
    void qc.invalidateQueries({ queryKey: ["inicio"] });
  };
}

function Lista() {
  const qc = useQueryClient();
  const cambiarLista = useCambiarLista();
  const refrescarInventario = useRefrescarInventario();
  const consulta = useQuery({ queryKey: CLAVE_LISTA, queryFn: () => api<ListaPedido>("/pedidos/lista") });
  const [edicion, setEdicion] = useState<Edicion>(null);
  const [proveedor, setProveedor] = useState("");
  const [mensaje, setMensaje] = useState("");

  const marcar = useMutation({
    mutationFn: (cambios: { id: number; marcado: boolean }[]) =>
      Promise.all(cambios.map((c) => api<ListaPedido>(`/pedidos/lista/${c.id}`, "PATCH", { marcado: c.marcado }))).then((r) => r[r.length - 1]!),
    onSuccess: cambiarLista,
  });
  const quitar = useMutation({
    mutationFn: (id: number) => api<ListaPedido>(`/pedidos/lista/${id}`, "DELETE"),
    onSuccess: cambiarLista,
  });
  const recibir = useMutation({
    mutationFn: (ids: number[]) => api<PedidoDetalle>("/pedidos/recibir", "POST", { ids, proveedor }),
    onSuccess: async (pedido) => {
      setMensaje(`Pedido #${pedido.id} recibido: ${pedido.lineas} producto(s) entraron al inventario.`);
      setProveedor("");
      await Promise.all([qc.invalidateQueries({ queryKey: ["pedidos"] }), refrescarInventario(), qc.invalidateQueries({ queryKey: ["inicio"] })]);
    },
  });

  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;
  const items = consulta.data.items;
  const marcados = items.filter((i) => i.marcado);
  const totalMarcados = marcados.reduce((s, i) => s + i.subtotal, 0);
  const error = marcar.error ?? quitar.error ?? recibir.error;

  return (
    <div className="flex flex-col gap-4">
      <BuscadorPedido alElegir={setEdicion} />
      {mensaje && <Aviso tipo="exito">{mensaje}</Aviso>}
      {error && <Aviso>{error.message}</Aviso>}

      {items.length === 0 ? (
        <Vacio titulo="No hay nada por pedir">Busca un producto del inventario o escribe uno nuevo para agregarlo.</Vacio>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-slate-500">
              {items.length} en la lista · {pesos(consulta.data.total)}
            </span>
            <Boton
              variante="fantasma"
              onClick={() => {
                const todos = marcados.length < items.length;
                marcar.mutate(items.filter((i) => i.marcado !== todos).map((i) => ({ id: i.id, marcado: todos })));
              }}
            >
              {marcados.length < items.length ? "Marcar todo" : "Desmarcar"}
            </Boton>
          </div>
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
            {items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                <input
                  type="checkbox"
                  checked={i.marcado}
                  onChange={(e) => marcar.mutate([{ id: i.id, marcado: e.target.checked }])}
                  className="size-5 shrink-0 accent-marca"
                  aria-label={`Llegó ${i.nombre}`}
                />
                <button type="button" onClick={() => setEdicion({ linea: i })} className="min-w-0 flex-1 text-left">
                  <p className={`truncate font-medium ${i.marcado ? "text-slate-500" : ""}`}>{i.nombre}</p>
                  <p className="truncate text-sm text-slate-500">
                    {i.cantidad} × {pesos(i.costo_unitario)}
                    {i.stock_actual === null ? <span className="text-marca"> · nuevo, venta {pesos(i.precio_venta)}</span> : ` · hay ${i.stock_actual}`}
                  </p>
                </button>
                <span className="font-semibold tabular-nums">{pesos(i.subtotal)}</span>
                <Boton variante="fantasma" className="px-2" aria-label={`Editar ${i.nombre}`} onClick={() => setEdicion({ linea: i })}>
                  <Pencil className="size-4" />
                </Boton>
                <Boton variante="fantasma" className="px-2 hover:text-red-700" aria-label={`Quitar ${i.nombre}`} cargando={quitar.isPending && quitar.variables === i.id} onClick={() => quitar.mutate(i.id)}>
                  <Trash2 className="size-4" />
                </Boton>
              </li>
            ))}
          </ul>

          <Tarjeta className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="sm:w-72">
              <Campo etiqueta="Proveedor (opcional)" value={proveedor} onChange={(e) => setProveedor(e.target.value)} maxLength={120} />
            </div>
            <div className="flex-1 text-sm text-slate-600 sm:text-right">
              Total a recibir: <strong className="text-lg text-slate-900">{pesos(totalMarcados)}</strong>
            </div>
            <Boton disabled={marcados.length === 0} cargando={recibir.isPending} onClick={() => recibir.mutate(marcados.map((m) => m.id))}>
              Recibir ({marcados.length})
            </Boton>
          </Tarjeta>
          <p className="text-sm text-slate-500">Marca lo que llegó y pulsa «Recibir»: suma el stock (o crea los productos nuevos) y queda en «Recibidos».</p>
        </>
      )}

      <Dialogo abierto={edicion !== null} titulo={edicion?.linea ? "Editar del pedido" : "Agregar al pedido"} alCerrar={() => setEdicion(null)}>
        {edicion && (
          <FormLinea
            edicion={edicion}
            alGuardar={(lista) => {
              cambiarLista(lista);
              setEdicion(null);
              setMensaje("");
            }}
          />
        )}
      </Dialogo>
    </div>
  );
}

function BuscadorPedido({ alElegir }: { alElegir: (e: Edicion) => void }) {
  const [texto, setTexto] = useState("");
  const q = useRetardado(texto.trim(), 150);
  const [escaneando, setEscaneando] = useState(false);
  const [error, setError] = useState("");
  const resultados = useQuery({
    queryKey: ["productos", "pedido", q],
    queryFn: () => api<Pagina<Producto>>(`/productos?${new URLSearchParams({ q, limite: "8" })}`),
    enabled: q.length > 0,
    placeholderData: (a) => a,
  });
  const lista = q ? (resultados.data?.items ?? []) : [];
  const hayExacto = lista.some((p) => p.nombre.toLowerCase() === texto.trim().toLowerCase());

  function elegir(e: Edicion) {
    alElegir(e);
    setTexto("");
  }

  async function porCodigo(codigo: string) {
    setEscaneando(false);
    setError("");
    try {
      elegir({ producto: await api<Producto>(`/productos/codigo/${encodeURIComponent(codigo)}`) });
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 404) elegir({ nombre: "", codigo });
      else setError(e instanceof Error ? e.message : "No se pudo buscar el código");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const exacto = lista.find((p) => p.codigo_barras === texto.trim()) ?? (lista.length === 1 ? lista[0] : undefined);
              if (exacto) elegir({ producto: exacto });
            }}
            placeholder="Buscar, escanear o escribir un producto nuevo"
            aria-label="Buscar producto para pedir"
            autoComplete="off"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-base outline-none focus:border-marca focus:ring-2 focus:ring-marca/20 sm:text-sm"
          />
        </div>
        <Boton variante="secundario" onClick={() => setEscaneando(true)} aria-label="Escanear código de barras" title="Escanear">
          <ScanBarcode className="size-5" />
        </Boton>
      </div>
      {error && <Aviso>{error}</Aviso>}
      {q && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg bg-white ring-1 ring-slate-200">
          {lista.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => elegir({ producto: p })} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50">
                <Plus className="size-4 shrink-0 text-marca" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{p.nombre}</span>
                  <span className="block text-xs text-slate-500">
                    Hay {p.stock} · costo {pesos(p.costo ?? 0)}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!hayExacto && (
            <li>
              <button type="button" onClick={() => elegir({ nombre: texto.trim() })} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-marca-suave">
                <Plus className="size-4 shrink-0 text-marca" aria-hidden />
                <span>
                  <span className="block text-sm font-medium text-marca">Pedir «{texto.trim()}»</span>
                  <span className="block text-xs text-slate-500">Producto nuevo: se crea al recibirlo</span>
                </span>
              </button>
            </li>
          )}
        </ul>
      )}
      <Escaner abierto={escaneando} alCerrar={() => setEscaneando(false)} alDetectar={porCodigo} />
    </div>
  );
}

function FormLinea({ edicion, alGuardar }: { edicion: NonNullable<Edicion>; alGuardar: (l: ListaPedido) => void }) {
  const { linea, producto } = edicion;
  // Producto que no está en el inventario: se crea al recibirlo y necesita su precio de venta.
  const esNuevo = linea ? linea.producto_id === null : producto === undefined;
  const [nombre, setNombre] = useState(linea?.nombre ?? producto?.nombre ?? edicion.nombre ?? "");
  const [cantidad, setCantidad] = useState(String(linea?.cantidad ?? 1));
  const [costo, setCosto] = useState<number | null>(linea?.costo_unitario ?? producto?.costo ?? null);
  const [venta, setVenta] = useState<number | null>(linea?.precio_venta || null);
  const codigo = linea?.codigo_barras ?? edicion.codigo ?? producto?.codigo_barras ?? null;

  const guardar = useMutation({
    mutationFn: () => {
      const datos = { nombre, cantidad: Number(cantidad), costo_unitario: costo ?? 0, precio_venta: esNuevo ? (venta ?? 0) : 0 };
      return linea
        ? api<ListaPedido>(`/pedidos/lista/${linea.id}`, "PATCH", datos)
        : api<ListaPedido>("/pedidos/lista", "POST", { ...datos, producto_id: producto?.id ?? null, codigo_barras: codigo });
    },
    onSuccess: alGuardar,
  });

  const ventaBaja = esNuevo && venta !== null && costo !== null && venta > 0 && venta < costo;

  function enviar(e: FormEvent) {
    e.preventDefault();
    guardar.mutate();
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      {codigo && (
        <p className="text-sm text-slate-600">
          Código {codigo}
          {esNuevo && ": no está en el inventario. Se guarda con el producto al recibirlo."}
        </p>
      )}
      {producto && <p className="text-sm text-slate-600">En inventario hay {producto.stock}. Si ya está en la lista, se suma la cantidad.</p>}
      <Campo etiqueta="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={150} disabled={!esNuevo && !linea} />
      <div className="grid grid-cols-2 gap-4">
        <Campo etiqueta="Cantidad" type="number" inputMode="numeric" min={1} max={100000} value={cantidad} onChange={(e) => setCantidad(e.target.value)} required />
        <CampoDinero etiqueta="Costo por unidad" valor={costo} alCambiar={setCosto} />
      </div>
      {esNuevo && (
        <CampoDinero
          etiqueta="Precio de venta"
          valor={venta}
          alCambiar={setVenta}
          required
          ayuda={ventaBaja ? undefined : costo && venta && venta > costo ? `Ganancia ${pesos(venta - costo)} por unidad` : "Así quedará en el inventario al recibirlo"}
        />
      )}
      {ventaBaja && <p className="-mt-2 text-sm text-red-700">El precio de venta es menor que el costo.</p>}
      {guardar.isError && <Aviso>{guardar.error.message}</Aviso>}
      <Boton type="submit" cargando={guardar.isPending}>
        {linea ? "Guardar" : "Agregar al pedido"}
      </Boton>
    </form>
  );
}

// --- Historial de recepciones ---------------------------------------------------------

function Historial() {
  const [abierto, setAbierto] = useState<number | null>(null);
  const consulta = useInfiniteQuery({
    queryKey: ["pedidos", "historial"],
    queryFn: ({ pageParam }) => api<Pagina<PedidoResumen>>(`/pedidos?offset=${pageParam}&limite=30`),
    initialPageParam: 0,
    getNextPageParam: (ultima, paginas) => {
      const n = paginas.reduce((s, p) => s + p.items.length, 0);
      return n < ultima.total ? n : undefined;
    },
  });
  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;
  const pedidos = consulta.data.pages.flatMap((p) => p.items);
  if (pedidos.length === 0) return <Vacio titulo="Todavía no se ha recibido ningún pedido" />;

  return (
    <>
      <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        {pedidos.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setAbierto(abierto === p.id ? null : p.id)} aria-expanded={abierto === p.id} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50 sm:px-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  <span className="text-slate-400">#{p.id}</span> {p.proveedor || "Sin proveedor"}
                </p>
                <p className="truncate text-sm text-slate-500">
                  {formatoFechaHora(p.fecha)} · {p.lineas} producto(s){p.usuario_nombre && ` · ${p.usuario_nombre}`}
                </p>
              </div>
              <span className="font-semibold tabular-nums">{pesos(p.total)}</span>
              <ChevronDown className={`size-4 text-slate-400 transition-transform ${abierto === p.id ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {abierto === p.id && <DetallePedido id={p.id} />}
          </li>
        ))}
      </ul>
      {consulta.hasNextPage && (
        <Boton variante="secundario" className="mt-3" cargando={consulta.isFetchingNextPage} onClick={() => consulta.fetchNextPage()}>
          Cargar más
        </Boton>
      )}
    </>
  );
}

function DetallePedido({ id }: { id: number }) {
  const consulta = useQuery({ queryKey: ["pedidos", "detalle", id], queryFn: () => api<PedidoDetalle>(`/pedidos/${id}`) });
  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;
  return (
    <ul className="bg-slate-50 px-4 py-2 text-sm">
      {consulta.data.items.map((i) => (
        <li key={i.id} className="flex justify-between gap-3 py-1">
          <span>
            {i.cantidad} × {i.nombre}
          </span>
          <span className="tabular-nums text-slate-600">{pesos(i.subtotal)}</span>
        </li>
      ))}
    </ul>
  );
}
