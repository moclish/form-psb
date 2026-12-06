import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
} from 'lucide-react';
import { useState } from 'react';
import type { SubmissionSuccessData } from '../types/psb.ts';

interface SuccessPageProps {
  data: SubmissionSuccessData;
  onRegisterAnother: () => void;
}

export function SuccessPage({ data, onRegisterAnother }: SuccessPageProps) {
  const { record, whatsappGroupUrl, whatsappGroupLabel } = data;
  const isPutra = record.jenisKelamin === 'Laki-laki';
  const [copiedLink, setCopiedLink] = useState(false);
  const [hasClickedJoin, setHasClickedJoin] = useState(false);

  const handleCopyGroupLink = async () => {
    try {
      await navigator.clipboard.writeText(whatsappGroupUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <main className="min-h-[calc(100vh-8rem)] bg-slate-50 py-6 sm:py-14">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:rounded-2xl sm:p-10"
        >
          {/* Confirmation Banner */}
          <div className="flex items-start gap-3.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div className="text-sm">
              <p className="font-display font-bold">Proses Pendaftaran Berhasil!</p>
              <p className="mt-0.5 text-emerald-800">
                Data calon santri telah tersimpan di sistem pendaftaran.
              </p>
            </div>
          </div>

          {/* Header Summary */}
          <div className="mt-6 text-center sm:mt-7">
            <p className="font-display text-xs font-semibold tracking-wide text-[#166db3]">
              Konfirmasi Pendaftaran Santri Baru
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-900 text-balance sm:text-3xl">
              Ahlan wa Sahlan, {record.namaLengkap}
            </h1>
            <p className="mt-2 font-body text-sm text-slate-600 sm:text-base">
              Simpan kode pendaftaran di bawah ini dan segera bergabung ke grup WhatsApp resmi
              khusus PSB.
            </p>
          </div>

          {/* Registration Details Grid */}
          <div className="mt-6 grid grid-cols-1 gap-3.5 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:mt-7 sm:grid-cols-2 sm:gap-4 sm:p-5">
            <div>
              <p className="text-xs font-medium text-slate-500">Nama Lengkap Pendaftar</p>
              <p className="mt-1 font-display text-base font-bold text-slate-900 break-words">
                {record.namaLengkap}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Kode Pendaftaran</p>
              <p className="mt-1 font-display text-base font-bold text-[#166db3] tabular-nums">
                {record.registrationCode}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Jenjang Pendaftaran</p>
              <p className="mt-1 font-display text-base font-semibold text-slate-900">
                {record.jenjang}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Jenis Kelamin</p>
              <p className="mt-1 font-display text-base font-semibold text-slate-900">
                {record.jenisKelamin}
              </p>
            </div>
          </div>

          {/* Highlighted Interactive WhatsApp Group Focal Card */}
          <motion.section
            aria-labelledby="whatsapp-group-heading"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="mt-6 overflow-hidden rounded-2xl bg-gradient-to-br from-[#0f4c7d] via-[#135d99] to-[#166db3] p-5 text-white shadow-md shadow-[#166db3]/20 sm:mt-8 sm:p-7"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
                <MessageCircle className="h-6 w-6 text-white" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-sky-100">
                  <span>Langkah Wajib Selanjutnya</span>
                  <span aria-hidden="true">·</span>
                  <span>Khusus Santri {isPutra ? 'Putra' : 'Putri'}</span>
                </div>

                <h2
                  id="whatsapp-group-heading"
                  className="mt-1.5 font-display text-lg font-bold tracking-tight text-white text-balance sm:text-xl"
                >
                  {whatsappGroupLabel}
                </h2>

                <p className="mt-1.5 font-body text-sm leading-relaxed text-sky-50/90">
                  Agar tidak tertinggal jadwal tes seleksi dan informasi daftar ulang, silakan
                  langsung masuk ke grup WhatsApp resmi berikut:
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 items-stretch gap-2.5 sm:mt-6 sm:grid-cols-12 sm:gap-3">
              <a
                href={whatsappGroupUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setHasClickedJoin(true)}
                className="group inline-flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-white px-5 py-3 text-center font-display text-sm font-bold text-[#0f4c7d] shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#eff7fd] active:translate-y-0 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:col-span-9"
              >
                <MessageCircle className="h-5 w-5 shrink-0 text-[#166db3]" />
                <span>Masuk ke {whatsappGroupLabel}</span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#166db3] transition-transform duration-150 group-hover:translate-x-1" />
              </a>

              <button
                type="button"
                onClick={() => void handleCopyGroupLink()}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/15 px-4 py-3 font-display text-xs font-semibold text-white whitespace-nowrap transition-colors duration-150 hover:bg-white/25 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:col-span-3 sm:min-h-[52px] cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-4 w-4 shrink-0 text-emerald-200" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" />
                    <span>Salin Link</span>
                  </>
                )}
              </button>
            </div>

            {hasClickedJoin && (
              <p className="mt-3.5 flex items-center gap-2 text-xs font-medium text-sky-100">
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Halaman undangan grup telah dibuka. Jika tidak otomatis terbuka, gunakan tombol{' '}
                  <strong>Salin Link</strong> lalu buka di browser atau aplikasi WhatsApp.
                </span>
              </p>
            )}
          </motion.section>

          {/* Return Action */}
          <div className="mt-6 flex flex-col-reverse items-stretch justify-between gap-3 border-t border-slate-200 pt-5 sm:mt-8 sm:flex-row sm:items-center sm:pt-6">
            <button
              type="button"
              onClick={onRegisterAnother}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Daftarkan Santri Lain</span>
            </button>

            <span className="text-center text-xs text-slate-500 tabular-nums sm:text-right">
              {new Date(record.submittedAt).toLocaleString('id-ID', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
          </div>
        </motion.div>
      </div>
    </main>
  );
}
