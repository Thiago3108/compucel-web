import { Archive, ArchiveRestore, ArrowLeftRight, History, Pencil } from "lucide-react";
import { Link } from "react-router";

import type { Producto } from "../../api/tipos";
import { Aviso, Boton } from "../../componentes/ui";
import { pesos } from "../../lib/formato";
import BadgeStock from "./BadgeStock";
import { useArchivar } from "./consultas";

export default function DetalleProducto({
  producto: p,
  esAdmin,
  umbral,
  alMover,
  alEditar,
  alArchivar,
}: {
  producto: Producto;
  esAdmin: boolean;
  umbral: number;
  alMover: () => void;
  alEditar: () => void;
  alArchivar: (p: Producto) => void;
}) {
  const archivar = useArchivar();

  const filas: [string, string][] = [
    ["Precio de venta", pesos(p.precio_venta)],
    ...(p.costo !== null ? ([["Costo", pesos(p.costo)]] as [string, string][]) : []),
    ...(p.costo !== null && p.costo > 0 ? ([["Ganancia por unidad", pesos(p.precio_venta - p.costo)]] as [string, string][]) : []),
    ["Ubicación", p.ubicacion || "—"],
    ["Código de barras", p.codigo_barras ?? "—"],
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-semibold">{p.nombre}</p>
          {!p.activo && <p className="text-sm font-medium text-red-700">Archivado</p>}
          {p.descripcion && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{p.descripcion}</p>}
        </div>
        <BadgeStock stock={p.stock} umbral={umbral} />
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {filas.map(([etiqueta, valor]) => (
          <div key={etiqueta} className="contents">
            <dt className="text-slate-500">{etiqueta}</dt>
            <dd className="font-medium break-all">{valor}</dd>
          </div>
        ))}
      </dl>

      {archivar.isError && <Aviso>{archivar.error.message}</Aviso>}

      <div className="grid grid-cols-2 gap-2">
        {p.activo && (
          <Boton onClick={alMover} className="col-span-2">
            <ArrowLeftRight className="size-4" aria-hidden /> Registrar entrada o salida
          </Boton>
        )}
        <Link
          to={`/movimientos?producto=${p.id}`}
          className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50 ${esAdmin ? "" : "col-span-2"}`}
        >
          <History className="size-4" aria-hidden /> Historial
        </Link>
        {esAdmin && p.activo && (
          <Boton variante="secundario" onClick={alEditar}>
            <Pencil className="size-4" aria-hidden /> Editar
          </Boton>
        )}
        {esAdmin && (
          <Boton
            variante={p.activo ? "fantasma" : "secundario"}
            className={`col-span-2 ${p.activo ? "text-red-700 hover:bg-red-50" : ""}`}
            cargando={archivar.isPending}
            onClick={() => {
              if (p.activo && !confirm(`¿Archivar «${p.nombre}»? Deja de aparecer en el inventario, pero se conserva en facturas e historial.`)) return;
              archivar.mutate({ id: p.id, archivar: p.activo }, { onSuccess: alArchivar });
            }}
          >
            {p.activo ? <Archive className="size-4" aria-hidden /> : <ArchiveRestore className="size-4" aria-hidden />}
            {p.activo ? "Archivar" : "Restaurar"}
          </Boton>
        )}
      </div>
    </div>
  );
}
