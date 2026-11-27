/**
 * Formas de llegar a la impresora desde el navegador:
 *
 * - navegador: el diálogo de impresión del sistema (window.print). Funciona en todos los
 *   dispositivos, incluido iPhone (AirPrint) y cualquier impresora instalada en el PC.
 * - serial (Web Serial, Chrome/Edge de PC): impresoras USB que aparecen como puerto COM y
 *   térmicas Bluetooth "clásicas" emparejadas en Windows (crean un puerto COM saliente).
 * - usb (WebUSB, Chrome/Edge): impresoras USB sin driver instalado (en Windows, si tiene
 *   driver, mejor usar "navegador" o "serial").
 * - bluetooth (Web Bluetooth, Chrome en Android/PC): térmicas Bluetooth LE (BLE).
 *
 * Safari en iPhone/iPad no tiene ninguna de las tres últimas: allí solo "navegador".
 * Todas exigen HTTPS (o localhost) y un toque del usuario para elegir el dispositivo.
 */

/* Tipos mínimos: estas APIs no vienen en la librería DOM de TypeScript. */
interface PuertoSerial {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  writable: WritableStream<Uint8Array> | null;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}
interface Serial {
  requestPort(): Promise<PuertoSerial>;
  getPorts(): Promise<PuertoSerial[]>;
}
interface EndpointUsb {
  direction: "in" | "out";
  type: string;
  endpointNumber: number;
}
interface InterfazUsb {
  interfaceNumber: number;
  alternate: { interfaceClass: number; endpoints: EndpointUsb[] };
}
interface DispositivoUsb {
  productName?: string;
  opened: boolean;
  configuration: { interfaces: InterfazUsb[] } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(n: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  releaseInterface(n: number): Promise<void>;
  transferOut(endpoint: number, datos: Uint8Array): Promise<unknown>;
}
interface Usb {
  requestDevice(o: { filters: object[] }): Promise<DispositivoUsb>;
  getDevices(): Promise<DispositivoUsb[]>;
}
interface CaracteristicaBle {
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse(d: Uint8Array): Promise<void>;
  writeValueWithoutResponse(d: Uint8Array): Promise<void>;
}
interface DispositivoBle {
  name?: string;
  gatt?: {
    connected: boolean;
    connect(): Promise<{
      getPrimaryServices(): Promise<{ getCharacteristics(): Promise<CaracteristicaBle[]> }[]>;
    }>;
    disconnect(): void;
  };
}
interface Bluetooth {
  requestDevice(o: object): Promise<DispositivoBle>;
}

const nav = navigator as Navigator & { serial?: Serial; usb?: Usb; bluetooth?: Bluetooth };

export type TipoConexion = "navegador" | "serial" | "usb" | "bluetooth";

export function disponible(tipo: TipoConexion): boolean {
  if (tipo === "navegador") return true;
  if (!window.isSecureContext) return false;
  return Boolean(nav[tipo]);
}

function pausa(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// --- Serial ---------------------------------------------------------------------------

/** Elige el puerto (diálogo del navegador). Queda recordado para las próximas veces. */
export async function elegirSerial(): Promise<string> {
  const puerto = await nav.serial!.requestPort();
  const info = puerto.getInfo();
  return info.usbVendorId ? `USB ${info.usbVendorId.toString(16)}:${info.usbProductId?.toString(16)}` : "Puerto serie / Bluetooth";
}

async function enviarSerial(datos: Uint8Array, baudios: number) {
  const [puerto] = await nav.serial!.getPorts();
  if (!puerto) throw new Error("No hay impresora elegida. Ve a «Impresora» y pulsa «Elegir impresora».");
  await puerto.open({ baudRate: baudios }).catch((e: DOMException) => {
    // Ya abierto por una impresión anterior que no se cerró: se sigue.
    if (e.name !== "InvalidStateError") throw e;
  });
  const escritor = puerto.writable!.getWriter();
  try {
    await escritor.write(datos);
  } finally {
    escritor.releaseLock();
    await puerto.close().catch(() => undefined);
  }
}

// --- USB ------------------------------------------------------------------------------

export async function elegirUsb(): Promise<string> {
  // Sin filtro: muchas térmicas genéricas no se declaran como clase 7 (impresora).
  const d = await nav.usb!.requestDevice({ filters: [] });
  return d.productName || "Impresora USB";
}

async function enviarUsb(datos: Uint8Array) {
  const [d] = await nav.usb!.getDevices();
  if (!d) throw new Error("No hay impresora elegida. Ve a «Impresora» y pulsa «Elegir impresora».");
  if (!d.opened) await d.open();
  if (!d.configuration) await d.selectConfiguration(1);
  const interfaces = d.configuration!.interfaces;
  const iface = interfaces.find((i) => i.alternate.interfaceClass === 7) ?? interfaces.find((i) => i.alternate.endpoints.some((e) => e.direction === "out" && e.type === "bulk"));
  const salida = iface?.alternate.endpoints.find((e) => e.direction === "out" && e.type === "bulk");
  if (!iface || !salida) throw new Error("Esa impresora USB no tiene una salida compatible.");
  await d.claimInterface(iface.interfaceNumber);
  try {
    for (let i = 0; i < datos.length; i += 4096) await d.transferOut(salida.endpointNumber, datos.slice(i, i + 4096));
  } finally {
    await d.releaseInterface(iface.interfaceNumber).catch(() => undefined);
    await d.close().catch(() => undefined);
  }
}

// --- Bluetooth LE ---------------------------------------------------------------------

// Servicios que usan las térmicas BLE más comunes (genéricas chinas, Xprinter, MPT, Phomemo...).
const SERVICIOS_BLE = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
];

// Web Bluetooth no recuerda el dispositivo entre recargas en todos los navegadores:
// se guarda mientras la página esté abierta y, si no hay, se pide elegirlo otra vez.
let dispositivoBle: DispositivoBle | null = null;

export async function elegirBluetooth(): Promise<string> {
  dispositivoBle = await nav.bluetooth!.requestDevice({ acceptAllDevices: true, optionalServices: SERVICIOS_BLE });
  return dispositivoBle.name || "Impresora Bluetooth";
}

async function enviarBluetooth(datos: Uint8Array) {
  if (!dispositivoBle?.gatt) dispositivoBle = await nav.bluetooth!.requestDevice({ acceptAllDevices: true, optionalServices: SERVICIOS_BLE });
  const servidor = await dispositivoBle.gatt!.connect();
  let destino: CaracteristicaBle | undefined;
  for (const s of await servidor.getPrimaryServices().catch(() => [])) {
    destino = (await s.getCharacteristics()).find((c) => c.properties.writeWithoutResponse || c.properties.write);
    if (destino) break;
  }
  if (!destino) throw new Error("Esa impresora Bluetooth no aceptó la conexión. Prueba con «Navegador» o «Serial».");
  // BLE manda paquetes pequeños; una pausa corta evita llenar el búfer de la impresora.
  const sinRespuesta = destino.properties.writeWithoutResponse;
  for (let i = 0; i < datos.length; i += 100) {
    const parte = datos.slice(i, i + 100);
    if (sinRespuesta) {
      await destino.writeValueWithoutResponse(parte);
      await pausa(20);
    } else {
      await destino.writeValueWithResponse(parte);
    }
  }
}

// --- Envío ----------------------------------------------------------------------------

export async function enviarBytes(tipo: Exclude<TipoConexion, "navegador">, datos: Uint8Array, baudios: number) {
  if (!disponible(tipo)) throw new Error("Este navegador no permite esa conexión. Usa Chrome o Edge, o elige «Navegador».");
  if (tipo === "serial") return enviarSerial(datos, baudios);
  if (tipo === "usb") return enviarUsb(datos);
  return enviarBluetooth(datos);
}
