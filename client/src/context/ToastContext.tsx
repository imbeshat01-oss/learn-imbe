import React, { createContext, useContext, useState, useCallback } from 'react';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface ToastContextValue {
  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => {
      const filtered = prev.filter((t) => !(t.message === message && t.tone === tone));
      return [...filtered.slice(-2), { id, message, tone }];
    });
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-[340px] pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto rounded-card px-lg py-md backdrop-blur-2xl border shadow-lg text-body-md flex items-center gap-sm imbe-toast-in ${
              t.tone === 'error'
                ? 'bg-error/20 border-error/50 text-primary-text'
                : t.tone === 'success'
                ? 'bg-success/20 border-success/50 text-primary-text'
                : 'bg-surface-elevated/95 border-white/[0.16] text-primary-text'
            }`}
          >
            <span className="material-symbols-outlined text-[18px] shrink-0">
              {t.tone === 'error' ? 'error' : t.tone === 'success' ? 'check_circle' : 'info'}
            </span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
