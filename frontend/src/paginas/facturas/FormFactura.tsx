import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useNavigate, useParams } from "react-router";

import { api } from "../../api/cliente";
import type { Factura, Producto } from "../../api/tipos";
import CampoCliente from "../../componentes/CampoCliente";
import LineasVenta, { type LineaVenta, agregarProducto, totalLineas } from "../../componentes/LineasVenta";
import SelectorProductos from "../../componentes/SelectorProductos";
import { Aviso, Boton, Campo, Cargando, Encabezado, Tarjeta } from "../../componentes/ui";
import { pesos } from "../../lib/formato";
import { useRefrescarRecibos } from "../recibos/comun";

/** Nueva factura, o edición (/facturas/:id/editar, solo admin). */
export default function FormFactura() {
  const { id } = useParams();
  const existente = useQuery({
    queryKey: ["factura-edicion", id],
    enabled: id !== undefined,
    gcTime: 0,
    queryFn: async () => {
      const factura = await api<Factura>(`/facturas/${id}`);
      // Stock actual de cada producto para saber cuánto más se puede vender.
      const productos = await Promise.all(factura.articulos.map((a) => api<Producto>(`/productos/${a.producto_id}`)));
      const lineas: LineaVenta[] = factura.articulos.map((a, i) => ({
        producto: { ...productos[i]!, nombre: a.nombre },
        cantidad: a.cantidad,
        precio: a.precio_unitario,
        yaVendidas: a.cantidad,
      }));
      return { factura, lineas };
    },
  });
  if (id === undefined) return <Formulario />;
  if (existente.isPending) return <Cargando />;
  if (existente.isError) return <Aviso>{existente.error.message}</Aviso>;
  return <Formulario factura={existente.data.factura} lineasIniciales={existente.data.lineas} />;
}

function Formulario({ factura, lineasIniciales = [] }: { factura?: Factura; lineasIniciales?: LineaVenta[] }) {
  const navegar = useNavigate();
  const refrescar = useRefrescarRecibos();
  const esNueva = factura === undefined;
  const [nombre, setNombre] = useState(factura?.nombre_cliente ?? "");
  const [cedula, setCedula] = useState(factura?.cedula_cliente ?? "");
  const [lineas, setLineas] = useState<LineaVenta[]>(lineasIniciales);

  const servicio = factura?.servicio ?? 0;
  const total = servicio + totalLineas(lineas);
  const abono = factura?.abono_aplicado ?? 0;

  const guardar = useMutation({
    mutationFn: () => {
      const datos = {
        nombre_cliente: nombre,
        cedula_cliente: cedula,
        articulos: lineas.map((l) => ({ producto_id: l.producto.id, cantidad: l.cantidad, precio_unitario: l.precio })),
      };
      return esNueva ? api<Factura>("/facturas", "POST", datos) : api<Factura>(`/facturas/${factura.id}`, "PUT", datos);
    },
    onSuccess: async (f) => {
      await refrescar();
      navegar(`/facturas/${f.id}`, { replace: true });
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    guardar.mutate();
  }

  const sinNada = lineas.length === 0 && servicio === 0;

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <Encabezado titulo={esNueva ? "Nueva factura" : `Editar factura #${factura.id}`} descripcion={esNueva ? undefined : "Si cambias cantidades, la diferencia se descuenta o se devuelve al inventario."} />

      <Tarjeta className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <CampoCliente
          valor={nombre}
          alCambiar={setNombre}
          alElegir={(c) => {
            setNombre(c.nombre);
            if (c.cedula) setCedula(c.cedula);
          }}
          autoFocus={esNueva}
        />
        <Campo etiqueta="Cédula (opcional)" inputMode="numeric" autoComplete="off" value={cedula} onChange={(e) => setCedula(e.target.value)} maxLength={30} />
      </Tarjeta>

      <Tarjeta className="flex flex-col gap-3">
        <h2 className="font-semibold">Productos</h2>
        <SelectorProductos
          alAgregar={(p) => setLineas((l) => agregarProducto(l, p))}
          cantidadEnVenta={(pid) => {
            const l = lineas.find((x) => x.producto.id === pid);
            return l ? l.cantidad - (l.yaVendidas ?? 0) : 0;
          }}
        />
        <LineasVenta lineas={lineas} alCambiar={setLineas} />
        {servicio > 0 && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
            Servicio técnico{factura?.descripcion_servicio ? ` (${factura.descripcion_servicio})` : ""}: <strong>{pesos(servicio)}</strong> — se conserva.
          </p>
        )}
      </Tarjeta>

      <Tarjeta>
        <dl className="ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
          {abono > 0 && (
            <>
              <dt className="text-slate-500">Total</dt>
              <dd className="text-right tabular-nums">{pesos(total)}</dd>
              <dt className="text-slate-500">Abono del recibo</dt>
              <dd className="text-right tabular-nums">−{pesos(abono)}</dd>
            </>
          )}
          <dt className="text-base font-semibold">{abono > 0 ? "A pagar" : "Total"}</dt>
          <dd className="text-right text-xl font-semibold tabular-nums">{pesos(Math.max(total - abono, 0))}</dd>
        </dl>
      </Tarjeta>

      {guardar.isError && <Aviso>{guardar.error.message}</Aviso>}
      <div className="flex gap-2">
        <Boton type="submit" cargando={guardar.isPending} disabled={sinNada}>
          {esNueva ? "Guardar factura" : "Guardar cambios"}
        </Boton>
        <Boton type="button" variante="fantasma" onClick={() => navegar(-1)}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
