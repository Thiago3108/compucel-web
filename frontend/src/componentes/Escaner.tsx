/**
 * Lector de códigos de barras con la cámara.
 *
 * Usa el lector ZXing compilado a WebAssembly (paquete barcode-detector), así funciona
 * igual en iPhone/Safari, Android y PC. El .wasm se sirve desde nuestro propio dominio y
 * solo se descarga al abrir el escáner por primera vez.
 *
 * Los lectores USB/Bluetooth tipo "pistola" no necesitan esto: escriben el código como un
 * teclado en el campo de texto de abajo (o en cualquier buscador) y terminan con Enter.
 *
 * La cámara del navegador exige HTTPS (o localhost).
 */

import { Camera } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { Aviso, Boton, Campo, Dialogo } from "./ui";

type Detector = { detect: (fuente: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

let detectorCompartido: Promise<Detector> | null = null;

function cargarDetector(): Promise<Detector> {
  detectorCompartido ??= (async () => {
    const [{ BarcodeDetector, prepareZXingModule }, { default: urlWasm }] = await Promise.all([
      import("barcode-detector/ponyfill"),
      import("zxing-wasm/reader/zxing_reader.wasm?url"),
    ]);
    prepareZXingModule({
      overrides: {
        locateFile: (ruta: string, prefijo: string) => (ruta.endsWith(".wasm") ? urlWasm : prefijo + ruta),
      },
    });
    return new BarcodeDetector({
      formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "itf", "codabar", "qr_code"],
    });
  })();
  detectorCompartido.catch(() => (detectorCompartido = null));
  return detectorCompartido;
}

function mensajeCamara(error: unknown): string {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return "La cámara solo funciona si la página se abre con https. Puedes escribir el código abajo.";
  }
  const nombre = error instanceof DOMException ? error.name : "";
  if (nombre === "NotAllowedError") return "No diste permiso para usar la cámara. Actívalo en los ajustes del navegador.";
  if (nombre === "NotFoundError" || nombre === "OverconstrainedError") return "No se encontró una cámara en este dispositivo.";
  if (nombre === "NotReadableError") return "Otra aplicación está usando la cámara.";
  return "No se pudo abrir la cámara. Puedes escribir el código abajo.";
}

export default function Escaner({
  abierto,
  titulo = "Escanear código",
  alCerrar,
  alDetectar,
}: {
  abierto: boolean;
  titulo?: string;
  alCerrar: () => void;
  alDetectar: (codigo: string) => void;
}) {
  return (
    // Sin enfocar el campo: en el celular abriría el teclado encima de la cámara.
    <Dialogo abierto={abierto} titulo={titulo} alCerrar={alCerrar} enfocarCampo={false}>
      <ContenidoEscaner alDetectar={alDetectar} />
    </Dialogo>
  );
}

function ContenidoEscaner({ alDetectar }: { alDetectar: (codigo: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [estado, setEstado] = useState<"iniciando" | "leyendo" | "error">("iniciando");
  const [error, setError] = useState("");
  const [manual, setManual] = useState("");
  const avisado = useRef(alDetectar);
  avisado.current = alDetectar;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelado = false;
    let temporizador: ReturnType<typeof setTimeout>;

    (async () => {
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error("sin cámara");
        const [detector, s] = await Promise.all([
          cargarDetector(),
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
            audio: false,
          }),
        ]);
        stream = s;
        if (cancelado || !video.current) return;
        video.current.srcObject = s;
        await video.current.play();
        setEstado("leyendo");

        const leer = async () => {
          if (cancelado || !video.current) return;
          try {
            const [codigo] = await detector.detect(video.current);
            if (codigo?.rawValue && !cancelado) {
              cancelado = true;
              navigator.vibrate?.(80);
              avisado.current(codigo.rawValue.trim());
              return;
            }
          } catch {
            // un cuadro ilegible no es un error: se intenta con el siguiente
          }
          temporizador = setTimeout(leer, 150);
        };
        leer();
      } catch (e) {
        if (!cancelado) {
          setError(mensajeCamara(e));
          setEstado("error");
        }
      }
    })();

    return () => {
      cancelado = true;
      clearTimeout(temporizador);
      stream?.getTracks().forEach((t) => t.stop()); // apaga la cámara al cerrar
    };
  }, []);

  function enviarManual(e: FormEvent) {
    e.preventDefault();
    const codigo = manual.trim();
    if (codigo) alDetectar(codigo);
  }

  return (
    <div className="flex flex-col gap-4">
      {estado !== "error" ? (
        <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-slate-900">
          <video ref={video} className="size-full object-cover" playsInline muted />
          {/* Guía para centrar el código */}
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-lg border-2 border-white/80" />
          {estado === "iniciando" && (
            <p className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-white">
              <Camera className="size-5" aria-hidden /> Abriendo cámara…
            </p>
          )}
        </div>
      ) : (
        <Aviso>{error}</Aviso>
      )}
      <form onSubmit={enviarManual} className="flex items-end gap-2">
        <div className="flex-1">
          <Campo
            etiqueta="O escribe el código"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            inputMode="numeric"
            autoComplete="off"
            autoFocus={estado === "error"}
          />
        </div>
        <Boton type="submit" variante="secundario" disabled={!manual.trim()}>
          Usar
        </Boton>
      </form>
    </div>
  );
}
