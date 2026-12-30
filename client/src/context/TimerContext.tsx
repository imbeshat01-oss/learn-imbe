import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

export type TimerMode = 'focus' | 'short' | 'long';

interface TimerDurations {
  focus: number;
  short: number;
  long: number;
}

interface TimerContextValue {
  mode: TimerMode;
  durations: TimerDurations;
  remainingSec: number;
  totalSec: number;
  running: boolean;
  activeTaskId: string | null;
  activeTaskTitle: string;
  activeTaskSubject: string;
  justCompleted: boolean;
  ambientSound: string | null;
  ambientVolume: number;
  setMode: (m: TimerMode) => void;
  toggleRun: () => void;
  resetTimer: () => void;
  endSessionEarly: () => Promise<void>;
  updateDurations: (d: TimerDurations) => void;
  setActiveTask: (id: string | null, title: string, subject?: string) => void;
  dismissCompletion: () => void;
  setAmbientSound: (sound: string | null) => void;
  setAmbientVolume: (vol: number) => void;
  formatDisplay: (sec: number) => string;
}

const TimerContext = createContext<TimerContextValue | null>(null);

const STORAGE_KEY = 'learn_imbe_timer_v1';

export function TimerProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [durations, setDurations] = useState<TimerDurations>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return saved.durations || { focus: 25, short: 5, long: 15 };
    } catch {
      return { focus: 25, short: 5, long: 15 };
    }
  });

  const [mode, setModeState] = useState<TimerMode>('focus');
  const [remainingSec, setRemainingSec] = useState(() => durations.focus * 60);
  const [running, setRunning] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [activeTaskTitle, setActiveTaskTitle] = useState('Finish Ch. 4 chirality worksheet');
  const [activeTaskSubject, setActiveTaskSubject] = useState('Organic Chemistry · Ch. 4');
  const [justCompleted, setJustCompleted] = useState(false);
  const [ambientSound, setAmbientSoundState] = useState<string | null>(null);
  const [ambientVolume, setAmbientVolume] = useState(45);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const noiseNodeRef = useRef<AudioNode | null>(null);

  const totalSec = durations[mode] * 60;

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ durations }));
  }, [durations]);

  const playChime = useCallback(() => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(528, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(792, ctx.currentTime + 0.35);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.85);
    } catch {}
  }, []);

  const stopAmbientAudio = useCallback(() => {
    try {
      if (noiseNodeRef.current && 'stop' in noiseNodeRef.current) {
        (noiseNodeRef.current as AudioBufferSourceNode).stop();
      }
      noiseNodeRef.current = null;
      if (audioCtxRef.current) {
        audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
    } catch {}
  }, []);

  const startAmbientAudio = useCallback((kind: string, vol: number) => {
    stopAmbientAudio();
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = buffer.getChannelData(0);
      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        if (kind === 'Rain on glass') {
          output[i] = (lastOut + 0.04 * white) / 1.04;
          lastOut = output[i];
          output[i] *= 2.4;
        } else if (kind === 'Soft lo-fi') {
          output[i] = Math.sin(i / 180) * 0.12 + white * 0.04;
        } else {
          output[i] = white * 0.18;
        }
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = kind === 'Rain on glass' ? 950 : kind === 'Soft lo-fi' ? 600 : 1400;

      const gain = ctx.createGain();
      gain.gain.value = (vol / 100) * 0.25;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      audioCtxRef.current = ctx;
      gainRef.current = gain;
      noiseNodeRef.current = source;
    } catch {}
  }, [stopAmbientAudio]);

  const setAmbientSound = useCallback((sound: string | null) => {
    setAmbientSoundState(sound);
    if (!sound) stopAmbientAudio();
    else startAmbientAudio(sound, ambientVolume);
  }, [ambientVolume, startAmbientAudio, stopAmbientAudio]);

  useEffect(() => {
    if (gainRef.current) {
      gainRef.current.gain.value = (ambientVolume / 100) * 0.25;
    }
  }, [ambientVolume]);

  useEffect(() => () => stopAmbientAudio(), [stopAmbientAudio]);

  const recordSession = useCallback(async (mins: number, completed: boolean) => {
    if (!user || mins < 1) return;
    try {
      await apiFetch('/focus/sessions', {
        method: 'POST',
        body: JSON.stringify({
          task_id: activeTaskId,
          task_title: activeTaskTitle,
          mode,
          duration_minutes: mins,
          completed
        })
      });
    } catch {}
  }, [user, activeTaskId, activeTaskTitle, mode]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          setRunning(false);
          setJustCompleted(true);
          playChime();
          recordSession(durations[mode], true);
          showToast(`${mode === 'focus' ? 'Focus session' : 'Break'} complete!`, 'success');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, durations, mode, playChime, recordSession, showToast]);

  const setMode = (m: TimerMode) => {
    setRunning(false);
    setJustCompleted(false);
    setModeState(m);
    setRemainingSec(durations[m] * 60);
  };

  const toggleRun = () => {
    setJustCompleted(false);
    if (remainingSec === 0) setRemainingSec(durations[mode] * 60);
    setRunning((r) => !r);
  };

  const resetTimer = () => {
    setRunning(false);
    setJustCompleted(false);
    setRemainingSec(durations[mode] * 60);
  };

  const endSessionEarly = async () => {
    const elapsedMins = Math.max(1, Math.round((totalSec - remainingSec) / 60));
    setRunning(false);
    await recordSession(elapsedMins, false);
    setRemainingSec(durations[mode] * 60);
    showToast(`Saved ${elapsedMins}m session to focus history.`, 'info');
  };

  const updateDurations = (d: TimerDurations) => {
    const clean = {
      focus: Math.max(1, Math.min(120, d.focus)),
      short: Math.max(1, Math.min(60, d.short)),
      long: Math.max(1, Math.min(90, d.long))
    };
    setDurations(clean);
    setRunning(false);
    setRemainingSec(clean[mode] * 60);
  };

  const setActiveTask = (id: string | null, title: string, subject = 'Study Task') => {
    setActiveTaskId(id);
    setActiveTaskTitle(title);
    setActiveTaskSubject(subject);
  };

  const formatDisplay = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <TimerContext.Provider
      value={{
        mode,
        durations,
        remainingSec,
        totalSec,
        running,
        activeTaskId,
        activeTaskTitle,
        activeTaskSubject,
        justCompleted,
        ambientSound,
        ambientVolume,
        setMode,
        toggleRun,
        resetTimer,
        endSessionEarly,
        updateDurations,
        setActiveTask,
        dismissCompletion: () => setJustCompleted(false),
        setAmbientSound,
        setAmbientVolume,
        formatDisplay
      }}
    >
      {children}
    </TimerContext.Provider>
  );
}

export function useTimer() {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error('useTimer must be used within TimerProvider');
  return ctx;
}
