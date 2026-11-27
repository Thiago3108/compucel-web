/** Unidades en stock: rojo si se agotó, ámbar si está en el umbral de stock bajo. */
export default function BadgeStock({ stock, umbral }: { stock: number; umbral: number }) {
  const estilo =
    stock === 0
      ? "bg-red-100 text-red-800"
      : stock <= umbral
        ? "bg-amber-100 text-amber-800"
        : "bg-slate-100 text-slate-700";
  return (
    <span className={`inline-flex min-w-12 justify-center rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums ${estilo}`} title="Unidades en stock">
      {stock}
    </span>
  );
}
