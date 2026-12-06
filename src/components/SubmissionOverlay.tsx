import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Loader2 } from 'lucide-react';

interface SubmissionOverlayProps {
  visible: boolean;
  stage: number;
}

const STAGES = [
  'Memvalidasi kelengkapan data',
  'Memverifikasi berkas',
  'Mengirim data ke sistem',
];

export function SubmissionOverlay({ visible, stage }: SubmissionOverlayProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 px-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="loading-dialog-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl"
          >
            <div className="flex flex-col items-center text-center">
              <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[#eff7fd]">
                <Loader2 className="h-9 w-9 animate-spin text-[#166db3]" />
              </div>

              <h3
                id="loading-dialog-title"
                className="mt-5 font-display text-lg font-bold text-slate-900"
              >
                Memproses Pendaftaran Santri Baru
              </h3>
              <p className="mt-1.5 text-sm text-slate-600">
                Jangan tutup halaman ini.
              </p>

              <div className="mt-6 w-full space-y-2.5 text-left">
                {STAGES.map((label, idx) => {
                  const isDone = stage > idx;
                  const isCurrent = stage === idx;
                  return (
                    <div
                      key={label}
                      className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium transition-colors ${
                        isDone
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : isCurrent
                            ? 'border-[#166db3]/40 bg-[#eff7fd] text-[#166db3]'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <Loader2
                          className={`h-4 w-4 shrink-0 ${
                            isCurrent ? 'animate-spin text-[#166db3]' : 'opacity-40'
                          }`}
                        />
                      )}
                      <span>{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
