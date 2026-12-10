// Prévia do link no WhatsApp, Instagram, Facebook, Telegram etc.
// Quando um desses apps "espia" um link do catálogo com ?familia=, ?produto= ou ?colecao=,
// esta função troca o título, a descrição e a foto da prévia pelos da peça.
// Clientes de verdade (navegador) passam direto, sem nenhuma demora.
import type { Context } from "https://edge.netlify.com";

const API = "https://gfxlvsyondbnmpdfwplp.supabase.co/functions/v1/api?action=buscarCatalogo";
const ROBOS = /whatsapp|facebookexternalhit|facebot|meta-externalagent|instagram|twitterbot|telegrambot|slackbot|linkedinbot|discordbot|pinterest|skypeuripreview|googlebot|bingbot|applebot|embedly|vkshare|redditbot/i;

const norm = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const esc = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const brl = (n: number) => "R$ " + n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
function fotoPrevia(u: string) {
  if (!u || u.indexOf("res.cloudinary.com") === -1) return u;
  return u.replace(/\/upload\/q_auto,w_\d+\//, "/upload/").replace("/upload/", "/upload/c_fill,g_auto,w_600,h_600,q_auto,f_jpg/");
}

type Prod = { id: string; familia: string; descricao?: string; cor?: string; foto?: string; preco?: number; precoPromo?: number; saldo?: number };

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const familia = (url.searchParams.get("familia") || "").trim().toUpperCase();
  const produto = (url.searchParams.get("produto") || "").trim().toUpperCase();
  const colecao = norm(url.searchParams.get("colecao"));
  const ua = req.headers.get("user-agent") || "";
  if ((!familia && !produto && !colecao) || !ROBOS.test(ua)) return context.next();

  const pagina = await context.next();
  try {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(API, { signal: ctl.signal });
    clearTimeout(to);
    const j = await r.json();
    const d = j && j.data !== undefined ? j.data : j;
    const prods: Prod[] = (d && d.produtos) || [];
    let titulo = "", descricao = "", foto = "";

    if (familia || produto) {
      let item = produto ? prods.find((p) => String(p.id).toUpperCase() === produto) : undefined;
      const fam = item ? item.familia : familia;
      const daFam = prods.filter((p) => String(p.familia).toUpperCase() === String(fam).toUpperCase() && String(p.familia).toUpperCase() !== "FAM001");
      if (!daFam.length) return pagina;
      const cor = norm(url.searchParams.get("cor"));
      const daCor = cor ? daFam.filter((p) => norm(p.cor) === cor) : [];
      const base = item ? [item] : (daCor.length ? daCor : daFam);
      const comEst = base.filter((p) => (p.saldo || 0) > 0);
      item = (comEst.find((p) => p.foto) || base.find((p) => p.foto) || base[0]);
      const nome = item.descricao || daFam.find((p) => p.descricao)?.descricao || "Peça";
      const mostraCor = (cor || produto) && item.cor && new Set(daFam.map((p) => norm(p.cor))).size > 1;
      titulo = nome + (mostraCor ? " (" + item.cor + ")" : "") + " | USE ELLBA";
      const precos = (comEst.length ? comEst : base).map((p) => (p.precoPromo && p.precoPromo > 0 ? p.precoPromo : p.preco || 0)).filter((x) => x > 0);
      const saldo = daFam.reduce((s, p) => s + (p.saldo || 0), 0);
      descricao = (precos.length ? brl(Math.min(...precos)) + " · " : "") + (saldo > 0 ? "Veja cores e tamanhos e finalize pelo WhatsApp." : "Esgotada no momento. Entre na lista de espera.");
      foto = fotoPrevia(item.foto || "");
      if (!foto) { const det = d.familias && d.familias[fam]; if (det && det.fotos && det.fotos[0]) foto = fotoPrevia(det.fotos[0]); }
    } else {
      const cols = (d && d.vitrine && d.vitrine.colecoes) || [];
      const c = cols.find((x: { id?: string; nome?: string }) => norm(x.id) === colecao || norm(x.nome) === colecao);
      if (!c) return pagina;
      titulo = (c.nome || "Coleção") + " | USE ELLBA";
      descricao = c.versiculo || "Conheça a nova coleção da USE ELLBA.";
      foto = fotoPrevia(c.capa || c.foto || "");
    }

    let html = await pagina.text();
    const troca = (prop: string, valor: string) => {
      const re = new RegExp('<meta property="' + prop + '" content="[^"]*">');
      const tag = '<meta property="' + prop + '" content="' + esc(valor) + '">';
      html = re.test(html) ? html.replace(re, tag) : html.replace("</head>", tag + "\n</head>");
    };
    troca("og:title", titulo);
    troca("og:description", descricao);
    if (foto) { troca("og:image", foto); troca("og:image:width", "600"); troca("og:image:height", "600"); }
    troca("og:url", url.toString());
    html = html.replace(/<title>[^<]*<\/title>/, "<title>" + esc(titulo) + "</title>")
               .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + esc(descricao) + '">');
    const h = new Headers(pagina.headers);
    h.delete("content-length");
    h.set("cache-control", "public, max-age=300");
    return new Response(html, { status: pagina.status, headers: h });
  } catch (_e) {
    return pagina;
  }
};

export const config = { path: "/" };
