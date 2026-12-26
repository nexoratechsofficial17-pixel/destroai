import { useCallback, useEffect, useRef, useState } from "react";

type SpeechAlternative = { transcript: string };
type SpeechResult = { isFinal: boolean; length: number; 0: SpeechAlternative };
type SpeechResultList = { length: number; [index: number]: SpeechResult | undefined };
type SpeechEvent = { resultIndex: number; results: SpeechResultList };
type SpeechErrorEvent = { error: string };

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed":
    "Microphone permission was denied. Enable it in your browser settings to use voice input.",
  "service-not-allowed": "Voice input is blocked in this browser.",
  "no-speech": "I didn't catch that — try speaking again.",
  "audio-capture": "No microphone was found. Check your device and try again.",
  network: "Voice input needs a network connection. Check your connection and try again.",
  "language-not-supported": "Voice input doesn't support your browser language yet.",
};

/**
 * Real browser speech-to-text via the Web Speech API (Chrome, Edge, Safari).
 * `supported` is false elsewhere so the UI can disable the microphone honestly.
 */
export function useSpeechInput(opts: {
  onTranscript: (transcript: string) => void;
  onError?: (message: string) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const cbRef = useRef(opts);
  cbRef.current = opts;

  useEffect(() => {
    setSupported(getSpeechRecognition() !== null);
    return () => {
      const rec = recRef.current;
      recRef.current = null;
      if (rec) {
        try {
          rec.abort();
        } catch {
          /* already stopped */
        }
      }
    };
  }, []);

  const start = useCallback((): boolean => {
    const Ctor = getSpeechRecognition();
    if (!Ctor) return false;
    const previous = recRef.current;
    if (previous) {
      try {
        previous.abort();
      } catch {
        /* ignore */
      }
    }

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = (typeof navigator !== "undefined" && navigator.language) || "en-US";

    let finalText = "";
    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result?.[0]?.transcript ?? "";
        if (!transcript) continue;
        if (result?.isFinal) finalText += transcript;
        else interim += transcript;
      }
      cbRef.current.onTranscript(`${finalText}${interim}`);
    };
    rec.onerror = (event) => {
      if (event.error === "aborted") return;
      cbRef.current.onError?.(
        ERROR_MESSAGES[event.error] ?? "Voice input stopped unexpectedly. Please try again.",
      );
    };
    rec.onend = () => {
      if (recRef.current === rec) {
        recRef.current = null;
        setListening(false);
      }
    };

    try {
      rec.start();
    } catch {
      cbRef.current.onError?.("Voice input couldn't start. Please try again.");
      return false;
    }
    recRef.current = rec;
    setListening(true);
    return true;
  }, []);

  const stop = useCallback(() => {
    const rec = recRef.current;
    if (!rec) return;
    try {
      rec.stop();
    } catch {
      /* ignore */
    }
  }, []);

  return { supported, listening, start, stop };
}
