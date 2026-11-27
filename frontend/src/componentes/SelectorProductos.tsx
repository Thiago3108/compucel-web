/**
 * Buscador de productos para ventas y cobros (como BuscadorProductos de la APK):
 * - busca desde la primera letra, por varias palabras o por código;
 * - Enter agrega el producto si hay uno solo (o el código coincide): así funcionan los
 *   lectores de código USB/Bluetooth, que escriben el código y pulsan Enter;
 * - botón de cámara para escanear;
 * - si no existe, «Crear … en inventario» lo da de alta rápido y lo agrega.
 */

import { useQuery } from "@tanstack/react-query";
import { Plus, ScanBarcode, Search } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useRef, useState } from "react";

import { ErrorApi, api } from "../api/cliente";
import type { Pagina, Producto } from "../api/tipos";
import { pesos } from "../lib/formato";
import { useRetardado } from "../lib/useRetardado";
import { useRefrescarInventario } from "../paginas/inventario/consultas";
import Escaner from "./Escaner";
import { Aviso, Boton, Campo, CampoDinero, Dialogo } from "./ui";

export default function SelectorProductos({
  alAgregar,
  cantidadEnVenta,
}: {
  alAgregar: (p: Producto) => void;
  /** Unidades de cada producto que ya están en la venta (para no ofrecer más de lo que hay). */
  cantidadEnVenta: (productoId: number) => number;
}) {
  const [texto, setTexto] = useState("");
  const q = useRetardado(texto.trim(), 150);
  const [escaneando, setEscaneando] = useState(false);
  const [rapido, setRapido] = useState<{ nombre: string; codigo?: string } | null>(null);
  const [aviso, setAviso] = useState("");
  const entrada = useRef<HTMLInputElement>(null);

  const resultados = useQuery({
    queryKey: ["productos", "selector", q],
    queryFn: () => api<Pagina<Producto>>(`/productos?${new URLSearchParams({ q, limite: "8" })}`),
    enabled: q.length > 0,
    placeholderData: (anterior) => anterior,
  });
  const lista = q ? (resultados.data?.items ?? []) : [];

  function disponible(p: Producto) {
    return p.stock - cantidadEnVenta(p.id);
  }

  function agregar(p: Producto) {
    setAviso("");
    if (disponible(p) <= 0) {
      setAviso(`No quedan más unidades de «${p.nombre}» (stock ${p.stock}).`);
      return;
    }
    alAgregar(p);
    setTexto("");
    entrada.current?.focus();
  }

  async function porCodigo(codigo: string) {
    setEscaneando(false);
    setAviso("");
    try {
      agregar(await api<Producto>(`/productos/codigo/${encodeURIComponent(codigo)}`));
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 404) setRapido({ nombre: "", codigo });
      else setAviso(e instanceof Error ? e.message : "No se pudo buscar el código");
    }
  }

  // Sin <form>: este buscador vive dentro del formulario de la factura o del cobro.
  function enter(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const t = texto.trim();
    if (!t) return;
    const exacto = lista.find((p) => p.codigo_barras === t);
    if (exacto) agregar(exacto);
    else if (lista.length === 1 && lista[0]) agregar(lista[0]);
    else if (!/\s/.test(t) && /^\d{6,}$/.test(t)) void porCodigo(t); // un código que aún no cargó en la lista
  }

  const hayExacto = lista.some((p) => p.nombre.toLowerCase() === texto.trim().toLowerCase());

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            ref={entrada}
            type="search"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setAviso("");
            }}
            onKeyDown={enter}
            placeholder="Buscar producto o escribir código"
            aria-label="Buscar producto para agregar"
            autoComplete="off"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-base outline-none focus:border-marca focus:ring-2 focus:ring-marca/20 sm:text-sm"
          />
        </div>
        <Boton type="button" variante="secundario" onClick={() => setEscaneando(true)} aria-label="Escanear código de barras" title="Escanear">
          <ScanBarcode className="size-5" />
        </Boton>
      </div>

      {aviso && <Aviso>{aviso}</Aviso>}

      {q && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg bg-white ring-1 ring-slate-200">
          {lista.map((p) => {
            const quedan = disponible(p);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => agregar(p)}
                  disabled={quedan <= 0}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="size-4 shrink-0 text-marca" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.nombre}</span>
                    <span className="block text-xs text-slate-500">
                      {pesos(p.precio_venta)} · {quedan <= 0 ? "Agotado" : `${quedan} disponibles`}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
          {!resultados.isFetching && lista.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">Ningún producto coincide.</li>}
          {!hayExacto && (
            <li>
              <button type="button" onClick={() => setRapido({ nombre: texto.trim() })} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm font-medium text-marca hover:bg-marca-suave">
                <Plus className="size-4" aria-hidden /> Crear «{texto.trim()}» en inventario
              </button>
            </li>
          )}
        </ul>
      )}

      <Escaner abierto={escaneando} alCerrar={() => setEscaneando(false)} alDetectar={porCodigo} />
      <Dialogo abierto={rapido !== null} titulo="Producto nuevo" alCerrar={() => setRapido(null)}>
        {rapido && (
          <ProductoRapido
            nombreInicial={rapido.nombre}
            codigo={rapido.codigo}
            alCrear={(p) => {
              setRapido(null);
              setTexto("");
              alAgregar(p);
            }}
          />
        )}
      </Dialogo>
    </div>
  );
}

/** Alta rápida (como DialogoProductoRapido de la APK): entra al inventario y se agrega a la venta. */
function ProductoRapido({ nombreInicial, codigo, alCrear }: { nombreInicial: string; codigo?: string; alCrear: (p: Producto) => void }) {
  const refrescar = useRefrescarInventario();
  const [nombre, setNombre] = useState(nombreInicial);
  const [venta, setVenta] = useState<number | null>(null);
  const [costo, setCosto] = useState<number | null>(null);
  const [unidades, setUnidades] = useState("1");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError("");
    setGuardando(true);
    try {
      const p = await api<Producto>("/productos", "POST", {
        nombre,
        precio_venta: venta ?? 0,
        costo: costo ?? 0,
        stock_inicial: Math.max(Number(unidades) || 1, 1),
        codigo_barras: codigo ?? null,
      });
      void refrescar();
      alCrear(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el producto");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      {codigo && (
        <p className="text-sm text-slate-600">
          El código <strong>{codigo}</strong> no está en el inventario.
        </p>
      )}
      <Campo etiqueta="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={150} />
      <div className="grid grid-cols-2 gap-4">
        <CampoDinero etiqueta="Precio de venta" valor={venta} alCambiar={setVenta} required />
        <CampoDinero etiqueta="Costo" ayuda="Opcional" valor={costo} alCambiar={setCosto} />
      </div>
      <Campo etiqueta="Unidades que entran" type="number" min={1} inputMode="numeric" value={unidades} onChange={(e) => setUnidades(e.target.value)} ayuda="Quedan en el inventario; 1 se agrega a esta venta." />
      {error && <Aviso>{error}</Aviso>}
      <Boton type="submit" cargando={guardando}>
        Crear y agregar
      </Boton>
    </form>
  );
}
