import { type UseMutationResult, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Plus, Receipt, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { api } from "../api/cliente";
import type { Inicio as DatosInicio, Usuario } from "../api/tipos";
import { Aviso, Boton, Cargando, Encabezado, Tarjeta } from "../componentes/ui";
import { formatoFecha, pesos } from "../lib/formato";
import GraficoIngresos from "./inicio/GraficoIngresos";
import BadgeStock from "./inventario/BadgeStock";

function saludo() {
  const hora = new Date().getHours();
  if (hora < 12) return "Buenos días";
  if (hora < 19) return "Buenas tardes";
  return "Buenas noches";
}

function Contador({ valor, etiqueta, a, alerta = false }: { valor: number; etiqueta: string; a: string; alerta?: boolean }) {
  return (
    <Link to={a} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-marca">
      <p className="text-xs font-medium text-slate-500">{etiqueta}</p>
      <p className={`mt-1 flex items-center gap-1 text-2xl font-semibold tabular-nums ${alerta && valor > 0 ? "text-red-700" : ""}`}>
        {alerta && valor > 0 && <AlertTriangle className="size-5" aria-label="Atención" />}
        {valor}
      </p>
    </Link>
  );
}

function Seccion({ titulo, accion, children }: { titulo: string; accion?: ReactNode; children: ReactNode }) {
  return (
    <Tarjeta>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{titulo}</h2>
        {accion}
      </div>
      {children}
    </Tarjeta>
  );
}

const ENLACE = "text-sm font-medium text-marca hover:underline";

export default function Inicio({ usuario }: { usuario: Usuario }) {
  const qc = useQueryClient();
  const consulta = useQuery({ queryKey: ["inicio"], queryFn: () => api<DatosInicio>("/inicio"), refetchInterval: 60_000 });
  const pedir = useMutation({
    mutationFn: (p: { id: number; nombre: string }) => api("/pedidos/lista", "POST", { nombre: p.nombre, producto_id: p.id, cantidad: 1 }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["inicio"] }), qc.invalidateQueries({ queryKey: ["pedidos"] })]),
  });

  return (
    <>
      <Encabezado
        titulo={`${saludo()}, ${usuario.nombre.split(" ")[0]}`}
        accion={
          <div className="flex gap-2">
            <Link to="/recibos/nuevo" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-marca px-4 py-2 text-sm font-medium text-white hover:bg-marca-oscuro">
              <Wrench className="size-4" aria-hidden /> Nuevo recibo
            </Link>
            <Link to="/facturas/nueva" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50">
              <Receipt className="size-4" aria-hidden /> Nueva factura
            </Link>
          </div>
        }
      />
      {consulta.isPending && <Cargando />}
      {consulta.isError && <Aviso>{consulta.error.message}</Aviso>}
      {consulta.data && <Panel datos={consulta.data} pedir={pedir} />}
    </>
  );
}

function Panel({ datos, pedir }: { datos: DatosInicio; pedir: UseMutationResult<unknown, Error, { id: number; nombre: string }> }) {
  const r = datos.reparaciones;
  return (
    <div className="flex flex-col gap-4">
      {datos.ingresos && (
        <Seccion titulo="Ingresos" accion={<Link to="/facturas" className={ENLACE}>Ver facturas</Link>}>
          <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-end">
            <div>
              <p className="text-xs font-medium text-slate-500">Hoy</p>
              <p className="text-3xl font-semibold tabular-nums">{pesos(datos.ingresos.hoy)}</p>
              <p className="text-sm text-slate-500">Últimos 7 días: {pesos(datos.ingresos.semana)}</p>
            </div>
            <GraficoIngresos dias={datos.ingresos.por_dia} />
          </div>
        </Seccion>
      )}

      <section aria-label="Reparaciones">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Contador valor={r.sin_arreglar} etiqueta="Sin arreglar" a="/recibos" />
          <Contador valor={r.arreglados} etiqueta="Listos para entregar" a="/recibos?estado=ARREGLADO" />
          <Contador valor={r.vencidos} etiqueta="Pasados de fecha" a="/recibos" alerta />
          <Contador valor={r.terminados_hoy} etiqueta="Arreglados hoy" a="/recibos?estado=TODOS" />
          <Contador valor={r.entregados_hoy} etiqueta="Entregados hoy" a="/recibos?estado=ENTREGADO" />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Seccion
          titulo={`Stock bajo (≤ ${datos.umbral_stock_bajo})`}
          accion={datos.stock_bajo_total > 0 && <Link to="/inventario?filtro=stock_bajo" className={ENLACE}>Ver los {datos.stock_bajo_total}</Link>}
        >
          {datos.stock_bajo.length === 0 ? (
            <p className="text-sm text-slate-500">Todo el inventario está por encima del mínimo.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-slate-100">
              {pedir.isError && <Aviso>{pedir.error.message}</Aviso>}
              {datos.stock_bajo.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <BadgeStock stock={p.stock} umbral={datos.umbral_stock_bajo} />
                  <span className="min-w-0 flex-1 truncate text-sm">{p.nombre}</span>
                  {p.en_pedido === true && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">En pedido</span>}
                  {p.en_pedido === false && (
                    <Boton variante="fantasma" className="min-h-8 py-1" cargando={pedir.isPending && pedir.variables?.id === p.id} onClick={() => pedir.mutate(p)}>
                      <Plus className="size-4" aria-hidden /> Pedir
                    </Boton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Seccion>

        {datos.por_pedir !== null && datos.ultimos_pedidos && (
          <Seccion titulo="Pedidos" accion={<Link to="/pedidos" className={ENLACE}>Abrir</Link>}>
            <p className="text-sm">
              {datos.por_pedir === 0 ? "No hay nada en la lista por pedir." : <><strong>{datos.por_pedir}</strong> producto(s) en la lista por pedir.</>}
            </p>
            {datos.ultimos_pedidos.length > 0 && (
              <>
                <p className="mb-1 mt-3 text-xs font-medium text-slate-500">Últimas recepciones</p>
                <ul className="text-sm">
                  {datos.ultimos_pedidos.map((p) => (
                    <li key={p.id} className="flex justify-between gap-2 py-1">
                      <span className="truncate">
                        {formatoFecha(p.fecha)} · {p.proveedor || "Sin proveedor"}
                      </span>
                      <span className="tabular-nums text-slate-600">{pesos(p.total)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Seccion>
        )}
      </div>
    </div>
  );
}
