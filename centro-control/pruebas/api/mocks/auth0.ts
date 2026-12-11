export class Auth0Client {
  constructor(_o?: any) {}
  async getSession() { return (globalThis as any).__sesion ?? null; }
  async middleware() { return new Response(null); }
}
