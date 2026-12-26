import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Download, ImagePlus, Loader2, Sparkles, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { prepareImageDataUrl } from "@/lib/file-intelligence";
import { IMAGE_ASPECT_RATIOS, type ImageAspectRatio } from "@/lib/image-options";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/images")({
  head: () => ({
    meta: [
      { title: "Image Studio — Destro AI" },
      {
        name: "description",
        content: "Create and edit images with Destro AI — text-to-image and image-to-image.",
      },
    ],
  }),
  component: ImagesPage,
});

type HistoryItem = {
  id: string;
  dataUrl: string;
  prompt: string;
  aspectRatio: string;
  edited: boolean;
  created_at: string;
};

const MAX_HISTORY = 24;

function historyKey(uid: string): string {
  return `destro-image-history:${uid}`;
}

function loadHistory(uid: string): HistoryItem[] {
  try {
    const raw = localStorage.getItem(historyKey(uid));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as HistoryItem[]) : [];
  } catch {
    return [];
  }
}

function saveHistory(uid: string, items: HistoryItem[]): HistoryItem[] {
  // localStorage has a small quota; drop oldest images until it fits.
  let trimmed = items.slice(0, MAX_HISTORY);
  for (;;) {
    try {
      localStorage.setItem(historyKey(uid), JSON.stringify(trimmed));
      return trimmed;
    } catch {
      if (trimmed.length <= 1) return trimmed;
      trimmed = trimmed.slice(0, -1);
    }
  }
}

