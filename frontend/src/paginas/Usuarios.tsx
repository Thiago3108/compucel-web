import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Pencil, Plus, UserCheck, UserX } from "lucide-react";
import { type FormEvent, useState } from "react";

import { api } from "../api/cliente";
import { ETIQUETA_ROL, type Rol, type Usuario } from "../api/tipos";
import { Aviso, Boton, Campo, Cargando, Dialogo, Encabezado, Selector, Tarjeta } from "../componentes/ui";

const CLAVE_LISTA = ["usuarios"];

type Modal = { tipo: "nuevo" } | { tipo: "editar"; usuario: Usuario } | { tipo: "clave"; usuario: Usuario } | null;

export default function Usuarios({ yo }: { yo: Usuario }) {
  const qc = useQueryClient();
  const lista = useQuery({ queryKey: CLAVE_LISTA, queryFn: () => api<Usuario[]>("/usuarios") });
  const [modal, setModal] = useState<Modal>(null);

  const cambiarActivo = useMutation({
    mutationFn: (u: Usuario) => api<Usuario>(`/usuarios/${u.id}`, "PATCH", { activo: !u.activo }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CLAVE_LISTA }),
  });

  const cerrar = () => setModal(null);

  return (
    <>
      <Encabezado
        titulo="Usuarios"
        descripcion="Quién puede entrar al sistema. Los usuarios no se borran: se desactivan."
        accion={
          <Boton onClick={() => setModal({ tipo: "nuevo" })}>
            <Plus className="size-4" aria-hidden /> Nuevo usuario
          </Boton>
        }
      />
      {lista.isPending && <Cargando />}
      {lista.isError && <Aviso>{lista.error.message}</Aviso>}
      {cambiarActivo.isError && <Aviso>{cambiarActivo.error.message}</Aviso>}

      {lista.data && (
        <Tarjeta className="p-0 sm:p-0">
          <ul className="divide-y divide-slate-200">
            {lista.data.map((u) => (
              <li key={u.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 ${u.activo ? "" : "opacity-60"}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {u.nombre} {u.id === yo.id && <span className="text-sm font-normal text-slate-500">(tú)</span>}
                  </p>
                  <p className="text-sm text-slate-500">@{u.usuario}</p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${u.rol === "ADMIN" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}
                >
                  {ETIQUETA_ROL[u.rol]}
                </span>
                {!u.activo && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">Inactivo</span>}
                <div className="flex gap-1">
                  <Boton variante="fantasma" className="px-2" title="Editar" aria-label={`Editar a ${u.nombre}`} onClick={() => setModal({ tipo: "editar", usuario: u })}>
                    <Pencil className="size-4" />
                  </Boton>
                  <Boton variante="fantasma" className="px-2" title="Restablecer clave" aria-label={`Restablecer clave de ${u.nombre}`} onClick={() => setModal({ tipo: "clave", usuario: u })}>
                    <KeyRound className="size-4" />
                  </Boton>
                  {u.id !== yo.id && (
                    <Boton
                      variante="fantasma"
                      className="px-2"
                      title={u.activo ? "Desactivar" : "Activar"}
                      aria-label={`${u.activo ? "Desactivar" : "Activar"} a ${u.nombre}`}
                      cargando={cambiarActivo.isPending && cambiarActivo.variables?.id === u.id}
                      onClick={() => {
                        if (!u.activo || confirm(`¿Desactivar a ${u.nombre}? Ya no podrá entrar.`)) cambiarActivo.mutate(u);
                      }}
                    >
                      {u.activo ? <UserX className="size-4" /> : <UserCheck className="size-4" />}
                    </Boton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}

      <Dialogo abierto={modal?.tipo === "nuevo"} titulo="Nuevo usuario" alCerrar={cerrar}>
        <FormNuevo alTerminar={cerrar} />
      </Dialogo>
      <Dialogo abierto={modal?.tipo === "editar"} titulo="Editar usuario" alCerrar={cerrar}>
        {modal?.tipo === "editar" && <FormEditar usuario={modal.usuario} esYo={modal.usuario.id === yo.id} alTerminar={cerrar} />}
      </Dialogo>
      <Dialogo abierto={modal?.tipo === "clave"} titulo="Restablecer clave" alCerrar={cerrar}>
        {modal?.tipo === "clave" && <FormClave usuario={modal.usuario} alTerminar={cerrar} />}
      </Dialogo>
    </>
  );
}

function SelectorRol({ valor, alCambiar, disabled }: { valor: Rol; alCambiar: (r: Rol) => void; disabled?: boolean }) {
  return (
    <Selector etiqueta="Rol" value={valor} onChange={(e) => alCambiar(e.target.value as Rol)} disabled={disabled}>
      <option value="EMPLEADO">Empleado: recibos, ventas e inventario</option>
      <option value="ADMIN">Administrador: todo, incluidos costos, usuarios y ajustes</option>
    </Selector>
  );
}

function FormNuevo({ alTerminar }: { alTerminar: () => void }) {
  const qc = useQueryClient();
  const [nombre, setNombre] = useState("");
  const [usuario, setUsuario] = useState("");
  const [clave, setClave] = useState("");
  const [rol, setRol] = useState<Rol>("EMPLEADO");
  const crear = useMutation({
    mutationFn: () => api<Usuario>("/usuarios", "POST", { nombre, usuario, clave, rol }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CLAVE_LISTA });
      alTerminar();
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    crear.mutate();
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <Campo etiqueta="Nombre completo" value={nombre} onChange={(e) => setNombre(e.target.value)} required minLength={2} maxLength={80} autoFocus />
      <Campo
        etiqueta="Usuario para entrar"
        ayuda="Sin espacios. Ej.: ana, luis.perez"
        value={usuario}
        onChange={(e) => setUsuario(e.target.value.toLowerCase())}
        required
        minLength={3}
        maxLength={40}
        pattern="[a-zA-Z0-9._\-]+"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      <Campo etiqueta="Clave inicial" ayuda="Mínimo 8 caracteres. El empleado puede cambiarla en «Mi cuenta»." type="text" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} required minLength={8} />
      <SelectorRol valor={rol} alCambiar={setRol} />
      {crear.isError && <Aviso>{crear.error.message}</Aviso>}
      <Boton type="submit" cargando={crear.isPending}>
        Crear usuario
      </Boton>
    </form>
  );
}

function FormEditar({ usuario, esYo, alTerminar }: { usuario: Usuario; esYo: boolean; alTerminar: () => void }) {
  const qc = useQueryClient();
  const [nombre, setNombre] = useState(usuario.nombre);
  const [rol, setRol] = useState<Rol>(usuario.rol);
  const editar = useMutation({
    mutationFn: () => api<Usuario>(`/usuarios/${usuario.id}`, "PATCH", { nombre, rol }),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: CLAVE_LISTA });
      if (esYo) qc.setQueryData(["sesion"], u);
      alTerminar();
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    editar.mutate();
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <Campo etiqueta="Nombre completo" value={nombre} onChange={(e) => setNombre(e.target.value)} required minLength={2} maxLength={80} />
      <SelectorRol valor={rol} alCambiar={setRol} disabled={esYo} />
      {esYo && <p className="text-xs text-slate-500">No puedes quitarte el rol de administrador a ti mismo.</p>}
      {editar.isError && <Aviso>{editar.error.message}</Aviso>}
      <Boton type="submit" cargando={editar.isPending}>
        Guardar
      </Boton>
    </form>
  );
}

function FormClave({ usuario, alTerminar }: { usuario: Usuario; alTerminar: () => void }) {
  const [clave, setClave] = useState("");
  const restablecer = useMutation({
    mutationFn: () => api<Usuario>(`/usuarios/${usuario.id}/restablecer-clave`, "POST", { clave_nueva: clave }),
  });

  if (restablecer.isSuccess) {
    return (
      <div className="flex flex-col gap-4">
        <Aviso tipo="exito">
          Listo. Entrégale la clave nueva a {usuario.nombre}. Sus sesiones abiertas se cerraron.
        </Aviso>
        <Boton onClick={alTerminar}>Cerrar</Boton>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        restablecer.mutate();
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-sm text-slate-600">
        Nueva clave para <strong>{usuario.nombre}</strong> (@{usuario.usuario}).
      </p>
      <Campo etiqueta="Clave nueva" type="text" autoComplete="off" ayuda="Mínimo 8 caracteres" value={clave} onChange={(e) => setClave(e.target.value)} required minLength={8} autoFocus />
      {restablecer.isError && <Aviso>{restablecer.error.message}</Aviso>}
      <Boton type="submit" cargando={restablecer.isPending}>
        Restablecer clave
      </Boton>
    </form>
  );
}
