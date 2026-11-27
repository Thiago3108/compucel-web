import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { ErrorApi } from "./api/cliente";
import App from "./App";
import { CLAVE_SESION } from "./auth/sesion";
import "./index.css";

// Si cualquier petición responde 401 (sesión vencida, usuario desactivado o clave
// cambiada en otro dispositivo), se marca la sesión como cerrada y la app vuelve al login.
function alFallar(error: unknown) {
  if (error instanceof ErrorApi && error.estado === 401) {
    queryClient.setQueryData(CLAVE_SESION, null);
  }
}

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: alFallar }),
  mutationCache: new MutationCache({ onError: alFallar }),
  defaultOptions: {
    queries: {
      retry: (fallos, error) => !(error instanceof ErrorApi && error.estado < 500) && fallos < 2,
      refetchOnWindowFocus: true,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