function ImagesPage() {
  const [uid, setUid] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [aspect, setAspect] = useState<ImageAspectRatio>("1:1");
  const [count, setCount] = useState(1);
  const [provider, setProvider] = useState<"auto" | "comfy">("auto");
  const [localHost, setLocalHost] = useState(false);
  const [reference, setReference] = useState<{
    dataUrl: string;
    mimeType: string;
    data: string;
  } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const refFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
    setLocalHost(local);
    if (local) setProvider("comfy");
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      const id = data.user?.id ?? null;
      setUid(id);
      if (id) setHistory(loadHistory(id));
    });
    return () => {
      alive = false;
    };
  }, []);

  async function onReferencePick(file: File | undefined) {
    if (!file) return;
    try {
      const dataUrl = await prepareImageDataUrl(file);
      const match = dataUrl.match(/^data:([^;,]+);base64,([\s\S]*)$/);
      if (!match) throw new Error("Couldn't use that image.");
      setReference({ dataUrl, mimeType: match[1]!, data: match[2]! });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't use that image.");
    }
  }

  async function generate() {
    const finalPrompt = prompt.trim().slice(0, 2000);
    if (!finalPrompt) {
      toast.error("Describe the image first.");
      return;
    }
    setGenerating(true);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session expired. Please sign in again.");
      const res = await fetch("/api/images", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          prompt: finalPrompt,
          count,
          aspectRatio: aspect,
          provider,
          ...(reference
            ? { referenceImage: { mimeType: reference.mimeType, data: reference.data } }
            : {}),
        }),
      });
      const payload = (await res.json().catch(() => null)) as {
        images?: { dataUrl: string }[];
        requested?: number;
        error?: string;
      } | null;
      if (!res.ok || !payload?.images?.length) {
        throw new Error(payload?.error ?? "Image generation failed. Please try again.");
      }
      const now = new Date().toISOString();
      const fresh: HistoryItem[] = payload.images.map((img, i) => ({
        id: `${Date.now()}-${i}`,
        dataUrl: img.dataUrl,
        prompt: finalPrompt,
        aspectRatio: aspect,
        edited: !!reference,
        created_at: now,
      }));
      if (uid) setHistory(saveHistory(uid, [...fresh, ...history]));
      else setHistory((prev) => [...fresh, ...prev].slice(0, MAX_HISTORY));
      if (payload.images.length < (payload.requested ?? count)) {
        toast.info(`Made ${payload.images.length} of ${payload.requested} images (quota).`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Image generation failed. Please try again.");
    } finally {
      setGenerating(false);
    }
  }

  function clearHistory() {
    setHistory([]);
    if (uid) saveHistory(uid, []);
  }

  return (
    <div className="animate-page-enter min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-5xl">
        <Link
          to="/chat"
          className="group inline-flex items-center gap-2 rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
          Back to chats
        </Link>

        <div className="animate-fade-up mt-5 flex items-start gap-3">
          <span className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary-glow">
            <ImagePlus className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
              Image Studio
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Describe an image to create it, or upload a photo and describe the edit. Your
              creations are saved on this device under your account.
            </p>
          </div>
        </div>

        <section className="glass-card glow-border animate-fade-up delay-1 mt-7 rounded-2xl p-5 sm:p-6">
          <div className="space-y-2">
            <Label htmlFor="image-prompt">Prompt</Label>
            <Input
              id="image-prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              maxLength={2000}
              placeholder={
                reference
                  ? "Describe the edit — e.g. turn this into a watercolor painting…"
                  : "A blue mountain village at sunrise, cinematic light…"
              }
              disabled={generating}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) void generate();
              }}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-end gap-3">
              <div className="space-y-2">
                <Label>Image provider</Label>
                <Select value={provider} disabled={generating} onValueChange={(v) => {
                  setProvider(v as "auto" | "comfy");
                  if (v === "comfy") setReference(null);
                }}>
                  <SelectTrigger className="w-[170px]" aria-label="Image provider"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {localHost && <SelectItem value="comfy">ComfyUI local</SelectItem>}
                    <SelectItem value="auto">Hosted (automatic)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            <div className="space-y-2">
              <Label>Aspect ratio</Label>
              <Select
                value={aspect}
                onValueChange={(v) => setAspect(v as ImageAspectRatio)}
                disabled={generating}
              >
                <SelectTrigger className="w-[130px]" aria-label="Aspect ratio">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {IMAGE_ASPECT_RATIOS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Images</Label>
              <Select
                value={String(count)}
                onValueChange={(v) => setCount(Number(v))}
                disabled={generating}
              >
                <SelectTrigger className="w-[100px]" aria-label="Number of images">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Reference image (optional)</Label>
              <div>
                <input
                  ref={refFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    void onReferencePick(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                    disabled={generating || provider === "comfy"}
                  onClick={() => refFileRef.current?.click()}
                  className="gap-1.5"
                >
                  <ImagePlus className="h-4 w-4" /> {reference ? "Change image" : "Upload image"}
                </Button>
              </div>
            </div>
            <Button
              type="button"
              onClick={() => void generate()}
              disabled={generating || !prompt.trim()}
              className="btn-gradient ml-auto gap-2"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Generating…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> {reference ? "Edit image" : "Generate"}
                </>
              )}
            </Button>
          </div>

            {provider === "comfy" && <p className="mt-3 text-xs text-muted-foreground">
              Local mode uses ComfyUI at 127.0.0.1:8188 and an installed checkpoint. Text-to-image only.
            </p>}
            {reference && (
            <div className="animate-fade-in mt-4 flex items-center gap-3 rounded-xl border border-border bg-surface/60 p-3">
              <img
                src={reference.dataUrl}
                alt="Reference"
                className="h-16 w-16 rounded-lg object-cover"
              />
              <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
                Reference attached — your prompt will be applied to this image. The original is
                never modified.
              </p>
              <button
                type="button"
                onClick={() => setReference(null)}
                aria-label="Remove reference image"
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </section>

        {history.length > 0 && (
          <section className="mt-8" aria-label="Your images">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Your images ({history.length})
              </h2>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={clearHistory}
                className="gap-1.5 text-muted-foreground"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear history
              </Button>
            </div>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {history.map((item) => (
                <figure
                  key={item.id}
                  className="hover-lift animate-fade-up overflow-hidden rounded-2xl border border-border bg-card/70"
                >
                  <img
                    src={item.dataUrl}
                    alt={item.prompt}
                    className="aspect-video w-full object-cover"
                    loading="lazy"
                  />
                  <figcaption className="flex items-start gap-2 p-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm text-card-foreground">{item.prompt}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {item.aspectRatio}
                        {item.edited ? " · edited from reference" : " · text-to-image"} ·{" "}
                        {new Date(item.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <a
                      href={item.dataUrl}
                      download={`destro-image-${item.id}.png`}
                      aria-label="Download image"
                      className="shrink-0 rounded-lg border border-border bg-surface/70 p-2 text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Download className="h-4 w-4" />
                    </a>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
