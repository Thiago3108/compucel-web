import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { api } from "../../api/cliente";
import type { Factura, ReciboDetalle } from "../../api/tipos";
import LineasVenta, { type LineaVenta, agregarProducto, totalLineas } from "../../componentes/LineasVenta";
import SelectorProductos from "../../componentes/SelectorProductos";
import { AreaTexto, Aviso, Boton, CampoDinero, Cargando, Encabezado, Tarjeta } from "../../componentes/ui";
import { pesos } from "../../lib/formato";
import { useRefrescarRecibos } from "./comun";

/**
 * Cobrar y entregar (reglas de la APK):
 * - Si se usaron repuestos del inventario, se cobran SOLO los repuestos (el repuesto ya es
 *   el cobro); el precio acordado queda como referencia.
 * - Si no hubo repuestos, se cobra el servicio (precio y trabajo del recibo, editables).
 * En ambos casos se descuenta el abono, se crea la factura y el recibo queda entregado.
 */
export default function CobrarRecibo() {
  const { id } = useParams();
  const consulta = useQuery({ queryKey: ["recibo", id], queryFn: () => api<ReciboDetalle>(`/recibos/${id}`) });
  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;
  if (consulta.data.estado === "ENTREGADO") {
    return (
      <Aviso>
        Este equipo ya fue entregado.{" "}
        {consulta.data.factura_id !== null && <Link to={`/facturas/${consulta.data.factura_id}`} className="underline">Ver la factura</Link>}
      </Aviso>
    );
  }
  return <Formulario recibo={consulta.data} />;
}

function Formulario({ recibo }: { recibo: ReciboDetalle }) {
  const navegar = useNavigate();
  const refrescar = useRefrescarRecibos();
  const [lineas, setLineas] = useState<LineaVenta[]>([]);
  const [servicio, setServicio] = useState<number | null>(recibo.precio || null);
  const [trabajo, setTrabajo] = useState(recibo.procedimiento);

  const conRepuestos = lineas.length > 0;
  const total = conRepuestos ? totalLineas(lineas) : (servicio ?? 0);
  const aPagar = Math.max(total - recibo.abono, 0);
  const diferencia = recibo.precio - total;

  const cobrar = useMutation({
    mutationFn: () =>
      api<Factura>(`/recibos/${recibo.id}/cobrar`, "POST", {
        servicio: conRepuestos ? 0 : (servicio ?? 0),
        descripcion_servicio: conRepuestos ? "" : trabajo,
        repuestos: lineas.map((l) => ({ producto_id: l.producto.id, cantidad: l.cantidad, precio_unitario: l.precio })),
      }),
    onSuccess: async (factura) => {
      await refrescar();
      navegar(`/facturas/${factura.id}`, { replace: true });
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    cobrar.mutate();
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <Encabezado titulo="Cobrar y entregar" />
      <Tarjeta>
        <p className="text-sm text-slate-500">Recibo #{recibo.id}</p>
        <p className="font-semibold">{recibo.referencia_celular}</p>
        <p className="text-sm text-slate-600">{recibo.nombre_cliente}</p>
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          {recibo.precio > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5">Acordado {pesos(recibo.precio)}</span>}
          {recibo.abono > 0 && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">Abonó {pesos(recibo.abono)}</span>}
        </div>
      </Tarjeta>

      <Tarjeta className="flex flex-col gap-3">
        <div>
          <h2 className="font-semibold">Repuestos usados</h2>
          <p className="text-sm text-slate-500">Si usaste un repuesto del inventario, agrégalo: se cobra el repuesto y se descuenta del stock.</p>
        </div>
        <SelectorProductos
          alAgregar={(p) => setLineas((l) => agregarProducto(l, p))}
          cantidadEnVenta={(pid) => lineas.find((l) => l.producto.id === pid)?.cantidad ?? 0}
        />
        <LineasVenta lineas={lineas} alCambiar={setLineas} />
        {conRepuestos && recibo.precio > 0 && diferencia !== 0 && (
          <p className="text-sm text-slate-600">
            Se acordó {pesos(recibo.precio)} ({diferencia > 0 ? `${pesos(diferencia)} más` : `${pesos(-diferencia)} menos`} que los repuestos).
          </p>
        )}
      </Tarjeta>

      {!conRepuestos && (
        <Tarjeta className="flex flex-col gap-4">
          <h2 className="font-semibold">Servicio técnico</h2>
          <AreaTexto etiqueta="Trabajo realizado" rows={2} className="min-h-0" maxLength={2000} value={trabajo} onChange={(e) => setTrabajo(e.target.value)} />
          <div className="sm:w-56">
            <CampoDinero etiqueta="Valor del servicio" valor={servicio} alCambiar={setServicio} />
          </div>
        </Tarjeta>
      )}

      <Tarjeta>
        <dl className="ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
          <dt className="text-slate-500">Total</dt>
          <dd className="text-right tabular-nums">{pesos(total)}</dd>
          {recibo.abono > 0 && (
            <>
              <dt className="text-slate-500">Abono</dt>
              <dd className="text-right tabular-nums">−{pesos(recibo.abono)}</dd>
            </>
          )}
          <dt className="text-base font-semibold">A pagar</dt>
          <dd className="text-right text-xl font-semibold tabular-nums">{pesos(aPagar)}</dd>
        </dl>
      </Tarjeta>

      {cobrar.isError && <Aviso>{cobrar.error.message}</Aviso>}
      <div className="flex gap-2">
        <Boton type="submit" cargando={cobrar.isPending} disabled={!conRepuestos && total === 0}>
          Cobrar {pesos(aPagar)} y entregar
        </Boton>
        <Boton type="button" variante="fantasma" onClick={() => navegar(-1)}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
