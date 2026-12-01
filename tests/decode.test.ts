import { describe, it, expect } from "vitest";
import { decodeEntities } from "../src/utils/decodeEntities";

describe("decodeEntities", () => {
  it.each([
    ["&quot;Hi&quot; &amp; bye", '"Hi" & bye'],
    ["It&#039;s", "It's"],
    ["&#x41;&#66;", "AB"],
    ["Caf&eacute; M&uuml;ller", "Café Müller"],
    ["a &lt; b &gt; c", "a < b > c"],
    ["&hellip; &ldquo;x&rdquo;", "… “x”"],
    ["plain text", "plain text"],
    ["&unknownthing; &#99999999;", "&unknownthing; &#99999999;"],
    ["&amp;quot;", "&quot;"],
    ["&constructor;", "&constructor;"],
  ])("%s", (i, o) => expect(decodeEntities(i)).toBe(o));
});
