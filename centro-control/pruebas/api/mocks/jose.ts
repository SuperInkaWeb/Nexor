// Doble de prueba de jose: un token de prueba tiene la forma "jwt~<sub>~<audience>~<issuer>".
export function createRemoteJWKSet(url: URL) {
  return { url: String(url) };
}

export async function jwtVerify(token: string, _jwks: unknown, opciones: { issuer: string; audience: string }) {
  const [tipo, sub, aud, iss] = token.split("~");
  if (tipo !== "jwt") throw new Error("token mal formado");
  if (iss !== opciones.issuer) throw new Error("emisor inválido");
  if (aud !== opciones.audience) throw new Error("audiencia inválida");
  return { payload: { sub, aud, iss } };
}
