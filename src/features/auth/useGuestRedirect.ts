import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "./AuthProvider";
import { safeRedirect } from "./auth-core";

/** Nas telas de entrada/cadastro, quem já tem sessão segue para o destino seguro. */
export function useGuestRedirect(redirect: unknown) {
  const { status } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (status === "signed-in") void navigate({ href: safeRedirect(redirect), replace: true });
  }, [status, redirect, navigate]);
  return status;
}

export function redirectSearch(search: Record<string, unknown>): { redirect?: string } {
  const raw = search["redirect"];
  const value = typeof raw === "string" ? safeRedirect(raw, "") : "";
  return value ? { redirect: value } : {};
}
