import { Encabezado, Tarjeta } from "../componentes/ui";

export default function Proximamente({ titulo, fase }: { titulo: string; fase: number }) {
  return (
    <>
      <Encabezado titulo={titulo} />
      <Tarjeta>
        <p className="text-slate-600">Esta sección se construye en la Fase {fase}.</p>
      </Tarjeta>
    </>
  );
}
