import { type FormEvent, useState } from "react";

import type { Producto, TipoMovimiento } from "../../api/tipos";
import { Aviso, Boton, Campo, Chip } from "../../componentes/ui";
import { useRegistrarMovimiento } from "./consultas";

const MOTIVOS: Record<TipoMovimiento, string[]> = {
  ENTRADA: ["Compra", "Devolución", "Ajuste"],
  SALIDA: ["Usado en reparación", "Dañado", "Garantía", "Ajuste"],
};

/** Entrada o salida de stock de un producto (con motivo, como en la APK). */
export default function FormMovimiento({
  producto,
  tipoInicial = "ENTRADA",
  razonInicial = "",
  alTerminar,
}: {
  producto: Producto;
  tipoInicial?: TipoMovimiento;
  razonInicial?: string;
  alTerminar: (p: Producto) => void;
}) {
  const registrar = useRegistrarMovimiento();
  const [tipo, setTipo] = useState<TipoMovimiento>(tipoInicial);
  const [cantidad, setCantidad] = useState("1");
  const [razon, setRazon] = useState(razonInicial);

  const n = Number(cantidad);
  const cantidadValida = Number.isInteger(n) && n > 0;
  const excede = tipo === "SALIDA" && cantidadValida && n > producto.stock;
  const stockResultante = cantidadValida ? producto.stock + (tipo === "ENTRADA" ? n : -n) : producto.stock;

  function enviar(e: FormEvent) {
    e.preventDefault();
    registrar.mutate(
      { productoId: producto.id, tipo, cantidad: n, razon },
      { onSuccess: (r) => alTerminar(r.producto) },
    );
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <div>
        <p className="font-medium">{producto.nombre}</p>
        <p className="text-sm text-slate-500">
          Stock actual: <strong>{producto.stock}</strong>
          {cantidadValida && !excede && (
            <>
              {" "}
              → queda en <strong>{stockResultante}</strong>
            </>
          )}
        </p>
      </div>
      <div className="flex gap-2" role="group" aria-label="Tipo de movimiento">
        {(["ENTRADA", "SALIDA"] as const).map((t) => (
          <Chip
            key={t}
            activo={tipo === t}
            onClick={() => {
              setTipo(t);
              registrar.reset();
            }}
          >
            {t === "ENTRADA" ? "Entrada" : "Salida"}
          </Chip>
        ))}
      </div>
      <Campo
        etiqueta="Cantidad"
        type="number"
        inputMode="numeric"
        min={1}
        max={tipo === "SALIDA" ? producto.stock : 100000}
        value={cantidad}
        onChange={(e) => setCantidad(e.target.value)}
        required
        autoFocus
      />
      {excede && <p className="-mt-2 text-sm text-red-700">No puede ser mayor que el stock actual ({producto.stock}).</p>}
      <div className="flex flex-col gap-2">
        <Campo etiqueta="Motivo" placeholder="Ej.: Compra, daño, ajuste" maxLength={120} value={razon} onChange={(e) => setRazon(e.target.value)} required />
        <div className="flex flex-wrap gap-2">
          {MOTIVOS[tipo].map((m) => (
            <Chip key={m} activo={razon === m} onClick={() => setRazon(m)}>
              {m}
            </Chip>
          ))}
        </div>
      </div>
      {registrar.isError && <Aviso>{registrar.error.message}</Aviso>}
      <Boton type="submit" cargando={registrar.isPending} disabled={!cantidadValida || excede || !razon.trim()}>
        Registrar {tipo === "ENTRADA" ? "entrada" : "salida"}
      </Boton>
    </form>
  );
}
