import { buildProductLinkBlock } from "../affiliate-links.js";
import { YOUTUBE_DESCRIPTION_MAX_BYTES } from "../youtube-snippet.js";
import type { AchadosProduct } from "./achados-product.js";
import type { AchadosScript } from "./achados-script.js";

export interface AchadosCopy {
  readonly title: string;
  readonly description: string;
  readonly pinnedComment: string;
}

const slug = (text: string): string =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Cuts the text (never the top block) so the whole description fits YouTube's byte limit. */
function fitBytes(text: string, room: number): string {
  let bytes = 0;
  let out = "";
  for (const char of text) {
    bytes += Buffer.byteLength(char, "utf8");
    if (bytes > room) break;
    out += char;
  }
  return out.trimEnd();
}

/**
 * Title, description and pinned comment for local review: the disclosure and the affiliate link
 * open the description, the features follow verbatim, and a price appears only as the owner saw it.
 */
export function buildAchadosCopy(product: AchadosProduct, script: AchadosScript): AchadosCopy {
  const top = buildProductLinkBlock(product.name, product.affiliateUrl);
  const price = product.price
    ? `\n\n💰 Preço que eu vi: ${product.price.text}${product.price.seenAt ? ` em ${product.price.seenAt}` : ""}${product.price.seenOn ? ` (${product.price.seenOn})` : ""}. Preço muda: confira no link.`
    : "";
  const tags = ["#achados", "#achadinhos", `#${slug(product.category)}`, "#shorts"].filter((t) => t.length > 1);
  const body = `${product.features.map((f) => `• ${f}`).join("\n")}${price}\n\n${tags.join(" ")}`;
  const room = YOUTUBE_DESCRIPTION_MAX_BYTES - Buffer.byteLength(`${top}\n\n`, "utf8");
  return {
    title: `${script.title} #achados`.slice(0, 100),
    description: `${top}\n\n${fitBytes(body, room)}`,
    pinnedComment: `🛒 ${product.name} → ${product.affiliateUrl}\nPublicidade · link de afiliado.`,
  };
}
