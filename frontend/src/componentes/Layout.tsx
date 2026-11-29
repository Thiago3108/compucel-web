import {
  ArrowLeftRight,
  ChartColumn,
  CircleUser,
  Ellipsis,
  House,
  type LucideIcon,
  LogOut,
  Package,
  Printer,
  Receipt,
  Settings,
  Truck,
  Users,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";

import type { Usuario } from "../api/tipos";
import { useLogout } from "../auth/sesion";

interface Seccion {
  ruta: string;
  texto: string;
  icono: LucideIcon;
  soloAdmin?: boolean;
  /** Aparece en la barra inferior del celular (el resto va en "Más"). */
  principal?: boolean;
}

const SECCIONES: Seccion[] = [
  { ruta: "/", texto: "Inicio", icono: House, principal: true },
  { ruta: "/recibos", texto: "Recibos", icono: Wrench, principal: true },
  { ruta: "/facturas", texto: "Facturas", icono: Receipt, principal: true },
  { ruta: "/inventario", texto: "Inventario", icono: Package, principal: true },
  { ruta: "/pedidos", texto: "Pedidos", icono: Truck, soloAdmin: true },
  { ruta: "/informes", texto: "Informes", icono: ChartColumn, soloAdmin: true },
  { ruta: "/movimientos", texto: "Movimientos", icono: ArrowLeftRight },
  { ruta: "/usuarios", texto: "Usuarios", icono: Users, soloAdmin: true },
  { ruta: "/ajustes", texto: "Ajustes", icono: Settings, soloAdmin: true },
  { ruta: "/impresora", texto: "Impresora", icono: Printer },
  { ruta: "/mi-cuenta", texto: "Mi cuenta", icono: CircleUser },
];

function claseEnlace({ isActive }: { isActive: boolean }) {
  return `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? "bg-marca-suave text-marca" : "text-slate-700 hover:bg-slate-100"
  }`;
}

export default function Layout({ usuario, negocio }: { usuario: Usuario; negocio: string }) {
  const logout = useLogout();
  const [masAbierto, setMasAbierto] = useState(false);
  const { pathname } = useLocation();
  const visibles = SECCIONES.filter((s) => !s.soloAdmin || usuario.rol === "ADMIN");
  const principales = visibles.filter((s) => s.principal);
  const secundarias = visibles.filter((s) => !s.principal);
  const enSecundaria = secundarias.some((s) => pathname.startsWith(s.ruta));

  return (
    <div className="flex h-full">
      {/* Menú lateral: PC y tablet */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex items-center gap-2 px-5 py-4">
          <img src="/icono.svg" alt="" className="size-8" />
          <span className="truncate font-semibold">{negocio}</span>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3" aria-label="Secciones">
          {visibles.map(({ ruta, texto, icono: Icono }) => (
            <NavLink key={ruta} to={ruta} end={ruta === "/"} className={claseEnlace}>
              <Icono className="size-5" aria-hidden />
              {texto}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-3">
          <p className="truncate px-3 text-sm font-medium">{usuario.nombre}</p>
          <p className="px-3 text-xs text-slate-500">{usuario.rol === "ADMIN" ? "Administrador" : "Empleado"}</p>
          <button
            type="button"
            onClick={() => logout.mutate()}
            className="mt-2 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="size-5" aria-hidden />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barra superior: celular */}
        <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <img src="/icono.svg" alt="" className="size-7" />
          <span className="truncate font-semibold">{negocio}</span>
        </header>

        <main className="flex-1 overflow-y-auto p-4 pb-24 sm:p-6 md:pb-6">
          <div className="mx-auto max-w-5xl">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Barra inferior: celular */}
      <nav
        className="zona-segura-abajo fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-slate-200 bg-white md:hidden"
        aria-label="Secciones"
      >
        {principales.map(({ ruta, texto, icono: Icono }) => (
          <NavLink
            key={ruta}
            to={ruta}
            end={ruta === "/"}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 py-2 text-[11px] ${isActive ? "text-marca" : "text-slate-500"}`
            }
          >
            <Icono className="size-6" aria-hidden />
            {texto}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setMasAbierto((v) => !v)}
          aria-expanded={masAbierto}
          className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${enSecundaria || masAbierto ? "text-marca" : "text-slate-500"}`}
        >
          <Ellipsis className="size-6" aria-hidden />
          Más
        </button>
      </nav>

      {/* Menú "Más" del celular */}
      {masAbierto && (
        <div className="fixed inset-0 z-20 md:hidden" onClick={() => setMasAbierto(false)}>
          <div className="absolute inset-0 bg-slate-900/30" />
          <div
            className="zona-segura-abajo absolute inset-x-0 bottom-0 rounded-t-2xl bg-white p-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="px-3 pb-2 pt-1 text-sm text-slate-500">
              {usuario.nombre} · {usuario.rol === "ADMIN" ? "Administrador" : "Empleado"}
            </p>
            {secundarias.map(({ ruta, texto, icono: Icono }) => (
              <NavLink key={ruta} to={ruta} className={claseEnlace} onClick={() => setMasAbierto(false)}>
                <Icono className="size-5" aria-hidden />
                {texto}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => logout.mutate()}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
            >
              <LogOut className="size-5" aria-hidden />
              Cerrar sesión
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
