import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";

import { api } from "../../api/cliente";
import type { InformeEstancados, ProductoVendido } from "../../api/tipos";
import { Aviso, Cargando, Chip, Metrica } from "../../componentes/ui";
import { formatoFecha, pesos } from "../../lib/formato";
import { type Periodo, TablaInforme, qsPeriodo } from "./comun";

type Orden = "unidades" | "ingresos" | "ganancia";

export default function InformeProductos({ periodo }: { periodo: Periodo }) {
  const [orden, setOrden] = useState<Orden>("unidades");
  const [dias, setDias] = useState(60);
  const vendidos = useQuery({
    queryKey: ["informes", "productos", periodo, orden],
    queryFn: () => api<ProductoVendido[]>(`/informes/productos?${qsPeriodo(periodo, { orden })}`),
    placeholderData: (a) => a,
  });
  const quietos = useQuery({
    queryKey: ["informes", "estancados", dias],
    queryFn: () => api<InformeEstancados>(`/informes/estancados?dias=${dias}`),
    placeholderData: (a) => a,
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Ordenar más vendidos por">
        <span className="text-sm text-slate-500">Más vendidos por:</span>
        <Chip activo={orden === "unidades"} onClick={() => setOrden("unidades")}>Unidades</Chip>
        <Chip activo={orden === "ingresos"} onClick={() => setOrden("ingresos")}>Ingresos</Chip>
        <Chip activo={orden === "ganancia"} onClick={() => setOrden("ganancia")}>Ganancia</Chip>
      </div>
      {vendidos.isPending ? (
        <Cargando />
      ) : vendidos.isError ? (
        <Aviso>{vendidos.error.message}</Aviso>
      ) : (
        <TablaInforme
          titulo="Productos más vendidos"
          descripcion="Incluye los repuestos cobrados en reparaciones."
          archivo={`mas_vendidos_${orden}_${periodo.desde}_${periodo.hasta}`}
          filas={vendidos.data}
          clave={(p) => p.producto_id}
          vacio="No se vendió ningún producto en el periodo."
          columnas={[
            { titulo: "#", valor: (p) => vendidos.data.indexOf(p) + 1 },
            { titulo: "Producto", valor: (p) => p.nombre, mostrar: (p) => <>{p.nombre}{!p.activo && <span className="ml-1 text-xs text-slate-400">(archivado)</span>}</> },
            { titulo: "Unidades", valor: (p) => p.unidades, derecha: true },
            { titulo: "Ingresos", valor: (p) => p.ingresos, mostrar: (p) => pesos(p.ingresos), derecha: true },
            { titulo: "Ganancia", valor: (p) => p.ganancia, mostrar: (p) => pesos(p.ganancia), derecha: true },
            { titulo: "Stock hoy", valor: (p) => p.stock_actual, derecha: true },
          ]}
        />
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Días sin salidas">
        <span className="text-sm text-slate-500">Estancados: sin salidas en</span>
        {[30, 60, 90].map((d) => (
          <Chip key={d} activo={dias === d} onClick={() => setDias(d)}>
            {d} días
          </Chip>
        ))}
      </div>
      {quietos.isPending ? (
        <Cargando />
      ) : quietos.isError ? (
        <Aviso>{quietos.error.message}</Aviso>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:max-w-md">
            <Metrica etiqueta="Productos estancados" valor={quietos.data.productos.length} />
            <Metrica etiqueta="Plata quieta (a costo)" valor={pesos(quietos.data.valor_inmovilizado)} />
          </div>
          <TablaInforme
            titulo="Productos estancados"
            descripcion={`Con stock y sin ninguna venta ni uso en los últimos ${dias} días (no depende del periodo de arriba). Los más caros de tener quietos primero.`}
            archivo={`estancados_${dias}_dias`}
            filas={quietos.data.productos}
            clave={(p) => p.producto_id}
            vacio="Ningún producto estancado. ¡Todo rota!"
            columnas={[
              { titulo: "Producto", valor: (p) => p.nombre, mostrar: (p) => <Link to={`/movimientos?producto=${p.producto_id}`} className="text-marca hover:underline">{p.nombre}</Link> },
              { titulo: "Ubicación", valor: (p) => p.ubicacion },
              { titulo: "Stock", valor: (p) => p.stock, derecha: true },
              { titulo: "Costo c/u", valor: (p) => p.costo, mostrar: (p) => pesos(p.costo), derecha: true },
              { titulo: "Plata quieta", valor: (p) => p.valor_inmovilizado, mostrar: (p) => pesos(p.valor_inmovilizado), derecha: true },
              {
                titulo: "Última salida",
                valor: (p) => (p.ultima_salida ? p.ultima_salida.slice(0, 10) : "Nunca"),
                mostrar: (p) => (p.ultima_salida ? `${formatoFecha(p.ultima_salida)} (hace ${p.dias_sin_salida} días)` : "Nunca"),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
