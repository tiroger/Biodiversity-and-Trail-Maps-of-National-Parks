/** Species photos from Wikimedia Commons, found through Wikidata. All are free to reuse with credit. */
export type SpeciesPicture = {
  scientific_name: string;
  url: string;
  page_url: string;
  artist: string;
  license: string;
  license_url: string | null;
};
export type PictureSnapshot = { fetched_on: string; pictures: SpeciesPicture[] };

export type CommonsPage = {
  title: string;
  imageinfo?: { thumburl?: string; descriptionurl: string; mime: string; extmetadata: Record<string, { value: string } | undefined> }[];
};

const AGENT = { "User-Agent": "species-picture-import/1.0" };
const FREE_LICENSE = /^(cc0|cc by(-sa)?( |$)|public domain|pd\b|attribution$|no restrictions$)/i;
/** Museum trays, bones, maps and drawings do not help a child recognise something alive. */
const NOT_A_LIVING_VIEW = /skull|skelet|specimen|museum|mus[eé]um|mhnt|naturalis|herbarium|holotype|\bmaps?\b|\brange\b|distribution|\bdead\b|roadkill|carcass|taxiderm|stuffed|\begg|\bscat\b|illustration|drawing|\bplate\b|k[oö]hler|lithograph|engraving|painting|mating|copulat|\.(svg|pdf|tiff?|gif|webm|ogv)$/i;

export const suitable = (file: string): boolean => !NOT_A_LIVING_VIEW.test(file.replaceAll("_", " "));

/**
 * The parks' lists use some names that now mean a European or Asian animal, or
 * that Wikidata has replaced. Without these, "Elk" would show a red deer.
 */
const NOW_CALLED: Record<string, string[]> = {
  "Accipiter gentilis": ["Astur atricapillus", "Accipiter atricapillus"],
  "Anas americana": ["Mareca americana"], "Anas strepera": ["Mareca strepera"],
  "Bos bison": ["Bison bison"], "Canis lupus familiaris": ["Canis familiaris"],
  "Cervus elaphus": ["Cervus canadensis"], "Charadrius alexandrinus": ["Anarhynchus nivosus", "Charadrius nivosus"],
  "Circus cyaneus": ["Circus hudsonius"], "Felis concolor": ["Puma concolor"], "Felis silvestris": ["Felis catus"],
  "Gallinago gallinago": ["Gallinago delicata"], "Gallinula chloropus": ["Gallinula galeata"],
  "Lanius excubitor": ["Lanius borealis"], "Larus argentatus": ["Larus smithsonianus"],
  "Melanitta fusca": ["Melanitta deglandi"], "Melanitta nigra": ["Melanitta americana"],
  "Parus atricapillus": ["Poecile atricapillus"], "Pica pica": ["Pica hudsonia"],
  "Picoides tridactylus": ["Picoides dorsalis"], "Rallus longirostris": ["Rallus crepitans"],
  "Rana sylvatica": ["Lithobates sylvaticus"], "Troglodytes troglodytes": ["Troglodytes hiemalis"],
};

/** Names to look a photo up by, best first. A subspecies falls back to its species. */
export function pictureNames(scientificName: string): string[] {
  const species = scientificName.split(" ").slice(0, 2).join(" ");
  return NOW_CALLED[scientificName] ?? [...new Set([scientificName, ...(NOW_CALLED[species] ?? [species])])];
}

/** Looked at and turned down: book pages, a sound graph, animals that are dead or cannot be made out. */
export const UNSUITABLE = new Set([
  "Baiomys taylori", "Balaenoptera edeni", "Hypotaenidia philippensis", "Megathymus streckeri",
  "Chaetodipus californicus", "Lasionycteris noctivagans", "Peromyscus keeni", "Sorex fumeus",
  "Sorex monticolus", "Sorex vagrans", "Spizella arborea", "Tadarida brasiliensis",
]);

/** Commons answers with the original when it is under 500 pixels wide, but only thumbnails may be shown on other sites. */
export const thumbnail = (url: string): string =>
  url.replace(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(?!thumb\/)(\w\/\w\w)\/([^/]+)$/, "https://thumb.wikimedia.org/wikipedia/commons/thumb/$1/$2/250px-$2");

