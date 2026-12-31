// Nuvem dos modelos (Supabase Edge Function "nuvem").
// Recebe e devolve só texto já cifrado no aparelho; aqui não existe a chave para ler.
// Só atende quem abriu o aplicativo com a senha (código de acesso dentro do pacote cifrado).
const ORIGEM = Deno.env.get("ORIGEM") ?? "https://fabryciomsn-ops.github.io";
// SHA-256 do código de acesso, o mesmo da função "assistente"
const ACESSO = "14b31906ff01db2fae07c05b52d3b270aadf991adfc70607a7319338918c0b60";
const cab = {
  "Access-Control-Allow-Origin": ORIGEM,
  "Access-Control-Allow-Headers": "content-type, x-acesso",
  "Access-Control-Allow-Methods": "POST",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const erro = (status: number, e: string) => Response.json({ e }, { status, headers: cab });

const confere = async (t: string) => {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  let d = 0;
  for (let i = 0; i < 32; i++) d |= h[i] ^ parseInt(ACESSO.slice(i * 2, i * 2 + 2), 16);
  return d === 0;
};

type Item = { i: string; m: number; c: string };
const num = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const valida = (a: unknown): a is Item[] =>
  Array.isArray(a) && a.length <= 500 && new Set(a.map((x) => x?.i)).size === a.length &&
  a.every((x) => typeof x?.i === "string" && /^[\w-]{1,80}$/.test(x.i) && num(x.m) && typeof x.c === "string" && x.c.length <= 1_500_000);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cab });
  if (req.method !== "POST") return erro(405, "metodo");
  if (!(await confere(req.headers.get("x-acesso") ?? ""))) return erro(401, "acesso");
  const p = await req.json().catch(() => null);
  if (!num(p?.desde) || !valida(p?.itens)) return erro(400, "pedido");
  const novas = Deno.env.get("SUPABASE_SECRET_KEYS");
  const k = (novas && JSON.parse(novas).default) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/nuvem_troca", {
    method: "POST",
    headers: { apikey: k, "Content-Type": "application/json", ...(k.startsWith("eyJ") ? { Authorization: "Bearer " + k } : {}) },
    body: JSON.stringify({ desde: p.desde, itens: p.itens.map(({ i, m, c }: Item) => ({ i, m, c })) }),
  });
  if (!r.ok) {
    console.error("nuvem", r.status);
    return erro(503, "banco");
  }
  return new Response(r.body, { headers: { ...cab, "Content-Type": "application/json" } });
});
