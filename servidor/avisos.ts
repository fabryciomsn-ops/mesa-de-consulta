// Avisos na tela do celular (Supabase Edge Function "avisos").
// O aplicativo manda os avisos já cifrados para cada aparelho; aqui só se guarda a hora e se entrega.
const ORIGEM = Deno.env.get("ORIGEM") ?? "https://fabryciomsn-ops.github.io";
// SHA-256 do código de acesso, o mesmo das outras funções
const ACESSO = "14b31906ff01db2fae07c05b52d3b270aadf991adfc70607a7319338918c0b60";
const cab = {
  "Access-Control-Allow-Origin": ORIGEM,
  "Access-Control-Allow-Headers": "content-type, x-acesso",
  "Access-Control-Allow-Methods": "POST",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const sai = (d: unknown, status = 200) => Response.json(d, { status, headers: cab });
const hex = async (t: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const igual = (a: string, b: string) => {
  let d = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) d |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  return d === 0;
};
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const novas = Deno.env.get("SUPABASE_SECRET_KEYS");
const K = (novas && JSON.parse(novas).default) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const banco = async (c: string, method = "GET", body?: unknown) => {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + c, {
    method,
    headers: { apikey: K, "Content-Type": "application/json", ...(K.startsWith("eyJ") ? { Authorization: "Bearer " + K } : {}), Prefer: "return=representation,resolution=ignore-duplicates" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw new Error("banco " + r.status);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};

type Cfg = { pub: string; priv: JsonWebKey; ronda: string };
const cfg = async (): Promise<Cfg> => {
  const [c] = await banco("avisos_cfg?select=pub,priv,ronda");
  if (c.pub) return c;
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const pub = b64u(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey)));
  await banco("avisos_cfg?pub=is.null", "PATCH", { pub, priv: await crypto.subtle.exportKey("jwk", k.privateKey) });
  return (await banco("avisos_cfg?select=pub,priv,ronda"))[0];
};

// só entrega nos serviços oficiais de aviso dos navegadores
const SERVICOS = /^(web\.push\.apple\.com|([\w-]+\.)+push\.apple\.com|fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)+notify\.windows\.com)$/;
const epok = (e: unknown): e is string => {
  try {
    const u = new URL(e as string);
    return typeof e === "string" && e.length < 1500 && u.protocol === "https:" && !u.port && !u.username && SERVICOS.test(u.hostname);
  } catch {
    return false;
  }
};
const cok = (c: unknown): c is string => typeof c === "string" && c.length < 5600 && /^[A-Za-z0-9+/]+=*$/.test(c);

const entrega = async (ep: string, c: string, k: Cfg) => {
  const e = new TextEncoder(), p = (o: unknown) => b64u(e.encode(JSON.stringify(o)));
  const t = p({ typ: "JWT", alg: "ES256" }) + "." + p({ aud: new URL(ep).origin, exp: Math.floor(Date.now() / 1e3) + 43200, sub: Deno.env.get("SUPABASE_URL") });
  const pk = await crypto.subtle.importKey("jwk", k.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const s = b64u(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pk, e.encode(t))));
  const r = await fetch(ep, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `vapid t=${t}.${s}, k=${k.pub}`, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "43200", Urgency: "high" },
    body: Uint8Array.from(atob(c), (x) => x.charCodeAt(0)),
  });
  const m = r.ok ? "" : (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 120);
  if (!r.ok) console.error("aviso", r.status, new URL(ep).hostname, m);
  return { s: r.status, m };
};
const morreu = (ep: string) =>
  Promise.all([banco("avisos_mortos", "POST", { ep }), banco("avisos?ep=eq." + encodeURIComponent(ep), "DELETE")]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cab });
  if (req.method !== "POST") return sai({ e: "metodo" }, 405);
  const p = await req.json().catch(() => null);
  try {
    if (p?.acao === "ronda") {
      const k = await cfg();
      if (!igual(req.headers.get("x-ronda") ?? "", k.ronda)) return sai({ e: "acesso" }, 401);
      const L = (await banco("rpc/avisos_pega", "POST", {})) as { ep: string; c: string; t: number }[];
      let n = 0;
      await Promise.all(L.map(async (x) => {
        const { s } = await entrega(x.ep, x.c, k).catch(() => ({ s: 0 }));
        if (s >= 200 && s < 300) n++;
        else if (s === 404 || s === 410) await morreu(x.ep);
        else if (x.t < 3) await banco("avisos", "POST", { quando: new Date(Date.now() + 24e4).toISOString(), ep: x.ep, c: x.c, t: x.t + 1 });
      }));
      return sai({ n });
    }
    if (!igual(await hex(req.headers.get("x-acesso") ?? ""), ACESSO)) return sai({ e: "acesso" }, 401);
    if (p?.acao === "chave") return sai({ pub: (await cfg()).pub });
    if (p?.acao === "agenda") {
      const a = p.itens;
      if (!Array.isArray(a) || a.length > 600 || !a.every((x) => Number.isSafeInteger(x?.q) && x.q > 0 && x.q < 4e12 && epok(x.ep) && cok(x.c))) return sai({ e: "pedido" }, 400);
      return sai({ mortos: await banco("rpc/avisos_troca", "POST", { itens: a.map((x) => ({ q: x.q, ep: x.ep, c: x.c })) }) });
    }
    if (p?.acao === "teste") {
      if (!epok(p.ep) || !cok(p.c)) return sai({ e: "pedido" }, 400);
      const { s, m } = await entrega(p.ep, p.c, await cfg());
      if (s === 404 || s === 410) await morreu(p.ep);
      return sai({ s, m });
    }
    return sai({ e: "pedido" }, 400);
  } catch (e) {
    console.error(String((e as Error)?.message ?? e).slice(0, 80));
    return sai({ e: "banco" }, 503);
  }
});
