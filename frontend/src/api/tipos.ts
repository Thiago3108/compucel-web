/** Tipos que devuelve la API (espejo de app/schemas). */

export type Rol = "ADMIN" | "EMPLEADO";

export interface Usuario {
  id: number;
  nombre: string;
  usuario: string;
  rol: Rol;
  activo: boolean;
  creado_en: string;
}

export interface Ajustes {
  nombre: string;
  eslogan: string;
  direccion: string;
  ciudad: string;
  telefonos: string;
  nit: string;
  responsable: string;
  nota_legal: string;
  umbral_stock_bajo: number;
}

export interface Pagina<T> {
  items: T[];
  total: number;
}

export interface Producto {
  id: number;
  nombre: string;
  descripcion: string;
  /** null para los empleados: solo el admin ve costos. */
  costo: number | null;
  precio_venta: number;
  stock: number;
  ubicacion: string;
  codigo_barras: string | null;
  activo: boolean;
  creado_en: string;
}

export interface ResumenInventario {
  productos: number;
  unidades: number;
  stock_bajo: number;
  umbral_stock_bajo: number;
  valor_costo: number | null;
}

export type TipoMovimiento = "ENTRADA" | "SALIDA";

export interface Movimiento {
  id: number;
  fecha: string;
  tipo: TipoMovimiento;
  cantidad: number;
  razon: string;
  producto_id: number;
  producto_nombre: string;
  usuario_nombre: string | null;
}

export interface PaginaMovimientos extends Pagina<Movimiento> {
  entradas: number;
  salidas: number;
}

export type EstadoRecibo = "SIN_ARREGLAR" | "ARREGLADO" | "ENTREGADO";

export const ETIQUETA_ESTADO: Record<EstadoRecibo, string> = {
  SIN_ARREGLAR: "Sin arreglar",
  ARREGLADO: "Arreglado",
  ENTREGADO: "Entregado",
};

export interface Recibo {
  id: number;
  nombre_cliente: string;
  telefono_cliente: string;
  cedula_cliente: string;
  referencia_celular: string;
  procedimiento: string;
  clave_dispositivo: string | null;
  precio: number;
  abono: number;
  fecha_registro: string;
  fecha_entrega_estimada: string;
  estado: EstadoRecibo;
  fecha_arreglado: string | null;
  fecha_entrega_real: string | null;
  usuario_nombre: string | null;
}

export interface ReciboDetalle extends Recibo {
  factura_id: number | null;
  hermanos: { id: number; referencia_celular: string; estado: EstadoRecibo }[];
}

export interface PaginaRecibos extends Pagina<Recibo> {
  conteos: Record<EstadoRecibo, number>;
}

export interface ClienteSugerido {
  nombre: string;
  telefono: string;
  cedula: string;
  ultima_visita: string;
  visitas: number;
}

export interface FacturaResumen {
  id: number;
  fecha: string;
  nombre_cliente: string;
  total: number;
  abono_aplicado: number;
  a_pagar: number;
  recibo_id: number | null;
  usuario_nombre: string | null;
}

export interface ArticuloFactura {
  producto_id: number;
  nombre: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
  costo_unitario: number | null;
}

export interface Factura extends FacturaResumen {
  cedula_cliente: string;
  servicio: number;
  descripcion_servicio: string | null;
  recibo_referencia: string | null;
  articulos: ArticuloFactura[];
}

export interface PaginaFacturas extends Pagina<FacturaResumen> {
  suma_total: number;
}

export interface LineaPedido {
  id: number;
  nombre: string;
  cantidad: number;
  costo_unitario: number;
  precio_venta: number;
  subtotal: number;
  marcado: boolean;
  producto_id: number | null;
  codigo_barras: string | null;
  /** Stock actual del producto en inventario; null = producto nuevo (se crea al recibir). */
  stock_actual: number | null;
}

export interface ListaPedido {
  items: LineaPedido[];
  total: number;
}

export interface PedidoResumen {
  id: number;
  fecha: string;
  proveedor: string;
  total: number;
  lineas: number;
  usuario_nombre: string | null;
}

export interface PedidoDetalle extends PedidoResumen {
  items: LineaPedido[];
}

export interface Inicio {
  reparaciones: {
    sin_arreglar: number;
    arreglados: number;
    vencidos: number;
    terminados_hoy: number;
    entregados_hoy: number;
  };
  umbral_stock_bajo: number;
  stock_bajo_total: number;
  stock_bajo: { id: number; nombre: string; stock: number; en_pedido: boolean | null }[];
  ingresos: { hoy: number; semana: number; por_dia: { fecha: string; total: number }[] } | null;
  por_pedir: number | null;
  ultimos_pedidos: PedidoResumen[] | null;
}

export interface HistorialCliente {
  nombre: string;
  telefono: string;
  cedula: string;
  recibos: Recibo[];
  facturas: FacturaResumen[];
  total_facturado: number;
}

// --- Informes (solo admin) ---

export interface InformeVentas {
  desde: string;
  hasta: string;
  agrupacion: "dia" | "semana" | "mes";
  resumen: {
    total: number;
    facturas: number;
    ticket_promedio: number;
    productos: number;
    servicios: number;
    costo: number;
    ganancia: number;
    margen: number;
    lineas_sin_costo: number;
  };
  total_periodo_anterior: number;
  serie: { periodo: string; total: number; ganancia: number; facturas: number }[];
}

export interface ProductoVendido {
  producto_id: number;
  nombre: string;
  unidades: number;
  ingresos: number;
  ganancia: number;
  stock_actual: number;
  activo: boolean;
}

export interface InformeEstancados {
  dias: number;
  valor_inmovilizado: number;
  productos: {
    producto_id: number;
    nombre: string;
    stock: number;
    costo: number;
    valor_inmovilizado: number;
    ultima_salida: string | null;
    dias_sin_salida: number | null;
    ubicacion: string;
  }[];
}

export interface InformeReparaciones {
  recibidos: number;
  arreglados: number;
  entregados: number;
  entregados_cobrados: number;
  entregados_sin_cobro: number;
  ingresos: number;
  horas_promedio_reparacion: number | null;
  arreglados_a_tiempo: number;
  porcentaje_a_tiempo: number | null;
  pendientes_vencidos: number;
  sin_recoger: {
    recibo_id: number;
    nombre_cliente: string;
    telefono_cliente: string;
    referencia_celular: string;
    dias_desde_arreglado: number;
    saldo: number;
  }[];
}

export interface EmpleadoInforme {
  usuario_id: number;
  nombre: string;
  activo: boolean;
  facturas: number;
  vendido: number;
  ganancia: number;
  recibos_recibidos: number;
}

export interface ClienteTop {
  nombre: string;
  telefono: string;
  compras: number;
  total: number;
  equipos: number;
  ultima_visita: string;
}

export const ETIQUETA_ROL: Record<Rol, string> = {
  ADMIN: "Administrador",
  EMPLEADO: "Empleado",
};
