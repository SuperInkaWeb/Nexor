// Sustituto de next/headers: las pruebas fijan las cookies en globalThis.__cookies
export async function cookies() {
  const c: Record<string, string> = (globalThis as any).__cookies ?? {};
  return { get: (n: string) => (n in c ? { name: n, value: c[n] } : undefined) };
}
