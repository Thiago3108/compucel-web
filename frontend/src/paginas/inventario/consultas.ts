import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "../../api/cliente";
import type { Movimiento, Producto, TipoMovimiento } from "../../api/tipos";

/** Todo lo que se debe refrescar cuando cambia un producto o su stock. */
export function useRefrescarInventario() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["productos"] }),
      qc.invalidateQueries({ queryKey: ["producto"] }),
      qc.invalidateQueries({ queryKey: ["resumen-inventario"] }),
      qc.invalidateQueries({ queryKey: ["movimientos"] }),
    ]);
}

export interface DatosProducto {
  nombre: string;
  descripcion: string;
  costo: number;
  precio_venta: number;
  ubicacion: string;
  codigo_barras: string | null;
  stock_inicial?: number;
}

export function useGuardarProducto() {
  const refrescar = useRefrescarInventario();
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: DatosProducto }) =>
      id === undefined ? api<Producto>("/productos", "POST", datos) : api<Producto>(`/productos/${id}`, "PATCH", datos),
    onSuccess: refrescar,
  });
}

export function useArchivar() {
  const refrescar = useRefrescarInventario();
  return useMutation({
    mutationFn: ({ id, archivar }: { id: number; archivar: boolean }) =>
      api<Producto>(`/productos/${id}/${archivar ? "archivar" : "restaurar"}`, "POST"),
    onSuccess: refrescar,
  });
}

export function useRegistrarMovimiento() {
  const refrescar = useRefrescarInventario();
  return useMutation({
    mutationFn: ({ productoId, ...datos }: { productoId: number; tipo: TipoMovimiento; cantidad: number; razon: string }) =>
      api<{ movimiento: Movimiento; producto: Producto }>(`/productos/${productoId}/movimientos`, "POST", datos),
    onSuccess: refrescar,
  });
}
