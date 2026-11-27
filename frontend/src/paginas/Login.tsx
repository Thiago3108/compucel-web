import { type FormEvent, useState } from "react";

import { useLogin } from "../auth/sesion";
import { Aviso, Boton, Campo } from "../componentes/ui";

export default function Login({ negocio }: { negocio: string }) {
  const login = useLogin();
  const [usuario, setUsuario] = useState("");
  const [clave, setClave] = useState("");

  function enviar(e: FormEvent) {
    e.preventDefault();
    login.mutate({ usuario, clave });
  }

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <form onSubmit={enviar} className="flex w-full max-w-sm flex-col gap-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-col items-center gap-2 pb-2 text-center">
          <img src="/icono.svg" alt="" className="size-14" />
          <h1 className="text-xl font-semibold">{negocio || "Taller"}</h1>
          <p className="text-sm text-slate-500">Ingresa con tu usuario</p>
        </div>
        <Campo
          etiqueta="Usuario"
          value={usuario}
          onChange={(e) => setUsuario(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          autoFocus
        />
        <Campo
          etiqueta="Clave"
          type="password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          autoComplete="current-password"
          required
        />
        {login.isError && <Aviso>{login.error.message}</Aviso>}
        <Boton type="submit" cargando={login.isPending} className="mt-2 w-full">
          Entrar
        </Boton>
      </form>
    </div>
  );
}
