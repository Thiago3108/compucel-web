/**
 * Configuración de la impresora de ESTE dispositivo (cada PC o celular tiene la suya) y
 * el hook para imprimir tickets. Se guarda en localStorage.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { api } from "../api/cliente";
import type { Ajustes } from "../api/tipos";
import { type TipoConexion, enviarBytes } from "./conexiones";
import { aEscpos } from "./escpos";
import { aHtml, imprimirHtml } from "./html";
import type { Ancho, Ticket } from "./ticket";

export interface ConfigImpresora {
  tipo: TipoConexion;
  ancho: Ancho;
  cortar: boolean;
  baudios: number;
  /** Nombre del dispositivo elegido, solo para mostrarlo. */
  dispositivo: string;
}

const CLAVE = "compucel.impresora";
export const CONFIG_INICIAL: ConfigImpresora = { tipo: "navegador", ancho: 48, cortar: true, baudios: 9600, dispositivo: "" };

export function leerConfig(): ConfigImpresora {
  try {
    return { ...CONFIG_INICIAL, ...JSON.parse(localStorage.getItem(CLAVE) ?? "{}") };
  } catch {
    return CONFIG_INICIAL;
  }
}

export function guardarConfig(c: ConfigImpresora) {
  localStorage.setItem(CLAVE, JSON.stringify(c));
}

export async function imprimirTicket(ticket: Ticket, config: ConfigImpresora) {
  if (config.tipo === "navegador") return imprimirHtml(aHtml(ticket, config.ancho));
  return enviarBytes(config.tipo, aEscpos(ticket, { ancho: config.ancho, cortar: config.cortar }), config.baudios);
}

/** Imprime un ticket armado con los datos del negocio (Ajustes) y la impresora configurada. */
export function useImprimir() {
  const qc = useQueryClient();
  const [imprimiendo, setImprimiendo] = useState(false);
  const [error, setError] = useState("");

  const imprimir = useCallback(
    async (armar: (negocio: Ajustes, ancho: Ancho) => Ticket) => {
      setError("");
      setImprimiendo(true);
      try {
        const negocio = await qc.fetchQuery({ queryKey: ["ajustes"], queryFn: () => api<Ajustes>("/ajustes"), staleTime: 60_000 });
        const config = leerConfig();
        await imprimirTicket(armar(negocio, config.ancho), config);
      } catch (e) {
        const nombre = e instanceof DOMException ? e.name : "";
        if (nombre === "NotFoundError" || nombre === "AbortError") setError("No se eligió ninguna impresora.");
        else if (nombre === "NetworkError" || nombre === "NotReadableError") setError("No se pudo conectar con la impresora. ¿Está encendida y cerca?");
        else setError(e instanceof Error ? e.message : "No se pudo imprimir");
      } finally {
        setImprimiendo(false);
      }
    },
    [qc],
  );

  return { imprimir, imprimiendo, error };
}
