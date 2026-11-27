import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";

import { api } from "../api/cliente";
import { ETIQUETA_ROL, type Usuario } from "../api/tipos";
import { CLAVE_SESION } from "../auth/sesion";
import { Aviso, Boton, Campo, Encabezado, Tarjeta } from "../componentes/ui";

export default function MiCuenta({ usuario }: { usuario: Usuario }) {
  const qc = useQueryClient();
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetida, setRepetida] = useState("");
  const [errorLocal, setErrorLocal] = useState("");

  const cambiar = useMutation({
    mutationFn: () => api<Usuario>("/auth/cambiar-clave", "POST", { clave_actual: actual, clave_nueva: nueva }),
    onSuccess: (u) => {
      qc.setQueryData(CLAVE_SESION, u);
      setActual("");
      setNueva("");
      setRepetida("");
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setErrorLocal("");
    cambiar.reset();
    if (nueva !== repetida) {
      setErrorLocal("Las claves nuevas no coinciden");
      return;
    }
    cambiar.mutate();
  }

  return (
    <>
      <Encabezado titulo="Mi cuenta" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-slate-500">Nombre</dt>
            <dd className="font-medium">{usuario.nombre}</dd>
            <dt className="text-slate-500">Usuario</dt>
            <dd className="font-medium">{usuario.usuario}</dd>
            <dt className="text-slate-500">Rol</dt>
            <dd className="font-medium">{ETIQUETA_ROL[usuario.rol]}</dd>
          </dl>
        </Tarjeta>
        <Tarjeta>
          <form onSubmit={enviar} className="flex flex-col gap-4">
            <h2 className="font-semibold">Cambiar clave</h2>
            <Campo etiqueta="Clave actual" type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} required />
            <Campo etiqueta="Clave nueva" type="password" autoComplete="new-password" minLength={8} ayuda="Mínimo 8 caracteres" value={nueva} onChange={(e) => setNueva(e.target.value)} required />
            <Campo etiqueta="Repite la clave nueva" type="password" autoComplete="new-password" value={repetida} onChange={(e) => setRepetida(e.target.value)} required />
            {(errorLocal || cambiar.isError) && <Aviso>{errorLocal || cambiar.error?.message}</Aviso>}
            {cambiar.isSuccess && <Aviso tipo="exito">Clave cambiada. Se cerró la sesión en tus otros dispositivos.</Aviso>}
            <Boton type="submit" cargando={cambiar.isPending} className="self-start">
              Guardar clave
            </Boton>
          </form>
        </Tarjeta>
      </div>
    </>
  );
}
