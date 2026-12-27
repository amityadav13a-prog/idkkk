import { useEffect, useRef, useState } from "react";

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function useVoiceInput(language: "en" | "hi", onTranscript: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const SpeechCtor =
    typeof window !== "undefined"
      ? ((window as unknown as Record<string, unknown>).SpeechRecognition ||
          (window as unknown as Record<string, unknown>).webkitSpeechRecognition)
      : undefined;

  const isSupported = Boolean(SpeechCtor);
  const isTtsSupported = typeof window !== "undefined" && "speechSynthesis" in window;

  const stopSpeaking = () => {
    if (isTtsSupported) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  };

  const stopListening = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already-stopped recognition instance
    }
    recognitionRef.current = null;
    setListening(false);
  };

  const startListening = () => {
    if (!SpeechCtor) return;
    if (listening) {
      stopListening();
      return;
    }
    // Stop TTS so mic does not capture assistant audio
    stopSpeaking();
    try {
      const rec = new (SpeechCtor as new () => SpeechRecognitionLike)();
      rec.lang = language === "hi" ? "hi-IN" : "en-IN";
      rec.interimResults = false;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) onTranscript(transcript);
      };
      rec.onerror = () => {
        recognitionRef.current = null;
        setListening(false);
      };
      rec.onend = () => {
        recognitionRef.current = null;
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
    }
  };

  const speak = (text: string, id = "default") => {
    if (!isTtsSupported) return;
    // Toggle off if the same message is already speaking
    if (speakingId === id) {
      stopSpeaking();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = language === "hi" ? "hi-IN" : "en-IN";
    utter.onend = () => setSpeakingId((curr) => (curr === id ? null : curr));
    utter.onerror = () => setSpeakingId((curr) => (curr === id ? null : curr));
    setSpeakingId(id);
    window.speechSynthesis.speak(utter);
  };

  // Stop speech/mic cleanly when leaving the page
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return {
    isSupported,
    isTtsSupported,
    listening,
    speakingId,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
