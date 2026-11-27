import { Link } from "react-router";

import { Encabezado, Tarjeta } from "../componentes/ui";

export default function NoEncontrada() {
  return (
    <>
      <Encabezado titulo="Página no encontrada" />
      <Tarjeta>
        <Link to="/" className="font-medium text-marca hover:underline">
          Volver al inicio
        </Link>
      </Tarjeta>
    </>
  );
}
