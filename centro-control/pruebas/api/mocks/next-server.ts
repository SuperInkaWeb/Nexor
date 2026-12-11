export class NextResponse extends Response {
  static json(b: any, i?: any) {
    const r: any = new Response(JSON.stringify(b), { status: i?.status ?? 200, headers: { "content-type": "application/json" } });
    r.cookies = { set: (n: string, v: string) => { ((globalThis as any).__cookiesFijadas ??= {})[n] = v; } };
    return r;
  }
}
