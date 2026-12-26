import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export async function recordingToWav(blob: Blob): Promise<ArrayBuffer> {
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    const rate = 16000;
    const length = Math.max(1, Math.floor(decoded.duration * rate));
    const offline = new OfflineAudioContext(1, length, rate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const samples = (await offline.startRendering()).getChannelData(0);
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    function label(offset: number, value: string) {
      for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    }
    label(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true);
    label(8, "WAVE"); label(12, "fmt "); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    label(36, "data"); view.setUint32(40, samples.length * 2, true);
    samples.forEach((sample, i) => {
      const value = Math.max(-1, Math.min(1, sample));
      view.setInt16(44 + i * 2, value < 0 ? value * 32768 : value * 32767, true);
    });
    return buffer;
  } finally { await context.close(); }
}

function asBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export function useWisprDictation(opts: {
  onText: (text: string) => void;
  onError: (message: string) => void;
  autoStopOnSilence?: boolean;
}) {
  const [configured, setConfigured] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timeout = useRef<number | undefined>(undefined);
  const monitor = useRef<{ timer: number; context: AudioContext } | null>(null);
  const callbacks = useRef(opts);
  callbacks.current = opts;
  const mounted = useRef(false);
  function clearMonitor() {
    if (!monitor.current) return;
    window.clearInterval(monitor.current.timer);
    void monitor.current.context.close();
    monitor.current = null;
  }
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    fetch("/api/wispr", { signal: controller.signal }).then((r) => r.ok ? r.json() : null)
      .then((data: { configured?: boolean } | null) => { if (mounted.current) setConfigured(data?.configured === true); })
      .catch(() => {});
    return () => {
      mounted.current = false;
      controller.abort();
      window.clearTimeout(timeout.current);
      clearMonitor();
      if (recorder.current) {
        recorder.current.onstop = null;
        if (recorder.current.state !== "inactive") recorder.current.stop();
      }
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  function stop() {
    window.clearTimeout(timeout.current);
    clearMonitor();
    if (recorder.current?.state === "recording") recorder.current.stop();
  }
  function cancel() {
    window.clearTimeout(timeout.current);
    clearMonitor();
    const rec = recorder.current;
    if (rec) {
      rec.onstop = null;
      if (rec.state !== "inactive") rec.stop();
      recorder.current = null;
    }
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setRecording(false);
  }
  async function start(): Promise<boolean> {
    if (recorder.current?.state === "recording" || transcribing) return false;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined")
        throw new Error("Microphone recording is unavailable in this browser.");
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { media.getTracks().forEach((t) => t.stop()); return false; }
      stream.current = media;
      const rec = new MediaRecorder(media);
      recorder.current = rec;
      const chunks: Blob[] = [];
      rec.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      rec.onstop = async () => {
        clearMonitor();
        media.getTracks().forEach((t) => t.stop());
        stream.current = null;
        recorder.current = null;
        if (!mounted.current) return;
        setRecording(false); setTranscribing(true);
        try {
          const wav = await recordingToWav(new Blob(chunks, { type: rec.mimeType }));
          const { data } = await supabase.auth.getSession();
          if (!data.session?.access_token) throw new Error("Please sign in again.");
          const response = await fetch("/api/wispr", {
            method: "POST",
            headers: { "content-type": "application/json", authorization: "Bearer " + data.session.access_token },
            body: JSON.stringify({ audio: asBase64(wav) }),
          });
          const body = await response.json() as { text?: string; error?: string };
          if (!response.ok || typeof body.text !== "string") throw new Error(body.error ?? "Transcription failed.");
          if (mounted.current) callbacks.current.onText(body.text);
        } catch (e) {
          if (mounted.current) callbacks.current.onError(e instanceof Error ? e.message : "Transcription failed.");
        } finally { if (mounted.current) setTranscribing(false); }
      };
      rec.start();
      setRecording(true);
      if (callbacks.current.autoStopOnSilence) {
        const context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        context.createMediaStreamSource(media).connect(analyser);
        const samples = new Float32Array(analyser.fftSize);
        let lastVoice = 0;
        const timer = window.setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
          if (rms > 0.018) lastVoice = Date.now();
          if (lastVoice && Date.now() - lastVoice > 1800) stop();
        }, 150);
        monitor.current = { timer, context };
      }
      timeout.current = window.setTimeout(stop, 60000);
      return true;
    } catch (e) {
      stream.current?.getTracks().forEach((t) => t.stop());
      callbacks.current.onError(e instanceof Error ? e.message : "Microphone could not start.");
      return false;
    }
  }
  return { configured, recording, transcribing, start, stop, cancel };
}
