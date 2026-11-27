import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";

import { api } from "../api/cliente";
import type { Ajustes as TipoAjustes } from "../api/tipos";
import { AreaTexto, Aviso, Boton, Campo, Cargando, Encabezado, Tarjeta } from "../componentes/ui";

export default function Ajustes() {
  const consulta = useQuery({ queryKey: ["ajustes"], queryFn: () => api<TipoAjustes>("/ajustes") });

  return (
    <>
      <Encabezado titulo="Ajustes" descripcion="Datos del negocio que salen en los tickets impresos." />
      {consulta.isPending && <Cargando />}
      {consulta.isError && <Aviso>{consulta.error.message}</Aviso>}
      {consulta.data && <Formulario inicial={consulta.data} />}
    </>
  );
}

function Formulario({ inicial }: { inicial: TipoAjustes }) {
  const qc = useQueryClient();
  const [datos, setDatos] = useState(inicial);
  const guardar = useMutation({
    mutationFn: (d: TipoAjustes) => api<TipoAjustes>("/ajustes", "PUT", d),
    onSuccess: (d) => {
      qc.setQueryData(["ajustes"], d);
      qc.setQueryData(["negocio-publico"], { nombre: d.nombre });
    },
  });

  function campo<K extends keyof TipoAjustes>(clave: K) {
    return {
      value: datos[clave],
      onChange: (e: { target: { value: string } }) => {
        guardar.reset();
        const valor = typeof inicial[clave] === "number" ? Number(e.target.value) : e.target.value;
        setDatos((d) => ({ ...d, [clave]: valor }));
      },
    };
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    guardar.mutate(datos);
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <Tarjeta className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Nombre del negocio" required maxLength={120} {...campo("nombre")} />
        <Campo etiqueta="Eslogan" maxLength={120} {...campo("eslogan")} />
        <Campo etiqueta="Dirección" maxLength={120} {...campo("direccion")} />
        <Campo etiqueta="Ciudad" maxLength={120} {...campo("ciudad")} />
        <Campo etiqueta="Teléfonos" maxLength={120} {...campo("telefonos")} />
        <Campo etiqueta="NIT" maxLength={40} {...campo("nit")} />
        <Campo etiqueta="Responsable" maxLength={120} {...campo("responsable")} />
        <Campo
          etiqueta="Alerta de stock bajo"
          type="number"
          min={0}
          max={50}
          inputMode="numeric"
          ayuda="Productos con esta cantidad o menos aparecen en la alerta del inicio."
          {...campo("umbral_stock_bajo")}
        />
        <div className="sm:col-span-2">
          <AreaTexto etiqueta="Nota legal del recibo" maxLength={4000} rows={6} {...campo("nota_legal")} />
        </div>
      </Tarjeta>
      {guardar.isError && <Aviso>{guardar.error.message}</Aviso>}
      {guardar.isSuccess && <Aviso tipo="exito">Ajustes guardados.</Aviso>}
      <Boton type="submit" cargando={guardar.isPending} className="self-start">
        Guardar ajustes
      </Boton>
    </form>
  );
}
