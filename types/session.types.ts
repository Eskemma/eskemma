// types/session.types.ts

import type { UserRole, SubscriptionPlan, SubscriptionStatus } from "./subscription.types";

/**
 * Datos almacenados en la cookie de sesión de Firebase.
 * Se obtienen al verificar la cookie con adminAuth.verifySessionCookie().
 */
export interface SessionPayload {
  uid: string;
  email: string;
  role: UserRole;
  subscriptionPlan: SubscriptionPlan;
  subscriptionStatus: SubscriptionStatus;
  emailVerified: boolean;
  /** Nombre de usuario SANEADO (`lib/usuario/nombreVisible.ts`), solo para mostrárselo a su dueño. Ausente si no tiene o quedó vacío. Nunca se registra ni se usa como identificador. */
  userName?: string;
  iat: number; // issued at  (Unix timestamp en segundos)
  exp: number; // expires at (Unix timestamp en segundos)
}

/**
 * Resultado de createSession().
 */
export interface CreateSessionResult {
  success: boolean;
  cookieValue?: string;
  error?: string;
}

/**
 * Resultado de getSession().
 */
export interface GetSessionResult {
  session: SessionPayload | null;
  error?: string;
}
