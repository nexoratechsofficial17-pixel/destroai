export type ChatSearchSource = { title: string; url: string };
export function formatSearchSources(sources: ChatSearchSource[]): string {
  if (!sources.length) return "";
  return "\n\n**Sources**\n" + sources.map((s, i) => {
    const title = s.title.replace(/[\[\]\r\n]/g, " ").trim() || "Source";
    const url = s.url.replace(/\(/g, "%28").replace(/\)/g, "%29");
    return `${i + 1}. [${title}](${url})`;
  }).join("\n");
}
