import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import { api } from "../../api/cliente";
import type { ClienteTop } from "../../api/tipos";
import { Aviso, Cargando } from "../../componentes/ui";
import { formatoFecha, pesos } from "../../lib/formato";
import { type Periodo, TablaInforme, qsPeriodo } from "./comun";

export default function InformeClientes({ periodo }: { periodo: Periodo }) {
  const consulta = useQuery({
    queryKey: ["informes", "clientes", periodo],
    queryFn: () => api<ClienteTop[]>(`/informes/clientes?${qsPeriodo(periodo)}`),
    placeholderData: (a) => a,
  });
  if (consulta.isPending) return <Cargando />;
  if (consulta.isError) return <Aviso>{consulta.error.message}</Aviso>;

  return (
    <TablaInforme
      titulo="Mejores clientes"
      descripcion="Los que más compraron en el periodo; luego, los que más equipos trajeron. Hasta 50."
      archivo={`clientes_${periodo.desde}_${periodo.hasta}`}
      filas={consulta.data}
      clave={(c) => c.nombre.toLowerCase()}
      vacio="Sin clientes en el periodo."
      columnas={[
        { titulo: "#", valor: (c) => consulta.data.indexOf(c) + 1 },
        {
          titulo: "Cliente",
          valor: (c) => c.nombre,
          mostrar: (c) => <Link to={`/clientes?${new URLSearchParams({ nombre: c.nombre })}`} className="text-marca hover:underline">{c.nombre}</Link>,
        },
        { titulo: "Teléfono", valor: (c) => c.telefono },
        { titulo: "Compras", valor: (c) => c.compras, derecha: true },
        { titulo: "Total comprado", valor: (c) => c.total, mostrar: (c) => pesos(c.total), derecha: true },
        { titulo: "Equipos traídos", valor: (c) => c.equipos, derecha: true },
        { titulo: "Última visita", valor: (c) => c.ultima_visita.slice(0, 10), mostrar: (c) => formatoFecha(c.ultima_visita) },
      ]}
    />
  );
}
