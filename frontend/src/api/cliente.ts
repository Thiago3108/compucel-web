/** Cliente HTTP mínimo. La sesión viaja en una cookie httpOnly del mismo origen. */

export class ErrorApi extends Error {
  readonly estado: number;

  constructor(estado: number, mensaje: string) {
    super(mensaje);
    this.estado = estado;
  }
}

type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export async function api<T>(ruta: string, metodo: Metodo = "GET", cuerpo?: unknown): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`/api${ruta}`, {
      method: metodo,
      headers: cuerpo === undefined ? undefined : { "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      credentials: "same-origin",
    });
  } catch {
    throw new ErrorApi(0, "No hay conexión con el servidor. Revisa tu internet.");
  }
  if (respuesta.status === 204) return undefined as T;
  const datos: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, mensajeDeError(datos, respuesta.status));
  return datos as T;
}

// --- Mensajes de error de FastAPI en español --------------------------------------------

interface ErrorValidacion {
  type: string;
  loc: (string | number)[];
  msg: string;
  ctx?: Record<string, unknown>;
}

const NOMBRES_CAMPO: Record<string, string> = {
  clave: "Clave",
  clave_nueva: "Clave nueva",
  clave_actual: "Clave actual",
  usuario: "Usuario",
  nombre: "Nombre",
  umbral_stock_bajo: "Umbral de stock bajo",
};

function traducir(e: ErrorValidacion): string {
  const clave = String(e.loc[e.loc.length - 1] ?? "");
  const campo = NOMBRES_CAMPO[clave] ?? clave;
  switch (e.type) {
    case "string_too_short":
      return `${campo}: mínimo ${e.ctx?.min_length} caracteres`;
    case "string_too_long":
      return `${campo}: máximo ${e.ctx?.max_length} caracteres`;
    case "missing":
      return `${campo}: es obligatorio`;
    case "greater_than_equal":
      return `${campo}: debe ser al menos ${e.ctx?.ge}`;
    case "less_than_equal":
      return `${campo}: debe ser como mucho ${e.ctx?.le}`;
    case "value_error":
      return `${campo}: ${e.msg.replace(/^Value error, /, "")}`;
    default:
      return `${campo}: valor no válido`;
  }
}

function mensajeDeError(datos: unknown, estado: number): string {
  const detalle = (datos as { detail?: unknown } | null)?.detail;
  if (typeof detalle === "string") return detalle;
  if (Array.isArray(detalle)) return (detalle as ErrorValidacion[]).map(traducir).join(". ");
  if (estado >= 500) return "Error en el servidor. Intenta de nuevo en un momento.";
  return `Error inesperado (${estado})`;
}
