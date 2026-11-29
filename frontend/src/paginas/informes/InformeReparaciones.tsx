import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import { api } from "../../api/cliente";
import type { InformeReparaciones as Datos } from "../../api/tipos";
import { Aviso, Cargando, Metrica } from "../../componentes/ui";
import { pesos } from "../../lib/formato";
import { type Periodo, TablaInforme, porcentaje, qsPeriodo } from "./comun";

function duracion(horas: number | null) {
  if (horas === null) return "—";
  if (horas < 24) return `${horas.toLocaleString("es-CO", { maximumFractionDigits: 1 })} h`;
  return `${(horas / 24).toLocaleString("es-CO", { maximumFractionDigits: 1 })} días`;
}

export default function InformeReparaciones({ periodo }: { periodo: Periodo }) {
  const consulta = useQuery({
    queryKey: ["informes", "reparaciones", periodo],
    queryFn: () => api<Datos>(`/informes/reparaciones?${qsPeriodo(periodo)}`),
    placeholderData: (a) => a,
  });
  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;
  const r = consulta.data;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metrica etiqueta="Equipos recibidos" valor={r.recibidos} />
        <Metrica etiqueta="Arreglados" valor={r.arreglados} />
        <Metrica etiqueta="Entregados" valor={<>{r.entregados} <span className="text-xs font-medium text-slate-500">{r.entregados_sin_cobro} sin cobrar</span></>} />
        <Metrica etiqueta="Cobrado en reparaciones" valor={pesos(r.ingresos)} />
        <Metrica etiqueta="Tiempo promedio de reparación" valor={duracion(r.horas_promedio_reparacion)} />
        <Metrica etiqueta="Listos a tiempo" valor={<>{porcentaje(r.porcentaje_a_tiempo)} <span className="text-xs font-medium text-slate-500">{r.arreglados_a_tiempo} de {r.arreglados}</span></>} />
        <Metrica etiqueta="Hoy: pasados de fecha" valor={<span className={r.pendientes_vencidos ? "text-red-700" : ""}>{r.pendientes_vencidos}</span>} />
        <Metrica etiqueta="Hoy: sin recoger (+30 días)" valor={<span className={r.sin_recoger.length ? "text-amber-700" : ""}>{r.sin_recoger.length}</span>} />
      </div>
      <TablaInforme
        titulo="Equipos arreglados sin recoger"
        descripcion="Listos hace más de 30 días y el cliente no ha vuelto (no depende del periodo). Llámalos."
        archivo="equipos_sin_recoger"
        filas={r.sin_recoger}
        clave={(s) => s.recibo_id}
        vacio="Ningún equipo olvidado."
        columnas={[
          { titulo: "Recibo", valor: (s) => s.recibo_id, mostrar: (s) => <Link to={`/recibos/${s.recibo_id}`} className="text-marca hover:underline">#{s.recibo_id}</Link> },
          { titulo: "Equipo", valor: (s) => s.referencia_celular },
          { titulo: "Cliente", valor: (s) => s.nombre_cliente },
          { titulo: "Teléfono", valor: (s) => s.telefono_cliente, mostrar: (s) => <a href={`tel:${s.telefono_cliente}`} className="text-marca hover:underline">{s.telefono_cliente}</a> },
          { titulo: "Días esperando", valor: (s) => s.dias_desde_arreglado, derecha: true },
          { titulo: "Saldo por cobrar", valor: (s) => s.saldo, mostrar: (s) => pesos(s.saldo), derecha: true },
        ]}
      />
    </div>
  );
}
