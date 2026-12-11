import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Pencil } from 'lucide-react';
import toast from 'react-hot-toast';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function appendDictatedTranscript(prev: string, spoken: string, maxLength?: number): string {
  const cleanSpoken = String(spoken || '').replace(/\s+/g, ' ').trim();
  if (!cleanSpoken) return prev;
  const base = String(prev || '').trimEnd();
  const separator = !base ? '' : /[\n]$/.test(base) ? '' : ' ';
  const next = `${base}${separator}${cleanSpoken}`;
  if (typeof maxLength === 'number' && maxLength > 0 && next.length > maxLength) {
    return next.slice(0, maxLength);
  }
  return next;
}

interface VoiceDictationButtonProps {
  fieldLabel: string;
  lang?: string;
  maxLength?: number;
  onAppendText: (spokenChunk: string) => void;
  testId?: string;
}

/**
 * Reusable Spanish voice-to-text dictation button with Salesforce-blue pencil + microphone styling.
 * Lets users speak long Topics or Creative Directions effortlessly instead of typing.
 */
export const VoiceDictationButton: React.FC<VoiceDictationButtonProps> = ({
  fieldLabel,
  lang = 'es-ES',
  onAppendText,
  testId,
}) => {
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const onAppendRef = useRef(onAppendText);
  onAppendRef.current = onAppendText;

  const stopListening = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      // Ignore already stopped
    }
    recRef.current = null;
    setListening(false);
    setInterimText('');
  }, []);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // Ignore cleanup
      }
      recRef.current = null;
    };
  }, []);

  const toggleDictation = useCallback(() => {
    if (listening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast.error('Tu navegador no soporta dictado por voz. Usa Google Chrome o Microsoft Edge.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = lang || 'es-ES';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const text = String(res?.[0]?.transcript || '');
          if (res?.isFinal) finalChunk += `${text} `;
          else interimChunk += text;
        }
        setInterimText(interimChunk.trim());
        if (finalChunk.trim()) {
          onAppendRef.current(finalChunk.trim());
        }
      };

      rec.onerror = (ev) => {
        const code = String(ev?.error || '');
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          toast.error('Permite el acceso al micrófono en tu navegador para dictar por voz.');
        } else if (code && code !== 'no-speech' && code !== 'aborted') {
          toast.error(`Dictado detenido (${code}). Intenta de nuevo.`);
        }
        stopListening();
      };

      rec.onend = () => {
        recRef.current = null;
        setListening(false);
        setInterimText('');
      };

      recRef.current = rec;
      rec.start();
      setListening(true);
      toast.success(`Escuchando para «${fieldLabel}»… habla con naturalidad.`, { duration: 2400 });
    } catch {
      toast.error('No se pudo iniciar el micrófono. Revisa permisos del navegador.');
      stopListening();
    }
  }, [fieldLabel, lang, listening, stopListening]);

  return (
    <div className="inline-flex items-center gap-1.5">
      {listening && interimText && (
        <span
          className="max-w-[180px] truncate rounded-full bg-[#EEF5FC] border border-[#0176D3]/30 px-2 py-0.5 text-[10px] font-medium text-[#0176D3]"
          title={interimText}
        >
          “{interimText}…”
        </span>
      )}
      <button
        type="button"
        data-testid={testId || 'btn-voice-dictation'}
        data-listening={listening ? 'true' : 'false'}
        onClick={toggleDictation}
        title={listening ? `Detener dictado en ${fieldLabel}` : `Dictar con micrófono en ${fieldLabel}`}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-bold cursor-pointer transition shadow-2xs ${
          listening
            ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
            : 'bg-[#0176D3] hover:bg-[#0160AC] text-white'
        }`}
      >
        {listening ? (
          <>
            <MicOff className="w-3 h-3 shrink-0" />
            <span>Detener voz</span>
          </>
        ) : (
          <>
            <Mic className="w-3 h-3 shrink-0" />
            <Pencil className="w-2.5 h-2.5 shrink-0 text-sky-100" />
            <span>Dictar</span>
          </>
        )}
      </button>
    </div>
  );
};
