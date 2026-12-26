export type SourceKind = "primary" | "news" | "academic" | "blog" | "social" | "unknown";

export const KIND_LABEL: Record<SourceKind, string> = {
  primary: "Primary/Official",
  news: "News",
  academic: "Academic",
  blog: "Blog",
  social: "Forum/Social",
  unknown: "Unknown",
};

export type Classification = {
  kind: SourceKind;
  reason: string;
  publishedAt: string | null;
  dateReason: string | null;
};

const SOCIAL = [
  "reddit.com",
  "x.com",
  "twitter.com",
  "facebook.com",
  "instagram.com",
  "tiktok.com",
  "quora.com",
  "stackexchange.com",
  "stackoverflow.com",
  "youtube.com",
  "linkedin.com",
  "threads.net",
  "news.ycombinator.com",
  "discord.com",
  "pinterest.com",
];
const BLOG = [
  "medium.com",
  "substack.com",
  "wordpress.com",
  "blogspot.com",
  "dev.to",
  "hashnode.dev",
  "tumblr.com",
  "ghost.io",
];
const ACADEMIC = [
  "arxiv.org",
  "nature.com",
  "sciencedirect.com",
  "springer.com",
  "link.springer.com",
  "wiley.com",
  "onlinelibrary.wiley.com",
  "ncbi.nlm.nih.gov",
  "pmc.ncbi.nlm.nih.gov",
  "pubmed.ncbi.nlm.nih.gov",
  "jstor.org",
  "plos.org",
  "doi.org",
  "science.org",
  "thelancet.com",
  "nejm.org",
  "bmj.com",
  "cell.com",
  "ieee.org",
  "acm.org",
  "frontiersin.org",
  "mdpi.com",
  "biorxiv.org",
  "medrxiv.org",
  "ssrn.com",
  "researchgate.net",
  "semanticscholar.org",
  "tandfonline.com",
  "cambridge.org",
  "oup.com",
  "academic.oup.com",
];
const NEWS = [
  "reuters.com",
  "apnews.com",
  "bbc.com",
  "bbc.co.uk",
  "nytimes.com",
  "theguardian.com",
  "cnn.com",
  "washingtonpost.com",
  "bloomberg.com",
  "ft.com",
  "wsj.com",
  "npr.org",
  "aljazeera.com",
  "economist.com",
  "cnbc.com",
  "forbes.com",
  "timesofindia.indiatimes.com",
  "indiatimes.com",
  "thehindu.com",
  "ndtv.com",
  "hindustantimes.com",
  "indianexpress.com",
  "abcnews.go.com",
  "nbcnews.com",
  "cbsnews.com",
  "foxnews.com",
  "usatoday.com",
  "politico.com",
  "axios.com",
  "theverge.com",
  "techcrunch.com",
  "wired.com",
  "arstechnica.com",
  "time.com",
  "newsweek.com",
  "latimes.com",
  "dw.com",
  "france24.com",
  "lemonde.fr",
  "spiegel.de",
  "nikkei.com",
  "scmp.com",
  "theatlantic.com",
  "vox.com",
  "businessinsider.com",
  "statnews.com",
];
const OFFICIAL = [
  "who.int",
  "un.org",
  "europa.eu",
  "worldbank.org",
  "imf.org",
  "oecd.org",
  "nato.int",
  "unicef.org",
  "wto.org",
  "nic.in",
  "gov.in",
  "gov.uk",
  "gc.ca",
  "gov.au",
  "canada.ca",
  "nasa.gov",
  "w3.org",
  "ietf.org",
  "iso.org",
  "python.org",
  "developer.mozilla.org",
  "nodejs.org",
  "react.dev",
];

function matches(host: string, list: string[]): string | undefined {
  return list.find((d) => host === d || host.endsWith("." + d));
}

type Meta = Record<string, unknown>;

function metaStr(meta: Meta, keys: string[]): { key: string; value: string } | null {
  for (const k of keys) {
    const v = meta[k];
    const s = Array.isArray(v) ? v[0] : v;
    if (typeof s === "string" && s.trim()) return { key: k, value: s.trim() };
  }
  return null;
}

const DATE_KEYS = [
  "article:published_time",
  "publishedTime",
  "datePublished",
  "citation_publication_date",
  "citation_date",
  "citation_online_date",
  "dc.date",
  "DC.date",
  "date",
  "pubdate",
  "og:published_time",
  "article:modified_time",
  "modifiedTime",
];

export function detectDate(
  meta: Meta,
  now = new Date(),
): { date: string | null; reason: string | null } {
  const hit = metaStr(meta, DATE_KEYS);
  if (!hit) return { date: null, reason: null };
  const normalized = hit.value.replace(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, "$1-$2-$3");
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 1900 || d.getTime() > now.getTime() + 86400000)
    return { date: null, reason: null };
  return { date: d.toISOString().slice(0, 10), reason: `from the page's "${hit.key}" tag` };
}

export function classifySource(url: string, meta: Meta = {}, now = new Date()): Classification {
  let host = "";
  let path = "";
  try {
    const u = new URL(url);
    host = u.hostname.toLowerCase().replace(/^www\./, "");
    path = u.pathname.toLowerCase();
  } catch {
    return {
      kind: "unknown",
      reason: "The address couldn't be read.",
      publishedAt: null,
      dateReason: null,
    };
  }
  const { date, reason: dateReason } = detectDate(meta, now);
  const done = (kind: SourceKind, reason: string): Classification => ({
    kind,
    reason,
    publishedAt: date,
    dateReason,
  });

  let m: string | undefined;
  if ((m = matches(host, SOCIAL)))
    return done("social", `${m} is a forum or social network where anyone can post.`);
  if (/(^|\.)gov$|(^|\.)mil$|\.gov\.[a-z]{2}$|\.gouv\.[a-z]{2}$|\.go\.[a-z]{2}$/.test(host))
    return done("primary", "Government domain (.gov / .mil or a national equivalent).");
  if ((m = matches(host, OFFICIAL)) || host.endsWith(".int"))
    return done(
      "primary",
      `${m ?? host} is an official body or the original publisher of this material.`,
    );
  if ((m = matches(host, ACADEMIC)))
    return done("academic", `${m} is a known scholarly publisher or paper archive.`);
  if (
    metaStr(meta, ["citation_doi", "citation_journal_title", "citation_title", "citation_author"])
  )
    return done(
      "academic",
      "The page carries scholarly citation tags (e.g. a DOI or journal title).",
    );
  if (/(^|\.)edu$|\.edu\.[a-z]{2}$|\.ac\.[a-z]{2}$/.test(host))
    return done("academic", "University domain (.edu / .ac).");
  if ((m = matches(host, NEWS)))
    return done("news", `${m} is on our list of established news publishers.`);
  if ((m = matches(host, BLOG))) return done("blog", `${m} is a blogging platform.`);
  if (/\/blog(\/|$)|\/posts?\//.test(path) || host.startsWith("blog."))
    return done("blog", "The address points to a blog section of the site.");
  const ogType = metaStr(meta, ["og:type", "ogType"])?.value.toLowerCase();
  if (ogType === "article" && /news/.test(host))
    return done("news", 'Article page on a site with "news" in its name.');
  return done(
    "unknown",
    "No reliable signal: not a known publisher, official, academic, news, blog or social domain.",
  );
}
