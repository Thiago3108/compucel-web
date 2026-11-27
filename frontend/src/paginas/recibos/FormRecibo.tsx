import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useNavigate, useParams } from "react-router";

import { api } from "../../api/cliente";
import type { Recibo, ReciboDetalle } from "../../api/tipos";
import CampoCliente from "../../componentes/CampoCliente";
import { AreaTexto, Aviso, Boton, Campo, CampoDinero, Cargando, Chip, Encabezado, Tarjeta } from "../../componentes/ui";
import { aDatetimeLocal } from "../../lib/formato";
import { useRefrescarRecibos } from "./comun";

interface Equipo {
  referencia: string;
  procedimiento: string;
  clave: string;
  precio: number | null;
  abono: number | null;
}

const EQUIPO_VACIO: Equipo = { referencia: "", procedimiento: "", clave: "", precio: null, abono: null };

// Tiempos de entrega con un toque (como en la APK); por defecto 1 día.
const TIEMPOS: { etiqueta: string; horas: number }[] = [
  { etiqueta: "2 horas", horas: 2 },
  { etiqueta: "1 día", horas: 24 },
  { etiqueta: "2 días", horas: 48 },
  { etiqueta: "3 días", horas: 72 },
  { etiqueta: "1 semana", horas: 168 },
];

function enHoras(horas: number): string {
  return aDatetimeLocal(new Date(Date.now() + horas * 3_600_000));
}

/** Nuevo recibo (uno o varios equipos) o edición de uno existente (/recibos/:id/editar). */
export default function FormRecibo() {
  const { id } = useParams();
  const existente = useQuery({
    queryKey: ["recibo", id],
    queryFn: () => api<ReciboDetalle>(`/recibos/${id}`),
    enabled: id !== undefined,
  });
  if (id === undefined) return <Formulario />;
  if (existente.isPending) return <Cargando />;
  if (existente.isError) return <Aviso>{existente.error.message}</Aviso>;
  if (existente.data.estado === "ENTREGADO") return <Aviso>Este equipo ya fue entregado: no se puede editar.</Aviso>;
  return <Formulario recibo={existente.data} />;
}

