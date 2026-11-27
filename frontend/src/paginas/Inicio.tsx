import { Package, Receipt, Settings, Users, Wrench } from "lucide-react";
import { Link } from "react-router";

import type { Usuario } from "../api/tipos";
import { Encabezado, Tarjeta } from "../componentes/ui";

function saludo() {
  const hora = new Date().getHours();
  if (hora < 12) return "Buenos días";
  if (hora < 19) return "Buenas tardes";
  return "Buenas noches";
}

export default function Inicio({ usuario }: { usuario: Usuario }) {
  const accesos = [
    { ruta: "/recibos", texto: "Recibos", detalle: "Equipos en reparación", icono: Wrench },
    { ruta: "/facturas", texto: "Facturas", detalle: "Ventas y cobros", icono: Receipt },
    { ruta: "/inventario", texto: "Inventario", detalle: "Productos y stock", icono: Package },
    ...(usuario.rol === "ADMIN"
      ? [
          { ruta: "/usuarios", texto: "Usuarios", detalle: "Empleados y permisos", icono: Users },
          { ruta: "/ajustes", texto: "Ajustes", detalle: "Datos del negocio", icono: Settings },
        ]
      : []),
  ];

  return (
    <>
      <Encabezado
        titulo={`${saludo()}, ${usuario.nombre.split(" ")[0]}`}
        descripcion="El resumen del día (ingresos, recibos pendientes, stock bajo) llega en la Fase 4."
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {accesos.map(({ ruta, texto, detalle, icono: Icono }) => (
          <Link key={ruta} to={ruta} className="rounded-xl focus-visible:outline-2 focus-visible:outline-marca">
            <Tarjeta className="h-full transition-shadow hover:shadow-md">
              <Icono className="mb-3 size-7 text-marca" aria-hidden />
              <p className="font-medium">{texto}</p>
              <p className="text-sm text-slate-500">{detalle}</p>
            </Tarjeta>
          </Link>
        ))}
      </div>
    </>
  );
}
