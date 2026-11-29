import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { api } from "./api/cliente";
import { useSesion } from "./auth/sesion";
import Layout from "./componentes/Layout";
import { Aviso, Boton, Cargando } from "./componentes/ui";
import Ajustes from "./paginas/Ajustes";
import Cliente from "./paginas/Cliente";
import DetalleFactura from "./paginas/facturas/DetalleFactura";
import Facturas from "./paginas/facturas/Facturas";
import FormFactura from "./paginas/facturas/FormFactura";
import Impresora from "./paginas/Impresora";
import Informes from "./paginas/informes/Informes";
import Inicio from "./paginas/Inicio";
import Login from "./paginas/Login";
import Inventario from "./paginas/inventario/Inventario";
import MiCuenta from "./paginas/MiCuenta";
import Movimientos from "./paginas/Movimientos";
import NoEncontrada from "./paginas/NoEncontrada";
import Pedidos from "./paginas/pedidos/Pedidos";
import CobrarRecibo from "./paginas/recibos/CobrarRecibo";
import DetalleRecibo from "./paginas/recibos/DetalleRecibo";
import FormRecibo from "./paginas/recibos/FormRecibo";
import Recibos from "./paginas/recibos/Recibos";
import Usuarios from "./paginas/Usuarios";

export function useNombreNegocio() {
  return useQuery({
    queryKey: ["negocio-publico"],
    queryFn: () => api<{ nombre: string }>("/ajustes/publico"),
    staleTime: 5 * 60_000,
  }).data?.nombre;
}

export default function App() {
  const sesion = useSesion();
  const negocio = useNombreNegocio() ?? "";

  useEffect(() => {
    if (negocio) document.title = negocio;
  }, [negocio]);

  if (sesion.isPending) return <Cargando texto="Conectando…" />;
  if (sesion.isError) {
    return (
      <div className="mx-auto mt-20 flex max-w-sm flex-col gap-3 p-4">
        <Aviso>{sesion.error.message}</Aviso>
        <Boton onClick={() => sesion.refetch()}>Reintentar</Boton>
      </div>
    );
  }

  const usuario = sesion.data;
  if (!usuario) return <Login negocio={negocio} />;
  const esAdmin = usuario.rol === "ADMIN";

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout usuario={usuario} negocio={negocio} />}>
          <Route index element={<Inicio usuario={usuario} />} />
          <Route path="recibos" element={<Recibos />} />
          <Route path="recibos/nuevo" element={<FormRecibo />} />
          <Route path="recibos/:id" element={<DetalleRecibo usuario={usuario} />} />
          <Route path="recibos/:id/editar" element={<FormRecibo />} />
          <Route path="recibos/:id/cobrar" element={<CobrarRecibo />} />
          <Route path="facturas" element={<Facturas />} />
          <Route path="facturas/nueva" element={<FormFactura />} />
          <Route path="facturas/:id" element={<DetalleFactura usuario={usuario} />} />
          <Route path="facturas/:id/editar" element={esAdmin ? <FormFactura /> : <Navigate to="/facturas" replace />} />
          <Route path="inventario" element={<Inventario usuario={usuario} />} />
          <Route path="pedidos" element={esAdmin ? <Pedidos /> : <Navigate to="/" replace />} />
          <Route path="informes" element={esAdmin ? <Informes /> : <Navigate to="/" replace />} />
          <Route path="clientes" element={<Cliente />} />
          <Route path="movimientos" element={<Movimientos />} />
          <Route path="impresora" element={<Impresora />} />
          <Route path="mi-cuenta" element={<MiCuenta usuario={usuario} />} />
          <Route path="usuarios" element={esAdmin ? <Usuarios yo={usuario} /> : <Navigate to="/" replace />} />
          <Route path="ajustes" element={esAdmin ? <Ajustes /> : <Navigate to="/" replace />} />
          <Route path="*" element={<NoEncontrada />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
