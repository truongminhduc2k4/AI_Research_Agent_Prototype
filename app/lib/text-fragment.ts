function encodeTextFragmentPart(value: string): string {
  return encodeURIComponent(value).replace(/-/g, "%2D");
}

/**
 * Append a WICG URL Text Fragment (#:~:text=...) to an HTTPS URL for a verified
 * verbatim quote so browsers jump to the cited passage.
 */
export function buildTextFragmentUrl(baseUrl: string, quote?: string): string {
  if (!quote) return baseUrl;
  const clean = quote.trim().replace(/\s+/g, " ");
  if (!clean) return baseUrl;

  const words = clean.split(" ");
  if (words.length < 3 && clean.length < 15) return baseUrl;

  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== "https:") return baseUrl;

    const directive =
      words.length <= 10
        ? `text=${encodeTextFragmentPart(clean)}`
        : `text=${encodeTextFragmentPart(words.slice(0, 4).join(" "))},${encodeTextFragmentPart(words.slice(-4).join(" "))}`;

    const [urlWithoutHash] = baseUrl.split("#");
    const hashBase = parsed.hash.split(":~:")[0];
    const prefix = hashBase || "#";
    return `${urlWithoutHash}${prefix}:~:${directive}`;
  } catch {
    return baseUrl;
  }
}
