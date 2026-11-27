import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ErrorApi, api } from "../api/cliente";
import type { Usuario } from "../api/tipos";

export const CLAVE_SESION = ["sesion"] as const;

/** Usuario con sesión abierta, o null si no hay sesión. */
export function useSesion() {
  return useQuery({
    queryKey: CLAVE_SESION,
    queryFn: async (): Promise<Usuario | null> => {
      try {
        return await api<Usuario>("/auth/me");
      } catch (e) {
        if (e instanceof ErrorApi && e.estado === 401) return null;
        throw e;
      }
    },
    staleTime: Infinity,
    retry: false,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (datos: { usuario: string; clave: string }) =>
      api<Usuario>("/auth/login", "POST", datos),
    onSuccess: (usuario) => qc.setQueryData(CLAVE_SESION, usuario),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("/auth/logout", "POST"),
    onSettled: () => {
      qc.clear(); // no dejar datos del usuario anterior en memoria
      qc.setQueryData(CLAVE_SESION, null);
    },
  });
}
