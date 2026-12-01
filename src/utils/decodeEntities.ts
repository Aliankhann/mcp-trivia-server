// src/utils/decodeEntities.ts
// Decodes the HTML entities OpenTDB returns (&quot;, &#039;, &eacute;, ...).

const NAMED: Record<string, string> = {
  quot: '"', amp: "&", apos: "'", lt: "<", gt: ">", nbsp: " ", shy: "",
  hellip: "…", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“",
  rdquo: "”", deg: "°", copy: "©", reg: "®", trade: "™", euro: "€",
  pound: "£", yen: "¥", cent: "¢", times: "×", divide: "÷", middot: "·",
  eacute: "é", egrave: "è", ecirc: "ê", euml: "ë", Eacute: "É",
  aacute: "á", agrave: "à", acirc: "â", auml: "ä", aring: "å", atilde: "ã",
  Auml: "Ä", Aring: "Å", iacute: "í", icirc: "î", iuml: "ï",
  oacute: "ó", ograve: "ò", ocirc: "ô", ouml: "ö", otilde: "õ", oslash: "ø",
  Ouml: "Ö", uacute: "ú", ugrave: "ù", ucirc: "û", uuml: "ü", Uuml: "Ü",
  ccedil: "ç", Ccedil: "Ç", ntilde: "ñ", Ntilde: "Ñ", szlig: "ß",
  aelig: "æ", AElig: "Æ",
};

export const decodeEntities = (input: string): string =>
  input.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X"
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      if (
        !Number.isFinite(code) ||
        code < 0x20 ||
        (code >= 0x7f && code <= 0x9f) ||
        (code >= 0xd800 && code <= 0xdfff) ||
        code > 0x10ffff
      ) {
        return match;
      }
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return Object.prototype.hasOwnProperty.call(NAMED, body) ? NAMED[body] : match;
  });
