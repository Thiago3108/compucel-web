import { useMutation, useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, Pencil, Phone, Printer, Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { api } from "../../api/cliente";
import type { ReciboDetalle, Usuario } from "../../api/tipos";
import { Aviso, Boton, Cargando, Tarjeta } from "../../componentes/ui";
import { ticketRecibo } from "../../impresion/ticket";
import { useImprimir } from "../../impresion/usarImpresora";
import { formatoFechaHora, pesos } from "../../lib/formato";
import { ChipEstado, Cuenta, useRefrescarRecibos } from "./comun";

const ESTILO_LINK_BOTON =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors";

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-slate-500">{etiqueta}</dt>
      <dd className="min-w-0 break-words font-medium">{children}</dd>
    </div>
  );
}

export default function DetalleRecibo({ usuario }: { usuario: Usuario }) {
  const { id } = useParams();
  const navegar = useNavigate();
  const refrescar = useRefrescarRecibos();
  const [verClave, setVerClave] = useState(false);
  const impresion = useImprimir();
  const consulta = useQuery({ queryKey: ["recibo", id], queryFn: () => api<ReciboDetalle>(`/recibos/${id}`) });

  const accion = useMutation({
    mutationFn: (ruta: "arreglado" | "entregar-sin-cobro") => api<ReciboDetalle>(`/recibos/${id}/${ruta}`, "POST"),
    onSuccess: refrescar,
  });
  const eliminar = useMutation({
    mutationFn: () => api<void>(`/recibos/${id}`, "DELETE"),
    onSuccess: async () => {
      await refrescar();
      navegar("/recibos", { replace: true });
    },
  });

  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;
  const r = consulta.data;
  const pendiente = r.estado !== "ENTREGADO";
  const error = accion.error ?? eliminar.error;

  return (
    <div className="flex flex-col gap-4 pb-28 md:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-500">Recibo #{r.id}</p>
          <h1 className="text-xl font-semibold sm:text-2xl">{r.referencia_celular}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <ChipEstado estado={r.estado} />
            {pendiente && <Cuenta fecha={r.fecha_entrega_estimada} grande />}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Boton variante="secundario" cargando={impresion.imprimiendo} onClick={() => impresion.imprimir((n, ancho) => ticketRecibo(r, n, ancho))}>
            <Printer className="size-4" aria-hidden /> Imprimir
          </Boton>
          {pendiente && (
            <Link to={`/recibos/${r.id}/editar`} className={`${ESTILO_LINK_BOTON} bg-white text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50`}>
              <Pencil className="size-4" aria-hidden /> Editar
            </Link>
          )}
          {usuario.rol === "ADMIN" && r.factura_id === null && (
            <Boton
              variante="fantasma"
              className="text-red-700 hover:bg-red-50"
              cargando={eliminar.isPending}
              onClick={() => confirm(`¿Eliminar el recibo #${r.id} de ${r.nombre_cliente} (${r.referencia_celular})? No se puede deshacer.`) && eliminar.mutate()}
            >
              <Trash2 className="size-4" aria-hidden /> Eliminar
            </Boton>
          )}
        </div>
      </div>

      {error && <Aviso>{error.message}</Aviso>}
      {impresion.error && <Aviso>{impresion.error}</Aviso>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta>
          <h2 className="mb-3 font-semibold">Cliente</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <Dato etiqueta="Nombre">
              <Link to={`/clientes?${new URLSearchParams({ nombre: r.nombre_cliente })}`} className="text-marca hover:underline">
                {r.nombre_cliente}
              </Link>
            </Dato>
            <Dato etiqueta="Teléfono">
              <a href={`tel:${r.telefono_cliente}`} className="inline-flex items-center gap-1 text-marca hover:underline">
                <Phone className="size-3.5" aria-hidden />
                {r.telefono_cliente}
              </a>
            </Dato>
            {r.cedula_cliente && <Dato etiqueta="Cédula">{r.cedula_cliente}</Dato>}
          </dl>
        </Tarjeta>
        <Tarjeta>
          <h2 className="mb-3 font-semibold">Reparación</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <Dato etiqueta="Procedimiento">
              <span className="whitespace-pre-line">{r.procedimiento}</span>
            </Dato>
            {r.clave_dispositivo && (
              <Dato etiqueta="Clave">
                <span className="inline-flex items-center gap-2">
                  <span className="font-mono">{verClave ? r.clave_dispositivo : "••••••"}</span>
                  <button type="button" onClick={() => setVerClave((v) => !v)} className="rounded p-0.5 text-slate-500 hover:bg-slate-100" aria-label={verClave ? "Ocultar clave" : "Ver clave"}>
                    {verClave ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </span>
              </Dato>
            )}
            <Dato etiqueta="Precio acordado">{r.precio > 0 ? pesos(r.precio) : "—"}</Dato>
            <Dato etiqueta="Abono">{r.abono > 0 ? pesos(r.abono) : "—"}</Dato>
          </dl>
        </Tarjeta>
        <Tarjeta className="lg:col-span-2">
          <h2 className="mb-3 font-semibold">Fechas</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <Dato etiqueta="Llegó">
              {formatoFechaHora(r.fecha_registro)}
              {r.usuario_nombre && <span className="font-normal text-slate-500"> · lo recibió {r.usuario_nombre}</span>}
            </Dato>
            <Dato etiqueta="Entrega prometida">{formatoFechaHora(r.fecha_entrega_estimada)}</Dato>
            {r.fecha_arreglado && <Dato etiqueta="Arreglado">{formatoFechaHora(r.fecha_arreglado)}</Dato>}
            {r.fecha_entrega_real && <Dato etiqueta="Entregado">{formatoFechaHora(r.fecha_entrega_real)}</Dato>}
          </dl>
        </Tarjeta>
        {r.hermanos.length > 0 && (
          <Tarjeta className="lg:col-span-2">
            <h2 className="mb-2 font-semibold">Llegó junto con</h2>
            <ul className="flex flex-col gap-1">
              {r.hermanos.map((h) => (
                <li key={h.id}>
                  <Link to={`/recibos/${h.id}`} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                    <span className="text-sm">
                      <span className="text-slate-400">#{h.id}</span> {h.referencia_celular}
                    </span>
                    <ChipEstado estado={h.estado} />
                  </Link>
                </li>
              ))}
            </ul>
          </Tarjeta>
        )}
      </div>

      {/* Acciones del estado: fijas abajo en el celular, como en la APK. */}
      <div className="zona-segura-abajo fixed inset-x-0 bottom-[calc(57px+env(safe-area-inset-bottom))] z-10 border-t border-slate-200 bg-white p-3 shadow-[0_-4px_12px_rgb(0_0_0/0.05)] md:static md:rounded-xl md:border-0 md:p-4 md:shadow-sm md:ring-1 md:ring-slate-200">
        <div className="mx-auto flex max-w-5xl flex-wrap gap-2">
          {r.estado === "SIN_ARREGLAR" && (
            <Boton className="flex-1" cargando={accion.isPending && accion.variables === "arreglado"} onClick={() => accion.mutate("arreglado")}>
              Marcar como arreglado
            </Boton>
          )}
          {pendiente && (
            <Link
              to={`/recibos/${r.id}/cobrar`}
              className={`${ESTILO_LINK_BOTON} flex-1 ${r.estado === "ARREGLADO" ? "bg-marca text-white hover:bg-marca-oscuro" : "bg-white text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50"}`}
            >
              Cobrar y entregar
            </Link>
          )}
          {pendiente && (
            <Boton
              variante="fantasma"
              className="w-full sm:w-auto"
              cargando={accion.isPending && accion.variables === "entregar-sin-cobro"}
              onClick={() =>
                confirm("¿Entregar sin cobrar? El equipo quedará entregado sin factura (por ejemplo, una garantía o un equipo sin arreglo).") &&
                accion.mutate("entregar-sin-cobro")
              }
            >
              Entregar sin cobrar
            </Boton>
          )}
          {!pendiente &&
            (r.factura_id !== null ? (
              <div className="flex w-full flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600">Cobrado con la factura #{r.factura_id}.</p>
                <Link to={`/facturas/${r.factura_id}`} className={`${ESTILO_LINK_BOTON} bg-marca text-white hover:bg-marca-oscuro`}>
                  Ver factura
                </Link>
              </div>
            ) : (
              <p className="text-sm text-slate-600">Este equipo ya fue entregado (sin factura).</p>
            ))}
        </div>
      </div>
    </div>
  );
}
