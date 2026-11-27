import { useEffect, useState } from "react";

/** Devuelve `valor` cuando lleva `ms` sin cambiar (para no buscar en cada tecla). */
export function useRetardado<T>(valor: T, ms = 250): T {
  const [retardado, setRetardado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setRetardado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return retardado;
}
