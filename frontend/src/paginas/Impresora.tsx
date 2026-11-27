import { useQuery } from "@tanstack/react-query";
import { Bluetooth, Cable, Globe, Usb } from "lucide-react";
import { type ReactNode, useState } from "react";

import { api } from "../api/cliente";
import type { Ajustes } from "../api/tipos";
import { Aviso, Boton, Encabezado, Selector, Tarjeta } from "../componentes/ui";
import { type TipoConexion, disponible, elegirBluetooth, elegirSerial, elegirUsb } from "../impresion/conexiones";
import { type Ancho, aTexto, ticketPrueba } from "../impresion/ticket";
import { type ConfigImpresora, guardarConfig, leerConfig, useImprimir } from "../impresion/usarImpresora";

const OPCIONES: { tipo: TipoConexion; titulo: string; detalle: string; icono: ReactNode }[] = [
  {
    tipo: "navegador",
    titulo: "Diálogo de impresión",
    detalle: "Funciona en cualquier dispositivo: impresoras instaladas en el PC y AirPrint en iPhone/iPad.",
    icono: <Globe className="size-5" aria-hidden />,
  },
  {
    tipo: "serial",
    titulo: "Térmica por USB o Bluetooth (puerto COM)",
    detalle: "Chrome o Edge en PC. Para Bluetooth clásico: emparejarla primero en Windows.",
    icono: <Cable className="size-5" aria-hidden />,
  },
  {
    tipo: "usb",
    titulo: "Térmica USB directa",
    detalle: "Chrome o Edge. Para impresoras USB sin driver instalado.",
    icono: <Usb className="size-5" aria-hidden />,
  },
  {
    tipo: "bluetooth",
    titulo: "Térmica Bluetooth LE",
    detalle: "Chrome en Android o PC. Para térmicas portátiles BLE.",
    icono: <Bluetooth className="size-5" aria-hidden />,
  },
];

/** Configuración de la impresora de ESTE dispositivo (se guarda en el navegador). */
export default function Impresora() {
  const [config, setConfig] = useState<ConfigImpresora>(leerConfig);
  const [error, setError] = useState("");
  const [eligiendo, setEligiendo] = useState(false);
  const { imprimir, imprimiendo, error: errorImpresion } = useImprimir();
  const negocio = useQuery({ queryKey: ["ajustes"], queryFn: () => api<Ajustes>("/ajustes") });

  function cambiar(cambios: Partial<ConfigImpresora>) {
    const nueva = { ...config, ...cambios };
    setConfig(nueva);
    guardarConfig(nueva);
  }

  async function elegir() {
    setError("");
    setEligiendo(true);
    try {
      const elegir = { serial: elegirSerial, usb: elegirUsb, bluetooth: elegirBluetooth }[config.tipo as Exclude<TipoConexion, "navegador">];
      cambiar({ dispositivo: await elegir() });
    } catch (e) {
      const nombre = e instanceof DOMException ? e.name : "";
      setError(nombre === "NotFoundError" || nombre === "AbortError" ? "No se eligió ninguna impresora." : e instanceof Error ? e.message : "No se pudo elegir la impresora");
    } finally {
      setEligiendo(false);
    }
  }

  const escpos = config.tipo !== "navegador";
  const sinHttps = !window.isSecureContext;

  return (
    <>
      <Encabezado titulo="Impresora" descripcion="Se configura en cada dispositivo: este PC o celular recuerda su propia impresora." />
      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-4">
          <Tarjeta className="flex flex-col gap-2">
            <h2 className="mb-1 font-semibold">¿Cómo está conectada?</h2>
            {OPCIONES.map((o) => {
              const ok = disponible(o.tipo);
              return (
                <label
                  key={o.tipo}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg p-3 ring-1 ${config.tipo === o.tipo ? "bg-marca-suave ring-marca" : "ring-slate-200 hover:bg-slate-50"} ${ok ? "" : "cursor-not-allowed opacity-50"}`}
                >
                  <input
                    type="radio"
                    name="tipo"
                    className="mt-1 accent-marca"
                    checked={config.tipo === o.tipo}
                    disabled={!ok}
                    onChange={() => cambiar({ tipo: o.tipo, dispositivo: "" })}
                  />
                  <span className="text-slate-500">{o.icono}</span>
                  <span>
                    <span className="block text-sm font-medium">{o.titulo}</span>
                    <span className="block text-xs text-slate-500">
                      {o.detalle}
                      {!ok && (sinHttps ? " Requiere abrir la página con https." : " Este navegador no lo permite.")}
                    </span>
                  </span>
                </label>
              );
            })}
          </Tarjeta>

          <Tarjeta className="grid gap-4 sm:grid-cols-2">
            <Selector etiqueta="Ancho del papel" value={config.ancho} onChange={(e) => cambiar({ ancho: Number(e.target.value) as Ancho })}>
              <option value={48}>80 mm (48 caracteres)</option>
              <option value={32}>58 mm (32 caracteres)</option>
            </Selector>
            {config.tipo === "serial" && (
              <Selector etiqueta="Velocidad (baudios)" value={config.baudios} onChange={(e) => cambiar({ baudios: Number(e.target.value) })}>
                {[9600, 19200, 38400, 115200].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </Selector>
            )}
            {escpos && (
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input type="checkbox" className="size-4 accent-marca" checked={config.cortar} onChange={(e) => cambiar({ cortar: e.target.checked })} />
                Cortar el papel al terminar (si la impresora tiene cortador)
              </label>
            )}
            {escpos && (
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <Boton variante="secundario" cargando={eligiendo} onClick={elegir}>
                  Elegir impresora
                </Boton>
                <span className="text-sm text-slate-600">{config.dispositivo ? `Elegida: ${config.dispositivo}` : "Ninguna elegida todavía"}</span>
              </div>
            )}
          </Tarjeta>

          {(error || errorImpresion) && <Aviso>{error || errorImpresion}</Aviso>}
          <Boton className="self-start" cargando={imprimiendo} onClick={() => imprimir(ticketPrueba)}>
            Imprimir prueba
          </Boton>
          <p className="text-sm text-slate-500">
            En iPhone/iPad usa «Diálogo de impresión»: Safari no permite conectarse por Bluetooth o USB. Si tu térmica no es AirPrint, imprime
            desde un PC con Chrome o Edge.
          </p>
        </div>

        <Tarjeta className="lg:w-[25rem]">
          <h2 className="mb-2 font-semibold">Vista previa</h2>
          {negocio.data ? (
            <pre className="overflow-x-auto rounded bg-slate-50 p-3 text-[11px] leading-snug text-slate-800 ring-1 ring-slate-200" aria-label="Vista previa del ticket de prueba">
              {aTexto(ticketPrueba(negocio.data, config.ancho), config.ancho)}
            </pre>
          ) : (
            <p className="text-sm text-slate-500">Cargando…</p>
          )}
        </Tarjeta>
      </div>
    </>
  );
}
