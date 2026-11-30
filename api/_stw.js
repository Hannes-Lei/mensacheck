// ============================================================================
// Schmausi – Speiseplan direkt von der Seite des Studentenwerks (HAUPTQUELLE)
// ----------------------------------------------------------------------------
// Seit 30.11.2026 kommen die Gerichte zuerst von der Seite des Studentenwerks
// (das Original). OpenMensa schreibt diese Seite nur ab und war oft ungenau oder
// zu spät (z.B. fehlte der Wok „mit Topping“). OpenMensa springt nur noch ein,
// wenn die Seite nicht erreichbar ist oder für einen Tag nichts liefert.
//
// Die Seite: …/speiseplan/?date=JJJJ-MM-TT zeigt alle Mensen für diesen Tag
// (von Hannes am 30.11. getestet). Wir lesen jede Tagesseite höchstens alle
// 10 Minuten (heute) bzw. 60 Minuten (andere Tage) – das schont das Studentenwerk.
// Baut das Studentenwerk die Seite um, findet der Leser nichts mehr – dann gilt
// automatisch wieder OpenMensa (nichts geht kaputt).
// Dateien mit _ am Anfang sind in Vercel keine eigene Adresse.
// ============================================================================

const STW_URL = process.env.STW_URL || "https://www.studentenwerk-leipzig.de/mensen-cafeterien/speiseplan/";

// Überschrift auf der Seite → OpenMensa-Nummer
const NAMES = [
  [/mensa am park/i, 63],
  [/academica/i, 64],
  [/elsterbecken/i, 65],
  [/tierkliniken/i, 66],
  [/medizincampus|liebigstra/i, 67],
  [/peterssteinweg/i, 68],
  [/sch(ö|oe)nauer/i, 69],
  [/botanischen garten|mensaria/i, 72],
];

const decode = (t) => String(t || "")
  .replace(/<[^>]*>/g, " ")
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/\s+/g, " ").trim();
const euro = (t) => { const m = /(\d+),(\d{2})/.exec(t || ""); return m ? Number(`${m[1]}.${m[2]}`) : null; };

// Kennzeichen, die wir übernehmen (der Rest wie „neue Rezeptur“ ist kein Beilagen-Text)
const KNOWN_TAG = /^(vegan|vegetarisch|fleischlos|schwein|rind|geflügel|lamm|wild|insekten|fisch|alkohol)/i;

