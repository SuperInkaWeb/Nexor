import { Auth0Client } from "@auth0/nextjs-auth0/server";

/**
 * Identificador de la API del Centro de Control en Auth0 (Applications › APIs).
 * Si está definida, el ingreso pide tokens de acceso para esta API y el
 * backend acepta "Authorization: Bearer <token>" solo si el token es para ella.
 * Tokens de otras APIs del mismo Auth0 (por ejemplo la de PyxisBot) se rechazan.
 */
export function audienciaApi() {
  return process.env.AUTH0_AUDIENCE?.trim() || undefined;
}

/** Emisor de los tokens: https://<AUTH0_DOMAIN>/ */
export function emisorAuth0() {
  const dominio = process.env.AUTH0_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return dominio ? `https://${dominio}/` : undefined;
}

// Lee AUTH0_DOMAIN, AUTH0_CLIENT_ID, AUTH0_CLIENT_SECRET, AUTH0_SECRET y
// APP_BASE_URL del entorno. Rutas automáticas: /auth/login, /auth/logout,
// /auth/callback, /auth/profile.
const audience = audienciaApi();

export const auth0 = new Auth0Client({
  authorizationParameters: {
    scope: "openid profile email",
    // Pantalla de ingreso en español
    ui_locales: "es",
    // El tenant de Auth0 se comparte con otras páginas (por ejemplo PyxisBot) y
    // Auth0 guarda UNA sola sesión para todo el tenant. Pedir siempre el ingreso
    // evita entrar con la cuenta que se usó en otra página.
    prompt: "login",
    ...(audience ? { audience } : {}),
  },
  session: {
    rolling: true,
    inactivityDuration: 60 * 60 * 8, // un turno de trabajo
    absoluteDuration: 60 * 60 * 24,
  },
});