/** Commons wraps some authors in a note about how it worked them out. */
const authorOf = (text: string) => text.replace(/^No machine-readable author provided\. (.+?) assumed.*$/, "$1").replace(/^Original uploader was (.+?) at \S+$/, "$1");

const plain = (html: string): string =>
  html.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&(nbsp|#160);/g, " ").replace(/\s+/g, " ").trim();

/** Returns null unless the photo is free to reuse and can be credited. */
export function toPicture(scientificName: string, page: CommonsPage): SpeciesPicture | null {
  const info = page.imageinfo?.[0];
  const license = plain(info?.extmetadata.LicenseShortName?.value ?? "");
  if (!info?.thumburl || !/^image\/(jpeg|png|webp)$/.test(info.mime) || !FREE_LICENSE.test(license)) return null;
  const artist = authorOf(plain(info.extmetadata.Artist?.value ?? ""));
  if (/\(artist\)|illustrat/i.test(artist)) return null;
  if (!artist && !/^(cc0|public domain|pd\b|no restrictions)/i.test(license)) return null;
  const url = new URL(info.thumburl);
  url.search = "";
  return {
    scientific_name: scientificName, url: thumbnail(url.href), page_url: info.descriptionurl,
    artist: artist.length > 80 ? `${artist.slice(0, 79).trimEnd()}…` : artist || "Author not named",
    license, license_url: info.extmetadata.LicenseUrl?.value ?? null,
  };
}

const chunks = <T>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Commons allows about ten requests a minute without an account. */
const COMMONS_PACE_MS = 6500;

async function post(url: string, body: Record<string, string>, accept = "application/json"): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { method: "POST", body: new URLSearchParams(body), headers: { ...AGENT, Accept: accept }, signal: AbortSignal.timeout(60_000) });
    if (response.ok) return response.json();
    if (attempt === 6 || (response.status !== 429 && response.status < 500)) throw new Error(`${new URL(url).host} returned ${response.status}`);
    await wait(1000 * Math.min(90, (Number(response.headers.get("retry-after")) || attempt * 5) + 1));
  }
}

/** Yields photos in batches, in the order the names were given, so a stopped download can be kept. */
export async function* fetchPictures(scientificNames: string[]): AsyncGenerator<SpeciesPicture[]> {
  const names = [...new Set(scientificNames.flatMap(pictureNames))].filter((name) => /^[A-Z][a-z-]+( [a-z-]+){1,2}$/.test(name));
  const files = new Map<string, string>();
  for (const batch of chunks(names, 400)) {
    const query = `SELECT ?name ?image WHERE { VALUES ?name { ${batch.map((name) => JSON.stringify(name)).join(" ")} } ?taxon wdt:P225 ?name; wdt:P18 ?image }`;
    const { results } = await post("https://query.wikidata.org/sparql", { query }, "application/sparql-results+json");
    for (const row of results.bindings as { name: { value: string }; image: { value: string } }[]) {
      const file = decodeURIComponent(row.image.value.split("FilePath/")[1]!).replaceAll("_", " ");
      if (suitable(file) && !files.has(row.name.value)) files.set(row.name.value, `File:${file}`);
    }
  }
  const found = names.flatMap((name) => { const file = files.get(name); return file ? [{ name, file }] : []; });
  for (const batch of chunks(found, 50)) {
    const started = Date.now();
    const { query } = await post("https://commons.wikimedia.org/w/api.php", {
      action: "query", format: "json", formatversion: "2", prop: "imageinfo", iiprop: "url|mime|extmetadata", iiurlwidth: "500",
      iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl", titles: [...new Set(batch.map((entry) => entry.file))].join("|"),
    });
    const pages = new Map((query.pages as CommonsPage[]).map((page) => [page.title, page]));
    yield batch.flatMap(({ name, file }) => { const page = pages.get(file); return (page && toPicture(name, page)) || []; });
    await wait(COMMONS_PACE_MS - (Date.now() - started));
  }
}
