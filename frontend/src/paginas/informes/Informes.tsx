import { useSearchParams } from "react-router";

import { Campo, Chip, Encabezado } from "../../componentes/ui";
import { hoyIso } from "../../lib/formato";
import type { Periodo } from "./comun";
import InformeClientes from "./InformeClientes";
import InformeEmpleados from "./InformeEmpleados";
import InformeProductos from "./InformeProductos";
import InformeReparaciones from "./InformeReparaciones";
import InformeVentas from "./InformeVentas";

const PESTANAS = {
  ventas: "Ventas y ganancia",
  productos: "Productos",
  reparaciones: "Reparaciones",
  empleados: "Por empleado",
  clientes: "Mejores clientes",
} as const;
type Pestana = keyof typeof PESTANAS;

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function atajos(): { nombre: string; periodo: Periodo }[] {
  const h = new Date();
  const hace = (dias: number) => iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() - dias));
  const hoy = hoyIso();
  return [
    { nombre: "Hoy", periodo: { desde: hoy, hasta: hoy } },
    { nombre: "7 días", periodo: { desde: hace(6), hasta: hoy } },
    { nombre: "30 días", periodo: { desde: hace(29), hasta: hoy } },
    { nombre: "Este mes", periodo: { desde: iso(new Date(h.getFullYear(), h.getMonth(), 1)), hasta: hoy } },
    {
      nombre: "Mes pasado",
      periodo: { desde: iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), hasta: iso(new Date(h.getFullYear(), h.getMonth(), 0)) },
    },
    { nombre: "Este año", periodo: { desde: iso(new Date(h.getFullYear(), 0, 1)), hasta: hoy } },
  ];
}

/** Informes del negocio (solo admin). Pestaña y periodo viven en la URL. */
export default function Informes() {
  const [params, setParams] = useSearchParams();
  const lista = atajos();
  const porDefecto = lista[2]!.periodo; // 30 días
  const pestana = (params.get("ver") as Pestana | null) ?? "ventas";
  const periodo: Periodo = { desde: params.get("desde") ?? porDefecto.desde, hasta: params.get("hasta") ?? porDefecto.hasta };

  function cambiar(cambios: Record<string, string>) {
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        for (const [k, v] of Object.entries(cambios)) n.set(k, v);
        return n;
      },
      { replace: true },
    );
  }

  const valido = periodo.desde <= periodo.hasta;

  return (
    <>
      <Encabezado titulo="Informes" />
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Informe">
        {(Object.keys(PESTANAS) as Pestana[]).map((p) => (
          <button
            key={p}
            role="tab"
            aria-selected={pestana === p}
            onClick={() => cambiar({ ver: p })}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${pestana === p ? "bg-marca text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}
          >
            {PESTANAS[p]}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-3 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200 lg:flex-row lg:items-end">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Periodo">
          {lista.map((a) => (
            <Chip key={a.nombre} activo={a.periodo.desde === periodo.desde && a.periodo.hasta === periodo.hasta} onClick={() => cambiar(a.periodo as unknown as Record<string, string>)}>
              {a.nombre}
            </Chip>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 lg:ml-auto lg:w-80">
          <Campo etiqueta="Desde" type="date" value={periodo.desde} max={periodo.hasta} onChange={(e) => e.target.value && cambiar({ desde: e.target.value })} />
          <Campo etiqueta="Hasta" type="date" value={periodo.hasta} min={periodo.desde} onChange={(e) => e.target.value && cambiar({ hasta: e.target.value })} />
        </div>
      </div>

      {!valido ? (
        <p className="text-sm text-red-700">«Desde» debe ser anterior a «Hasta».</p>
      ) : pestana === "ventas" ? (
        <InformeVentas periodo={periodo} />
      ) : pestana === "productos" ? (
        <InformeProductos periodo={periodo} />
      ) : pestana === "reparaciones" ? (
        <InformeReparaciones periodo={periodo} />
      ) : pestana === "empleados" ? (
        <InformeEmpleados periodo={periodo} />
      ) : (
        <InformeClientes periodo={periodo} />
      )}
    </>
  );
}
