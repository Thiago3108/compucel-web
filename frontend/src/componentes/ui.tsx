/** Piezas de interfaz compartidas por todas las pantallas. */

import { LoaderCircle, X } from "lucide-react";
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useEffect,
  useId,
  useRef,
} from "react";
import { createPortal } from "react-dom";

import { enMiles, parsePesos } from "../lib/formato";

type Variante = "primario" | "secundario" | "peligro" | "fantasma";

const VARIANTES: Record<Variante, string> = {
  primario: "bg-marca text-white hover:bg-marca-oscuro disabled:bg-marca/50",
  secundario: "bg-white text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50",
  peligro: "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300",
  fantasma: "text-slate-700 hover:bg-slate-100",
};

export function Boton({
  variante = "primario",
  cargando = false,
  className = "",
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; cargando?: boolean }) {
  return (
    <button
      {...props}
      disabled={disabled || cargando}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca disabled:cursor-not-allowed ${VARIANTES[variante]} ${className}`}
    >
      {cargando && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

const ESTILO_CAMPO =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-marca focus:ring-2 focus:ring-marca/20 disabled:bg-slate-100 sm:text-sm";

function Etiqueta({ id, texto, ayuda, children }: { id: string; texto: string; ayuda?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        {texto}
      </label>
      {children}
      {ayuda && <p className="text-xs text-slate-500">{ayuda}</p>}
    </div>
  );
}

export function Campo({ etiqueta, ayuda, ...props }: InputHTMLAttributes<HTMLInputElement> & { etiqueta: string; ayuda?: string }) {
  const id = useId();
  return (
    <Etiqueta id={id} texto={etiqueta} ayuda={ayuda}>
      <input id={id} className={ESTILO_CAMPO} {...props} />
    </Etiqueta>
  );
}

export function AreaTexto({ etiqueta, ayuda, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { etiqueta: string; ayuda?: string }) {
  const id = useId();
  return (
    <Etiqueta id={id} texto={etiqueta} ayuda={ayuda}>
      <textarea id={id} className={`${ESTILO_CAMPO} min-h-28`} {...props} />
    </Etiqueta>
  );
}

export function Selector({ etiqueta, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { etiqueta: string }) {
  const id = useId();
  return (
    <Etiqueta id={id} texto={etiqueta}>
      <select id={id} className={ESTILO_CAMPO} {...props}>
        {children}
      </select>
    </Etiqueta>
  );
}

export function Tarjeta({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-6 ${className}`}>{children}</section>;
}

export function Aviso({ tipo = "error", children }: { tipo?: "error" | "exito" | "advertencia"; children: ReactNode }) {
  const estilo = {
    error: "bg-red-50 text-red-800 ring-red-200",
    exito: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    advertencia: "bg-amber-50 text-amber-900 ring-amber-200",
  }[tipo];
  return (
    <p role={tipo === "error" ? "alert" : "status"} className={`rounded-lg px-3 py-2 text-sm ring-1 ${estilo}`}>
      {children}
    </p>
  );
}

export function Cargando({ texto = "Cargando…" }: { texto?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 p-8 text-slate-500">
      <LoaderCircle className="size-5 animate-spin" aria-hidden />
      {texto}
    </div>
  );
}

export function Encabezado({ titulo, descripcion, accion }: { titulo: string; descripcion?: string; accion?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{titulo}</h1>
        {descripcion && <p className="text-sm text-slate-500">{descripcion}</p>}
      </div>
      {accion}
    </div>
  );
}

/** Campo de pesos: muestra "12.000" mientras se escribe y entrega el número (o null). */
export function CampoDinero({
  etiqueta,
  ayuda,
  valor,
  alCambiar,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  etiqueta: string;
  ayuda?: string;
  valor: number | null;
  alCambiar: (valor: number | null) => void;
}) {
  const id = useId();
  return (
    <Etiqueta id={id} texto={etiqueta} ayuda={ayuda}>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-500">$</span>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className={`${ESTILO_CAMPO} pl-7`}
          value={valor === null ? "" : enMiles(valor)}
          onChange={(e) => alCambiar(parsePesos(e.target.value))}
          {...props}
        />
      </div>
    </Etiqueta>
  );
}

/** Botón de opción tipo "chip" (filtros, motivos frecuentes). */
export function Chip({ activo, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { activo?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      {...props}
      className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition-colors ${
        activo ? "bg-marca text-white ring-marca" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
      }`}
    >
      {children}
    </button>
  );
}

export function Metrica({ etiqueta, valor, className = "" }: { etiqueta: string; valor: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 ${className}`}>
      <p className="text-xs font-medium text-slate-500">{etiqueta}</p>
      <p className="mt-1 truncate text-xl font-semibold">{valor}</p>
    </div>
  );
}

export function Vacio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
      <p className="font-medium text-slate-700">{titulo}</p>
      {children && <div className="mt-1 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

/** Ventana modal con <dialog> nativo: maneja el foco y la tecla Esc. */
export function Dialogo({
  abierto,
  titulo,
  alCerrar,
  enfocarCampo = true,
  children,
}: {
  abierto: boolean;
  titulo: string;
  alCerrar: () => void;
  /** Enfoca el primer campo al abrir (showModal enfoca la "X" e ignora el autoFocus de React). */
  enfocarCampo?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) {
      d.showModal();
      if (enfocarCampo) {
        d.querySelector<HTMLElement>("[data-contenido] :is(input:not([type=hidden]), textarea, select):not(:disabled)")?.focus();
      }
    }
    if (!abierto && d.open) d.close();
  }, [abierto, enfocarCampo]);

  // En un portal: así un diálogo nunca queda dentro del <form> de la pantalla que lo abre
  // (los formularios anidados no son válidos y el Enter enviaría el de afuera).
  return createPortal(
    <dialog
      ref={ref}
      onClose={alCerrar}
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-xl p-0 shadow-xl backdrop:bg-slate-900/40"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <h2 className="text-lg font-semibold">{titulo}</h2>
        <button type="button" onClick={alCerrar} className="rounded-md p-1 text-slate-500 hover:bg-slate-100" aria-label="Cerrar">
          <X className="size-5" />
        </button>
      </div>
      {/* En React los eventos cruzan el portal: sin esto, enviar un formulario del diálogo
          también dispararía el onSubmit del formulario de la pantalla. */}
      <div className="p-5" data-contenido onSubmit={(e) => e.stopPropagation()}>
        {abierto && children}
      </div>
    </dialog>,
    document.body,
  );
}
