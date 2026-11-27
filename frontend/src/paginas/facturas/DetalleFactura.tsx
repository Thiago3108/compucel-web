import { useMutation, useQuery } from "@tanstack/react-query";
import { Ban, Pencil, Printer } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router";

import { api } from "../../api/cliente";
import type { Factura, Usuario } from "../../api/tipos";
import { Aviso, Boton, Cargando, Tarjeta } from "../../componentes/ui";
import { ticketFactura } from "../../impresion/ticket";
import { useImprimir } from "../../impresion/usarImpresora";
import { formatoFechaHora, pesos } from "../../lib/formato";
import { useRefrescarRecibos } from "../recibos/comun";

export default function DetalleFactura({ usuario }: { usuario: Usuario }) {
  const { id } = useParams();
  const navegar = useNavigate();
  const refrescar = useRefrescarRecibos();
  const esAdmin = usuario.rol === "ADMIN";
  const impresion = useImprimir();
  const consulta = useQuery({ queryKey: ["facturas", "detalle", id], queryFn: () => api<Factura>(`/facturas/${id}`) });

  const anular = useMutation({
    mutationFn: () => api<void>(`/facturas/${id}`, "DELETE"),
    onSuccess: async () => {
      await refrescar();
      navegar("/facturas", { replace: true });
    },
  });

  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;
  const f = consulta.data;
  const costoTotal = esAdmin ? f.articulos.reduce((s, a) => s + (a.costo_unitario ?? 0) * a.cantidad, 0) : 0;

  function confirmarAnulacion() {
    const partes = ["Se devuelve al inventario lo vendido y la factura se borra."];
    if (f.recibo_id !== null) partes.push(`El recibo #${f.recibo_id} vuelve a «Arreglado» (listo para entregar).`);
    if (confirm(`¿Anular la factura #${f.id}?\n\n${partes.join("\n")}`)) anular.mutate();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">{formatoFechaHora(f.fecha)}</p>
          <h1 className="text-xl font-semibold sm:text-2xl">Factura #{f.id}</h1>
          <p className="text-slate-700">
            <Link to={`/clientes?${new URLSearchParams({ nombre: f.nombre_cliente })}`} className="text-marca hover:underline">
              {f.nombre_cliente}
            </Link>
            {f.cedula_cliente && <span className="text-slate-500"> · CC {f.cedula_cliente}</span>}
          </p>
          {f.usuario_nombre && <p className="text-sm text-slate-500">Atendió {f.usuario_nombre}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Boton variante="secundario" cargando={impresion.imprimiendo} onClick={() => impresion.imprimir((n, ancho) => ticketFactura(f, n, ancho))}>
            <Printer className="size-4" aria-hidden /> Imprimir
          </Boton>
        {esAdmin && (
          <>
            <Link to={`/facturas/${f.id}/editar`} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50">
              <Pencil className="size-4" aria-hidden /> Editar
            </Link>
            <Boton variante="fantasma" className="text-red-700 hover:bg-red-50" cargando={anular.isPending} onClick={confirmarAnulacion}>
              <Ban className="size-4" aria-hidden /> Anular
            </Boton>
          </>
        )}
        </div>
      </div>

      {anular.isError && <Aviso>{anular.error.message}</Aviso>}
      {impresion.error && <Aviso>{impresion.error}</Aviso>}

      {f.recibo_id !== null && (
        <Link to={`/recibos/${f.recibo_id}`} className="rounded-lg bg-marca-suave px-3 py-2 text-sm text-marca hover:underline">
          Cobro del recibo #{f.recibo_id}
          {f.recibo_referencia && ` · ${f.recibo_referencia}`}
        </Link>
      )}

      <Tarjeta className="p-0 sm:p-0">
        <ul className="divide-y divide-slate-200">
          {f.servicio > 0 && (
            <li className="flex items-start justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">Servicio técnico</p>
                {f.descripcion_servicio && <p className="whitespace-pre-line text-sm text-slate-500">{f.descripcion_servicio}</p>}
              </div>
              <p className="font-semibold tabular-nums">{pesos(f.servicio)}</p>
            </li>
          )}
          {f.articulos.map((a) => (
            <li key={a.producto_id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">{a.nombre}</p>
                <p className="text-sm text-slate-500">
                  {a.cantidad} × {pesos(a.precio_unitario)}
                  {a.costo_unitario !== null && a.costo_unitario > 0 && <span className="text-slate-400"> · costo {pesos(a.costo_unitario)}</span>}
                </p>
              </div>
              <p className="font-semibold tabular-nums">{pesos(a.subtotal)}</p>
            </li>
          ))}
        </ul>
        <dl className="ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 border-t border-slate-200 px-4 py-3 text-sm">
          <dt className="text-slate-500">Total</dt>
          <dd className="text-right tabular-nums">{pesos(f.total)}</dd>
          {f.abono_aplicado > 0 && (
            <>
              <dt className="text-slate-500">Abono</dt>
              <dd className="text-right tabular-nums">−{pesos(f.abono_aplicado)}</dd>
            </>
          )}
          <dt className="text-base font-semibold">Pagó</dt>
          <dd className="text-right text-xl font-semibold tabular-nums">{pesos(f.a_pagar)}</dd>
          {esAdmin && costoTotal > 0 && (
            <>
              <dt className="text-slate-500">Ganancia en productos</dt>
              <dd className="text-right tabular-nums text-emerald-700">{pesos(f.total - f.servicio - costoTotal)}</dd>
            </>
          )}
        </dl>
      </Tarjeta>
    </div>
  );
}
