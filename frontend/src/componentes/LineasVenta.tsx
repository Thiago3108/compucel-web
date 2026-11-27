import { Minus, Plus, Trash2 } from "lucide-react";

import type { Producto } from "../api/tipos";
import { pesos } from "../lib/formato";
import { CampoDinero } from "./ui";

export interface LineaVenta {
  producto: Producto;
  cantidad: number;
  /** Precio por unidad de esta venta (editable; arranca en el precio de venta). */
  precio: number;
  /** Al editar una factura: unidades que ya estaban vendidas (cuentan como disponibles). */
  yaVendidas?: number;
}

export function maximo(l: LineaVenta): number {
  return l.producto.stock + (l.yaVendidas ?? 0);
}

export function totalLineas(lineas: LineaVenta[]): number {
  return lineas.reduce((s, l) => s + l.precio * l.cantidad, 0);
}

/** Agrega 1 unidad del producto (o suma 1 si ya estaba). */
export function agregarProducto(lineas: LineaVenta[], p: Producto): LineaVenta[] {
  const existente = lineas.find((l) => l.producto.id === p.id);
  if (existente) {
    return lineas.map((l) => (l.producto.id === p.id ? { ...l, cantidad: Math.min(l.cantidad + 1, maximo(l)) } : l));
  }
  return [...lineas, { producto: p, cantidad: 1, precio: p.precio_venta }];
}

/** Artículos de la venta: cantidad con −/+, precio por línea editable y subtotal. */
export default function LineasVenta({ lineas, alCambiar }: { lineas: LineaVenta[]; alCambiar: (lineas: LineaVenta[]) => void }) {
  function cambiar(id: number, cambios: Partial<LineaVenta>) {
    alCambiar(lineas.map((l) => (l.producto.id === id ? { ...l, ...cambios } : l)));
  }

  if (lineas.length === 0) return null;

  return (
    <ul className="divide-y divide-slate-200 overflow-hidden rounded-lg ring-1 ring-slate-200">
      {lineas.map((l) => {
        const max = maximo(l);
        return (
          <li key={l.producto.id} className="flex flex-col gap-2 bg-white p-3">
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 font-medium">{l.producto.nombre}</p>
              <button
                type="button"
                onClick={() => alCambiar(lineas.filter((x) => x.producto.id !== l.producto.id))}
                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                aria-label={`Quitar ${l.producto.nombre}`}
              >
                <Trash2 className="size-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex items-center rounded-lg ring-1 ring-slate-300" role="group" aria-label={`Cantidad de ${l.producto.nombre}`}>
                <button type="button" className="p-2 disabled:opacity-30" disabled={l.cantidad <= 1} onClick={() => cambiar(l.producto.id, { cantidad: l.cantidad - 1 })} aria-label="Una menos">
                  <Minus className="size-4" />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={max}
                  value={l.cantidad}
                  onChange={(e) => cambiar(l.producto.id, { cantidad: Math.min(Math.max(Number(e.target.value) || 1, 1), max) })}
                  className="w-12 border-0 bg-transparent text-center text-base tabular-nums outline-none sm:text-sm"
                  aria-label="Cantidad"
                />
                <button type="button" className="p-2 disabled:opacity-30" disabled={l.cantidad >= max} onClick={() => cambiar(l.producto.id, { cantidad: l.cantidad + 1 })} aria-label="Una más">
                  <Plus className="size-4" />
                </button>
              </div>
              <div className="w-36">
                <CampoDinero etiqueta="Precio c/u" valor={l.precio} alCambiar={(v) => cambiar(l.producto.id, { precio: v ?? 0 })} />
              </div>
              <p className="ml-auto pb-2 text-right font-semibold tabular-nums">{pesos(l.precio * l.cantidad)}</p>
            </div>
            {l.cantidad >= max && <p className="text-xs text-amber-700">Son todas las unidades disponibles ({max}).</p>}
          </li>
        );
      })}
    </ul>
  );
}
