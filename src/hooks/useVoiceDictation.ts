"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_RAW_INPUT_LENGTH } from "@/schemas/triage";

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly 0: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

export type DictationLanguage = "en-IN" | "hi-IN" | "en-US";

export function useVoiceDictation(
  rawInput: string,
  onAppendTranscript: (nextValue: string) => void
) {
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const latestRawInputRef = useRef(rawInput);

  const [isListening, setIsListening] = useState(false);
  const [speechLang, setSpeechLang] = useState<DictationLanguage>("en-IN");
  const [speechStatus, setSpeechStatus] = useState<string | null>(null);

  useEffect(() => {
    latestRawInputRef.current = rawInput;
  }, [rawInput]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setSpeechStatus("Voice recording stopped.");
      return;
    }

    const win = window as WindowWithSpeech;
    const SpeechCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (!SpeechCtor) {
      setSpeechStatus(
        "Live browser voice recognition is unavailable here. Type clinical notes directly or attach a WebM/MP3 audio recording below."
      );
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = speechLang;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        const chunks: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (item?.isFinal && item[0]?.transcript) {
            chunks.push(item[0].transcript.trim());
          }
        }
        if (chunks.length > 0) {
          const addition = chunks.join(" ");
          const current = latestRawInputRef.current.trimEnd();
          const combined = (current ? `${current} ${addition}` : addition).slice(
            0,
            MAX_RAW_INPUT_LENGTH
          );
          latestRawInputRef.current = combined;
          onAppendTranscript(combined);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        setIsListening(false);
        setSpeechStatus(
          event.error === "not-allowed"
            ? "Microphone permission was denied. Allow microphone access or type clinical notes."
            : "Voice input interrupted. You can continue typing or retry."
        );
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
      setSpeechStatus(`Listening (${speechLang}) for clinical dictation…`);
    } catch {
      setIsListening(false);
      setSpeechStatus(
        "Unable to start microphone dictation. Please enter text or attach audio."
      );
    }
  };

  return {
    isListening,
    speechLang,
    setSpeechLang,
    speechStatus,
    toggleVoiceInput,
  };
}