function Formulario({ recibo }: { recibo?: Recibo }) {
  const navegar = useNavigate();
  const refrescar = useRefrescarRecibos();
  const esNuevo = recibo === undefined;
  const [nombre, setNombre] = useState(recibo?.nombre_cliente ?? "");
  const [telefono, setTelefono] = useState(recibo?.telefono_cliente ?? "");
  const [cedula, setCedula] = useState(recibo?.cedula_cliente ?? "");
  const [equipos, setEquipos] = useState<Equipo[]>(
    recibo
      ? [{ referencia: recibo.referencia_celular, procedimiento: recibo.procedimiento, clave: recibo.clave_dispositivo ?? "", precio: recibo.precio || null, abono: recibo.abono || null }]
      : [EQUIPO_VACIO],
  );
  const [tiempo, setTiempo] = useState<number | null>(esNuevo ? 24 : null);
  const [entrega, setEntrega] = useState(recibo ? aDatetimeLocal(new Date(recibo.fecha_entrega_estimada)) : enHoras(24));

  const guardar = useMutation({
    mutationFn: () => {
      const cliente = { nombre, telefono, cedula };
      const fecha_entrega_estimada = new Date(entrega).toISOString();
      const aApi = (e: Equipo) => ({ referencia: e.referencia, procedimiento: e.procedimiento, clave: e.clave, precio: e.precio ?? 0, abono: e.abono ?? 0 });
      return esNuevo
        ? api<Recibo[]>("/recibos", "POST", { cliente, fecha_entrega_estimada, equipos: equipos.map(aApi) })
        : api<Recibo>(`/recibos/${recibo.id}`, "PUT", { ...aApi(equipos[0]!), cliente, fecha_entrega_estimada }).then((r) => [r]);
    },
    onSuccess: async (creados) => {
      await refrescar();
      navegar(`/recibos/${creados[0]!.id}`, { replace: !esNuevo });
    },
  });

  function cambiarEquipo(i: number, cambios: Partial<Equipo>) {
    setEquipos((lista) => lista.map((e, j) => (j === i ? { ...e, ...cambios } : e)));
    guardar.reset();
  }

  const abonoMalo = equipos.some((e) => (e.precio ?? 0) > 0 && (e.abono ?? 0) > (e.precio ?? 0));

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!abonoMalo) guardar.mutate();
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <Encabezado titulo={esNuevo ? "Nuevo recibo" : `Editar recibo #${recibo.id}`} />

      <Tarjeta className="flex flex-col gap-4">
        <h2 className="font-semibold">Cliente</h2>
        <CampoCliente
          valor={nombre}
          alCambiar={setNombre}
          alElegir={(c) => {
            setNombre(c.nombre);
            if (c.telefono) setTelefono(c.telefono);
            if (c.cedula) setCedula(c.cedula);
          }}
          autoFocus={esNuevo}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Teléfono" type="tel" inputMode="tel" autoComplete="off" value={telefono} onChange={(e) => setTelefono(e.target.value)} required maxLength={40} />
          <Campo etiqueta="Cédula (opcional)" inputMode="numeric" autoComplete="off" value={cedula} onChange={(e) => setCedula(e.target.value)} maxLength={30} />
        </div>
      </Tarjeta>

      {equipos.map((eq, i) => (
        <Tarjeta key={i} className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{equipos.length > 1 ? `Equipo ${i + 1}` : "Equipo"}</h2>
            {equipos.length > 1 && (
              <button type="button" onClick={() => setEquipos((l) => l.filter((_, j) => j !== i))} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label={`Quitar equipo ${i + 1}`}>
                <X className="size-5" />
              </button>
            )}
          </div>
          <Campo etiqueta="Marca y referencia" placeholder="Ej.: Samsung A10" value={eq.referencia} onChange={(e) => cambiarEquipo(i, { referencia: e.target.value })} required maxLength={120} />
          <AreaTexto etiqueta="Procedimiento / falla" rows={3} className="min-h-0" value={eq.procedimiento} onChange={(e) => cambiarEquipo(i, { procedimiento: e.target.value })} required maxLength={2000} />
          <Campo etiqueta="Clave o patrón (opcional)" autoComplete="off" value={eq.clave} onChange={(e) => cambiarEquipo(i, { clave: e.target.value })} maxLength={60} />
          <div className="grid grid-cols-2 gap-4">
            <CampoDinero etiqueta="Precio del arreglo" ayuda="Incluye repuestos" valor={eq.precio} alCambiar={(v) => cambiarEquipo(i, { precio: v })} />
            <CampoDinero etiqueta="Abono" ayuda="Lo que deja hoy" valor={eq.abono} alCambiar={(v) => cambiarEquipo(i, { abono: v })} />
          </div>
          {(eq.precio ?? 0) > 0 && (eq.abono ?? 0) > (eq.precio ?? 0) && <p className="-mt-2 text-sm text-red-700">El abono no puede ser mayor que el precio.</p>}
        </Tarjeta>
      ))}
      {esNuevo && equipos.length < 10 && (
        <Boton type="button" variante="secundario" className="self-start" onClick={() => setEquipos((l) => [...l, EQUIPO_VACIO])}>
          <Plus className="size-4" aria-hidden /> Agregar otro equipo
        </Boton>
      )}

      <Tarjeta className="flex flex-col gap-3">
        <h2 className="font-semibold">Entrega estimada</h2>
        {esNuevo && (
          <div className="flex flex-wrap gap-2">
            {TIEMPOS.map((t) => (
              <Chip
                key={t.horas}
                activo={tiempo === t.horas}
                onClick={() => {
                  setTiempo(t.horas);
                  setEntrega(enHoras(t.horas));
                }}
              >
                {t.etiqueta}
              </Chip>
            ))}
          </div>
        )}
        <div className="sm:w-64">
          <Campo
            etiqueta="Fecha y hora"
            type="datetime-local"
            value={entrega}
            onChange={(e) => {
              setEntrega(e.target.value);
              setTiempo(null);
            }}
            required
          />
        </div>
      </Tarjeta>

      {guardar.isError && <Aviso>{guardar.error.message}</Aviso>}
      <div className="flex gap-2">
        <Boton type="submit" cargando={guardar.isPending} disabled={abonoMalo}>
          {esNuevo ? (equipos.length > 1 ? `Guardar ${equipos.length} recibos` : "Guardar recibo") : "Guardar cambios"}
        </Boton>
        <Boton type="button" variante="fantasma" onClick={() => navegar(-1)}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
