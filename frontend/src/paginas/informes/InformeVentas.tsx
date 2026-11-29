import { useQuery } from "@tanstack/react-query";
import { TrendingDown, TrendingUp } from "lucide-react";

import { api } from "../../api/cliente";
import type { InformeVentas as Datos } from "../../api/tipos";
import GraficoBarras from "../../componentes/GraficoBarras";
import { Aviso, Cargando, Metrica, Tarjeta } from "../../componentes/ui";
import { pesos } from "../../lib/formato";
import { type Periodo, TablaInforme, porcentaje, qsPeriodo } from "./comun";

function fechaLocal(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a!, m! - 1, d!);
}

const CORTA = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" });
const MES = new Intl.DateTimeFormat("es-CO", { month: "short", year: "2-digit" });
const LARGA = new Intl.DateTimeFormat("es-CO", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

function nombrePeriodo(iso: string, agrupacion: Datos["agrupacion"], largo = false) {
  const d = fechaLocal(iso);
  if (agrupacion === "mes") return MES.format(d);
  if (agrupacion === "semana") return `${largo ? "Semana del " : ""}${CORTA.format(d)}`;
  return largo ? LARGA.format(d) : CORTA.format(d);
}

export default function InformeVentas({ periodo }: { periodo: Periodo }) {
  const consulta = useQuery({
    queryKey: ["informes", "ventas", periodo],
    queryFn: () => api<Datos>(`/informes/ventas?${qsPeriodo(periodo)}`),
    placeholderData: (a) => a,
  });
  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;
  const { resumen: r, serie, agrupacion, total_periodo_anterior: anterior } = consulta.data;
  const variacion = anterior > 0 ? (r.total - anterior) / anterior : null;
  const unidad = { dia: "Día", semana: "Semana", mes: "Mes" }[agrupacion];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metrica
          etiqueta="Vendido"
          valor={
            <span className="flex flex-wrap items-baseline gap-x-2">
              {pesos(r.total)}
              {variacion !== null && (
                <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${variacion >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                  {variacion >= 0 ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}
                  {variacion >= 0 ? "+" : ""}
                  {porcentaje(variacion)} vs. periodo anterior
                </span>
              )}
            </span>
          }
        />
        <Metrica etiqueta="Ganancia" valor={<>{pesos(r.ganancia)} <span className="text-xs font-medium text-slate-500">margen {porcentaje(r.margen)}</span></>} />
        <Metrica etiqueta="Facturas" valor={r.facturas} />
        <Metrica etiqueta="Ticket promedio" valor={pesos(r.ticket_promedio)} />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Metrica etiqueta="En productos y repuestos" valor={pesos(r.productos)} />
        <Metrica etiqueta="En servicio técnico" valor={pesos(r.servicios)} />
        <Metrica etiqueta="Costo de lo vendido" valor={pesos(r.costo)} />
      </div>
      {r.lineas_sin_costo > 0 && (
        <Aviso tipo="advertencia">
          {r.lineas_sin_costo} producto(s) vendido(s) no tenían costo registrado: la ganancia real es menor. Ponle el costo a esos productos en Inventario.
        </Aviso>
      )}

      <Tarjeta>
        <h2 className="mb-3 font-semibold">Ventas por {unidad.toLowerCase()}</h2>
        <GraficoBarras
          titulo={`Ventas por ${unidad.toLowerCase()}`}
          barras={serie.map((p) => ({
            clave: p.periodo,
            etiqueta: nombrePeriodo(p.periodo, agrupacion),
            valor: p.total,
            detalle: [nombrePeriodo(p.periodo, agrupacion, true), pesos(p.total), `Ganancia ${pesos(p.ganancia)}`, `${p.facturas} factura(s)`],
          }))}
        />
      </Tarjeta>

      <TablaInforme
        titulo={`Detalle por ${unidad.toLowerCase()}`}
        descripcion="Solo los periodos con ventas; el más reciente primero."
        archivo={`ventas_${periodo.desde}_${periodo.hasta}`}
        filas={serie.filter((p) => p.facturas > 0).reverse()}
        clave={(p) => p.periodo}
        vacio="Sin ventas en el periodo."
        columnas={[
          { titulo: unidad, valor: (p) => p.periodo, mostrar: (p) => nombrePeriodo(p.periodo, agrupacion, true) },
          { titulo: "Facturas", valor: (p) => p.facturas, derecha: true },
          { titulo: "Vendido", valor: (p) => p.total, mostrar: (p) => pesos(p.total), derecha: true },
          { titulo: "Ganancia", valor: (p) => p.ganancia, mostrar: (p) => pesos(p.ganancia), derecha: true },
        ]}
      />
    </div>
  );
}
