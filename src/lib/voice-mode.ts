interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal: boolean }>;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

/**
 * Destro AI – Voice Mode
 * Speech-to-text (STT) and text-to-speech (TTS) using Web Speech API.
 * Built on existing microphone STT in the app.
 * 
 * All operations client-side; no server secrets needed.
 */

/** Recognition result */
export interface RecognitionResult {
  text: string;
  confidence: number;
  isFinal: boolean;
}

/** Voice options */
export type VoiceName = 
  | "en-US-GuyNeural" 
  | "en-US-SteveNeural" 
  | "en-US-JennyNeural" 
  | "en-US-AriaNeural"
  | "default";

/** Speech recognition using Web Speech API */
export function startRecognition(
  onResult: (result: RecognitionResult) => void,
  onEnd: () => void
): SpeechRecognitionLike | null {
  const speechWindow = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  const recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
  
  if (!recognition) {
    console.warn("Speech Recognition not supported in this browser");
    return null;
  }
  
  const recognitionInstance = new recognition();
  recognitionInstance.continuous = false;
  recognitionInstance.interimResults = false;
  recognitionInstance.lang = "en-US";
  
  recognitionInstance.onresult = (event) => {
    const last = event.results.length - 1;
    const result = event.results[last];
    const item = result?.[0];
    if (!result || !item) return;
    const text = item.transcript;
    const confidence = item.confidence || 1;
    
    onResult({
      text,
      confidence,
      isFinal: result.isFinal,
    });
  };
  
  recognitionInstance.onend = onEnd;
  recognitionInstance.start();
  
  return recognitionInstance;
}

/** Speech synthesis (text-to-speech) */
export function speakText(
  text: string,
  onEnd?: () => void,
  voiceName: VoiceName = "default"
): SpeechSynthesisUtterance | null {
  if (!window.speechSynthesis) {
    console.warn("Speech Synthesis not supported");
    return null;
  }
  
  const utterance = new SpeechSynthesisUtterance(text);
  
  // Set voice if available
  const voices = window.speechSynthesis.getVoices();
  const voiceMap: Record<VoiceName, string> = {
    "en-US-GuyNeural": "Google US English",
    "en-US-SteveNeural": "Google US English",
    "en-US-JennyNeural": "Google US English",
    "en-US-AriaNeural": "Google US English",
    "default": "",
  };
  
  const selectedVoice = voices.find((v: any) => 
    v.name.includes(voiceMap[voiceName] || "")
  ) || voices[0];
  
  if (selectedVoice) {
    utterance.voice = selectedVoice;
  }
  
  utterance.rate = 1;
  utterance.pitch = 1;
  utterance.volume = 1;
  
  utterance.onend = onEnd ?? null;
  
  window.speechSynthesis.speak(utterance);
  
  return utterance;
}

/** Stop ongoing speech */
export function stopSpeak(): void {
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}

/** Check if speech is currently running */
export function isSpeaking(): boolean {
  return !!(window.speechSynthesis && window.speechSynthesis.speaking);
}

/** Get available voices */
export function getVoices(): VoiceName[] {
  if (!window.speechSynthesis) return [];
  const voices = window.speechSynthesis.getVoices();
  const names: VoiceName[] = [
    "en-US-GuyNeural",
    "en-US-SteveNeural", 
    "en-US-JennyNeural",
    "en-US-AriaNeural",
  ];
  return names.filter((v) => voices.some((v: any) => v.name.includes("Google US English") || v.name.includes("Google UK English")));
}