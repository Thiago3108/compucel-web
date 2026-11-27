import { useQueryClient } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { useEffect, useState } from "react";

import { ETIQUETA_ESTADO, type EstadoRecibo } from "../../api/tipos";
import { tiempoRestante } from "../../lib/formato";

const COLOR_ESTADO: Record<EstadoRecibo, string> = {
  SIN_ARREGLAR: "bg-amber-100 text-amber-800",
  ARREGLADO: "bg-emerald-100 text-emerald-800",
  ENTREGADO: "bg-slate-200 text-slate-700",
};

export function ChipEstado({ estado }: { estado: EstadoRecibo }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${COLOR_ESTADO[estado]}`}>{ETIQUETA_ESTADO[estado]}</span>;
}

/** Se refresca cada 30 s, como el contador de la APK. */
function useAhora(intervalo = 30_000) {
  const [ahora, setAhora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), intervalo);
    return () => clearInterval(t);
  }, [intervalo]);
  return ahora;
}

export function Cuenta({ fecha, grande = false }: { fecha: string; grande?: boolean }) {
  const { texto, vencido, pronto } = tiempoRestante(fecha, useAhora());
  const color = vencido ? "bg-red-100 text-red-800" : pronto ? "bg-amber-100 text-amber-800" : "bg-marca-suave text-marca";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-medium ${color} ${grande ? "px-3 py-1 text-sm" : "px-2 py-0.5 text-xs"}`}>
      <Clock className={grande ? "size-4" : "size-3"} aria-hidden />
      {texto}
    </span>
  );
}

/** Todo lo que se debe refrescar cuando cambia un recibo o se cobra. */
export function useRefrescarRecibos() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["recibos"] }),
      qc.invalidateQueries({ queryKey: ["recibo"] }),
      qc.invalidateQueries({ queryKey: ["facturas"] }),
      qc.invalidateQueries({ queryKey: ["productos"] }),
      qc.invalidateQueries({ queryKey: ["resumen-inventario"] }),
      qc.invalidateQueries({ queryKey: ["movimientos"] }),
      qc.invalidateQueries({ queryKey: ["clientes"] }),
    ]);
}
