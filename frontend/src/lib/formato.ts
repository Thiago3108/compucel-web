/** Formatos colombianos. El dinero son pesos enteros (sin centavos), como en la API. */

const miles = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

/** 12000 -> "12.000" */
export function enMiles(valor: number): string {
  return miles.format(valor);
}

/** 12000 -> "$12.000" */
export function pesos(valor: number): string {
  return `$${miles.format(valor)}`;
}

/** "$ 12.000" o "12000" -> 12000. Descarta decimales con coma. null si no hay dígitos. */
export function parsePesos(texto: string): number | null {
  const digitos = (texto.split(",")[0] ?? "").replace(/\D/g, "");
  return digitos ? Number(digitos) : null;
}

const fechaHora = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short" });

export function formatoFechaHora(iso: string): string {
  return fechaHora.format(new Date(iso));
}

const soloFecha = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium" });
const soloHora = new Intl.DateTimeFormat("es-CO", { timeStyle: "short" });

export function formatoFecha(iso: string): string {
  return soloFecha.format(new Date(iso));
}

/**
 * Cuánto falta para la entrega prometida, o hace cuánto venció, en palabras:
 * "Faltan 3 h", "Faltan 2 días", "Venció hace 1 día"...
 */
export function tiempoRestante(iso: string, ahora = Date.now()): { texto: string; vencido: boolean; pronto: boolean } {
  const objetivo = new Date(iso).getTime();
  const diff = objetivo - ahora;
  const vencido = diff <= 0;
  const abs = Math.abs(diff);
  const minutos = Math.round(abs / 60_000);
  const horas = Math.round(abs / 3_600_000);
  const dias = Math.round(abs / 86_400_000);
  let cantidad: string;
  if (minutos < 60) cantidad = `${Math.max(minutos, 1)} min`;
  else if (horas < 24) cantidad = `${horas} h`;
  else cantidad = `${dias} ${dias === 1 ? "día" : "días"}`;
  const hoy = new Date(ahora).toDateString() === new Date(objetivo).toDateString();
  return {
    texto: vencido ? `Venció hace ${cantidad}` : hoy && horas >= 3 ? `Hoy ${soloHora.format(objetivo)}` : `Faltan ${cantidad}`,
    vencido,
    pronto: !vencido && diff < 3 * 3_600_000,
  };
}

/** Date -> valor para <input type="datetime-local"> en hora local. */
export function aDatetimeLocal(fecha: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${fecha.getFullYear()}-${p(fecha.getMonth() + 1)}-${p(fecha.getDate())}T${p(fecha.getHours())}:${p(fecha.getMinutes())}`;
}

/** Fecha local de hoy como "AAAA-MM-DD" (para <input type="date">). */
export function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
