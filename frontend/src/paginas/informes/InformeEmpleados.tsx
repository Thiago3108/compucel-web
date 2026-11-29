import { useQuery } from "@tanstack/react-query";

import { api } from "../../api/cliente";
import type { EmpleadoInforme } from "../../api/tipos";
import { Aviso, Cargando } from "../../componentes/ui";
import { pesos } from "../../lib/formato";
import { type Periodo, TablaInforme, qsPeriodo } from "./comun";

export default function InformeEmpleados({ periodo }: { periodo: Periodo }) {
  const consulta = useQuery({
    queryKey: ["informes", "empleados", periodo],
    queryFn: () => api<EmpleadoInforme[]>(`/informes/empleados?${qsPeriodo(periodo)}`),
    placeholderData: (a) => a,
  });
  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;

  return (
    <TablaInforme
      titulo="Por empleado"
      descripcion="Facturas que hizo cada usuario (ventas y cobros de recibos) y equipos que recibió."
      archivo={`empleados_${periodo.desde}_${periodo.hasta}`}
      filas={consulta.data}
      clave={(e) => e.usuario_id}
      vacio="No hay usuarios."
      columnas={[
        { titulo: "Usuario", valor: (e) => e.nombre, mostrar: (e) => <>{e.nombre}{!e.activo && <span className="ml-1 text-xs text-slate-400">(inactivo)</span>}</> },
        { titulo: "Facturas", valor: (e) => e.facturas, derecha: true },
        { titulo: "Vendido", valor: (e) => e.vendido, mostrar: (e) => pesos(e.vendido), derecha: true },
        { titulo: "Ganancia", valor: (e) => e.ganancia, mostrar: (e) => pesos(e.ganancia), derecha: true },
        { titulo: "Equipos recibidos", valor: (e) => e.recibos_recibidos, derecha: true },
      ]}
    />
  );
}