// HTML der Seite → { date, dates, canteens: { 68: [ {name, category, price, notes}, … ] } }
// (Format wie bei OpenMensa, damit der Rest gleich bleibt)
export function parseStw(html) {
  const date = /date-button is--active"[^>]*data-date="(\d{4}-\d{2}-\d{2})"/.exec(html)?.[1] || null;
  const dates = [...new Set([...html.matchAll(/class="date-button[^"]*"[^>]*data-date="(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1]))];
  const canteens = {};
  const heads = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)];
  heads.forEach((h, i) => {
    const id = NAMES.find(([re]) => re.test(h[1]))?.[1];
    if (!id) return;
    const part = html.slice(h.index + h[0].length, i + 1 < heads.length ? heads[i + 1].index : html.length);
    const meals = [];
    const cards = [...part.matchAll(/<h4>([\s\S]*?)<\/h4>/g)];
    cards.forEach((c, k) => {
      const prevEnd = k === 0 ? 0 : cards[k - 1].index + cards[k - 1][0].length;
      // nur der Anfang DIESER Karte: alles nach dem Ende der vorigen Karte
      // (Allergene, Preise oder Pasta-Variationen der vorigen Karte abschneiden)
      let pre = part.slice(prevEnd, c.index);
      const after = (needle) => { const i = pre.lastIndexOf(needle); if (i < 0) return 0; const j = pre.indexOf("</div>", i); return j < 0 ? 0 : j + 6; };
      const cut = Math.max(after(" hidden>"), after('title="Gäste"'), after("</strong>"), pre.lastIndexOf("</h5>") + 5);
      pre = pre.slice(cut);
      const post = part.slice(c.index + c[0].length, k + 1 < cards.length ? cards[k + 1].index : part.length);
      // Kategorie: erstes sichtbares Schild vor dem Namen (z.B. „WOK“)
      const category = decode([...pre.matchAll(/<div class="(?![^"]*sr-only)[^"]*">([^<]{1,80})<\/div>/g)][0]?.[1]);
      // Kennzeichen (Vegan, Geflügel …) stehen als title an den Symbolen
      const tags = [...pre.matchAll(/data-tooltip[^>]*title="([^"]{1,40})"/g)].map((m) => decode(m[1])).filter((t) => KNOWN_TAG.test(t));
      const sidesRaw = /^\s*<div class="[^"]*">([\s\S]*?)<\/div>/.exec(post)?.[1] || "";
      const sides = /title="Studierende"/.test(sidesRaw) ? [] : decode(sidesRaw).split(/\s*·\s*/).filter(Boolean);
      const price = euro(/title="Studierende">([^<]*)</.exec(post)?.[1]);
      const allergens = decode(/ hidden>([^<]*)<\/div>/.exec(post)?.[1]).split(/\s*,\s*/).filter(Boolean);
      const name = decode(c[1]);
      if (!name || price == null) return;
      // Pastateller / Pizza: jede Sorte („Variation“) ist ein eigenes Gericht mit eigenen Kennzeichen
      const variations = [...post.matchAll(/<h5>([\s\S]*?)<\/h5>\s*<div><strong>[^<]*<\/strong>:?([^<]*)<\/div>/g)];
      if (variations.length) {
        for (const v of variations) {
          const vName = decode(v[1].split("<div")[0]);
          const vTags = [...v[1].matchAll(/title="([^"]{1,40})"/g)].map((m) => decode(m[1])).filter((t) => KNOWN_TAG.test(t));
          const vAll = decode(v[2]).replace(/^:\s*/, "").split(/\s*,\s*/).filter(Boolean);
          if (vName) meals.push({ name: vName, category: category || name, price, notes: [...vTags, ...vAll], exact: true });
        }
        return;
      }
      meals.push({ name, category, price, notes: [...sides, ...tags, ...allergens] });
    });
    if (meals.length) canteens[id] = meals.map((m) => ({ id: `stw-${Math.round(m.price * 100)}-${m.name.slice(0, 60)}`, name: m.name, category: m.category, prices: { students: m.price }, notes: m.notes, exactLabels: !!m.exact }));
  });
  return { date, dates, canteens };
}

// Eine Tagesseite holen. Ergebnis nur, wenn die Seite wirklich diesen Tag zeigt.
const cache = new Map(); // Datum → { at, data, pending }
export async function stwDay(date, maxAgeMin = 10) {
  const c = cache.get(date);
  if (c?.data !== undefined && Date.now() - c.at < maxAgeMin * 60 * 1000) return c.data;
  if (c?.pending) return c.pending;
  const pending = (async () => {
    try {
      const r = await fetch(`${STW_URL}?date=${date}`, {
        headers: { Accept: "text/html", "User-Agent": "Schmausi (Studi-App, schmausi.vercel.app)" },
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) throw new Error(`Status ${r.status}`);
      const data = parseStw(await r.text());
      const ok = data.date === date ? data : null; // falscher Tag → nicht benutzen
      cache.set(date, { at: Date.now(), data: ok });
      return ok;
    } catch (e) {
      console.error(`Studentenwerk-Seite ${date}:`, String(e));
      const old = c?.data ?? null;
      cache.set(date, { at: Date.now() - (maxAgeMin - 2) * 60 * 1000, data: old }); // in 2 Min. nochmal
      return old;
    }
  })();
  cache.set(date, { ...(c || {}), pending });
  return pending;
}

// Heute + die nächsten 7 Tage (ohne Sonntag) + optional weitere Tage, alle
// gleichzeitig (damit die App nicht wartet). Tage, die die Seite nicht anbietet,
// fallen weg. Ergebnis: Map Datum → { canteens }
export async function stwWeek(today, extraDates = []) {
  const days = [];
  for (let i = 0; i <= 7; i++) {
    const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + i);
    if (d.getUTCDay() !== 0) days.push(d.toISOString().slice(0, 10));
  }
  const all = [...new Set([...days, ...extraDates])];
  const res = await Promise.all(all.map((d) => stwDay(d, d === today ? 10 : 60)));
  const out = new Map();
  all.forEach((d, i) => { if (res[i]) out.set(d, res[i]); });
  return out;
}
