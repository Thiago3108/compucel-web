import { ScanBarcode } from "lucide-react";
import { type FormEvent, useState } from "react";

import type { Producto } from "../../api/tipos";
import Escaner from "../../componentes/Escaner";
import { AreaTexto, Aviso, Boton, Campo, CampoDinero } from "../../componentes/ui";
import { pesos } from "../../lib/formato";
import { useGuardarProducto } from "./consultas";

/**
 * Crear (producto = undefined) o editar un producto.
 * Al crear se pide el stock inicial (queda como movimiento de entrada); al editar el stock
 * no se toca: se cambia con entradas y salidas.
 */
export default function FormProducto({
  producto,
  codigoInicial,
  esAdmin,
  alGuardar,
}: {
  producto?: Producto;
  codigoInicial?: string;
  esAdmin: boolean;
  alGuardar: (p: Producto) => void;
}) {
  const esNuevo = producto === undefined;
  const guardar = useGuardarProducto();
  const [nombre, setNombre] = useState(producto?.nombre ?? "");
  const [costo, setCosto] = useState<number | null>(producto?.costo ?? null);
  const [venta, setVenta] = useState<number | null>(producto?.precio_venta ?? null);
  const [stock, setStock] = useState("1");
  const [ubicacion, setUbicacion] = useState(producto?.ubicacion ?? "");
  const [codigo, setCodigo] = useState(producto?.codigo_barras ?? codigoInicial ?? "");
  const [descripcion, setDescripcion] = useState(producto?.descripcion ?? "");
  const [escaneando, setEscaneando] = useState(false);

  // El empleado puede indicar el costo al crear, pero no lo ve después.
  const muestraCosto = esAdmin || esNuevo;
  const ventaBajoCosto = costo !== null && venta !== null && costo > 0 && venta < costo;

  function enviar(e: FormEvent) {
    e.preventDefault();
    guardar.mutate(
      {
        id: producto?.id,
        datos: {
          nombre,
          descripcion,
          costo: costo ?? 0,
          precio_venta: venta ?? 0,
          ubicacion,
          codigo_barras: codigo.trim() || null,
          ...(esNuevo ? { stock_inicial: Number(stock) || 0 } : {}),
        },
      },
      { onSuccess: alGuardar },
    );
  }

  return (
    <>
    <form onSubmit={enviar} className="flex flex-col gap-4">
      {esNuevo && codigoInicial && (
        <p className="text-sm text-slate-600">
          El código <strong>{codigoInicial}</strong> no está en el inventario. Si el producto ya existe sin código,
          cancela, edítalo y escanéalo ahí.
        </p>
      )}
      <Campo etiqueta="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={150} autoFocus={!codigoInicial || esNuevo} />
      <div className={`grid gap-4 ${muestraCosto ? "grid-cols-2" : ""}`}>
        {muestraCosto && <CampoDinero etiqueta="Costo" valor={costo} alCambiar={setCosto} ayuda={esAdmin ? undefined : "Opcional"} />}
        <CampoDinero etiqueta="Precio de venta" valor={venta} alCambiar={setVenta} required />
      </div>
      {ventaBajoCosto && <p className="-mt-2 text-sm text-red-700">El precio de venta es menor que el costo.</p>}
      {!ventaBajoCosto && esAdmin && costo !== null && venta !== null && costo > 0 && venta > costo && (
        <p className="-mt-2 text-sm text-slate-500">Ganancia por unidad: {pesos(venta - costo)}</p>
      )}
      <div className={`grid gap-4 ${esNuevo ? "grid-cols-2" : ""}`}>
        {esNuevo && (
          <Campo etiqueta="Stock inicial" type="number" inputMode="numeric" min={0} max={100000} value={stock} onChange={(e) => setStock(e.target.value)} />
        )}
        <Campo etiqueta="Ubicación" placeholder="Ej.: Cajón 3" maxLength={100} value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} />
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Campo etiqueta="Código de barras (opcional)" maxLength={64} autoComplete="off" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        </div>
        <Boton type="button" variante="secundario" onClick={() => setEscaneando(true)} aria-label="Escanear código de barras" title="Escanear">
          <ScanBarcode className="size-5" />
        </Boton>
      </div>
      <AreaTexto etiqueta="Descripción (opcional)" rows={2} className="min-h-0" maxLength={2000} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
      {guardar.isError && <Aviso>{guardar.error.message}</Aviso>}
      <Boton type="submit" cargando={guardar.isPending}>
        {esNuevo ? "Crear producto" : "Guardar cambios"}
      </Boton>
    </form>

      {/* Fuera del <form>: el escáner tiene su propio formulario y no se pueden anidar. */}
      <Escaner
        abierto={escaneando}
        alCerrar={() => setEscaneando(false)}
        alDetectar={(c) => {
          setCodigo(c);
          setEscaneando(false);
        }}
      />
    </>
  );
}
