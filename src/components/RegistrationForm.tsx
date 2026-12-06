import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  RotateCcw,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  INFO_PSB_OPTIONS,
  JENIS_KELAMIN_OPTIONS,
  JENJANG_OPTIONS,
  YATIM_OPTIONS,
  type RegistrationFields,
} from '../types/psb.ts';
import {
  MAX_TRANSFER_FILE_BYTES,
  sanitizeRegistrationFields,
  validateAllRegistrationFields,
  validateSingleField,
  validateTransferFileMeta,
  verifyImageMagicBytes,
  type FieldName,
  type ValidationErrors,
} from '../utils/validation.ts';
import { ModernDatePicker } from './ModernDatePicker.tsx';

interface RegistrationFormProps {
  onSubmitRegistration: (
    fields: RegistrationFields,
    file: File,
    base64Data: string
  ) => Promise<boolean>;
  isSubmitting: boolean;
  submitError: string | null;
}

const INITIAL_VALUES: RegistrationFields = {
  jenjang: '',
  namaLengkap: '',
  jenisKelamin: '',
  tempatLahir: '',
  tanggalLahir: '',
  statusYatim: '',
  alamatDomisili: '',
  sekolahAsal: '',
  alamatSekolahAsal: '',
  jumlahHafalan: '',
  juzDihafal: '',
  tinggiBadan: '',
  beratBadan: '',
  hobi: '',
  citaCita: '',
  namaAyahWali: '',
  noHpAyahWali: '',
  namaIbu: '',
  noHpIbu: '',
  sumberInfo: '',
};

const QUICK_JUZ_OPTIONS = ['Belum Ada', 'Juz 30', 'Juz 29', 'Juz 28'];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      } else {
        reject(new Error('Gagal membaca file gambar.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const OPTIMIZE_THRESHOLD_BYTES = 900 * 1024;
const MAX_IMAGE_DIMENSION = 1600;

async function optimizeProofImage(file: File): Promise<File> {
  if (file.size <= OPTIMIZE_THRESHOLD_BYTES) {
    return file;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const scale = Math.min(
          1,
          MAX_IMAGE_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
        );
        const targetWidth = Math.max(1, Math.round(img.naturalWidth * scale));
        const targetHeight = Math.max(1, Math.round(img.naturalHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'bukti';
            resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.85
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export function RegistrationForm({
  onSubmitRegistration,
  isSubmitting,
  submitError,
}: RegistrationFormProps) {
  const [values, setValues] = useState<RegistrationFields>(INITIAL_VALUES);
  const [transferFile, setTransferFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [isDragging, setIsDragging] = useState(false);
  const [previewZoomOpen, setPreviewZoomOpen] = useState(false);
  const [resetNotice, setResetNotice] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!previewZoomOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [previewZoomOpen]);

  const completedCount = useMemo(() => {
    const filledFields = (Object.keys(values) as Array<keyof RegistrationFields>).filter((key) => {
      const val = values[key].trim();
      return val.length > 0 && !validateSingleField(key, val);
    }).length;
    const hasValidFile = Boolean(transferFile) && !errors.buktiTransfer;
    return filledFields + (hasValidFile ? 1 : 0);
  }, [values, transferFile, errors.buktiTransfer]);

  const completionPercent = useMemo(() => Math.round((completedCount / 21) * 100), [completedCount]);

  const resetAllFields = useCallback(() => {
    setValues(INITIAL_VALUES);
    setTransferFile(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setErrors({});
    setTouched({});
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const handleFieldChange = useCallback(
    (name: keyof RegistrationFields, nextValue: string) => {
      setValues((prev) => ({ ...prev, [name]: nextValue }));
      if (touched[name]) {
        const err = validateSingleField(name, nextValue);
        setErrors((prev) => ({ ...prev, [name]: err }));
      }
    },
    [touched]
  );

  const handleFieldBlur = useCallback((name: keyof RegistrationFields, currentValue: string) => {
    setTouched((prev) => ({ ...prev, [name]: true }));
    const err = validateSingleField(name, currentValue);
    setErrors((prev) => ({ ...prev, [name]: err }));
  }, []);

  const processSelectedFile = useCallback(async (file: File | null) => {
    setTouched((prev) => ({ ...prev, buktiTransfer: true }));
    if (!file) {
      setTransferFile(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setErrors((prev) => ({
        ...prev,
        buktiTransfer: 'Bukti transfer pendaftaran wajib diunggah.',
      }));
      return;
    }

    const metaError = validateTransferFileMeta({
      name: file.name,
      type: file.type,
      size: file.size,
    });

    if (metaError) {
      setTransferFile(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      setErrors((prev) => ({ ...prev, buktiTransfer: metaError }));
      return;
    }

    try {
      const headerSlice = await file.slice(0, 16).arrayBuffer();
      const detectedMime = verifyImageMagicBytes(new Uint8Array(headerSlice));
      if (!detectedMime) {
        setTransferFile(null);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        if (fileInputRef.current) fileInputRef.current.value = '';
        setErrors((prev) => ({
          ...prev,
          buktiTransfer:
            'File bukan gambar JPG atau PNG asli. Pastikan berkas tidak rusak atau diubah ekstensinya.',
        }));
        return;
      }

      const preparedFile = await optimizeProofImage(file);
      const objectUrl = URL.createObjectURL(preparedFile);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objectUrl;
      });
      setTransferFile(preparedFile);
      setErrors((prev) => ({ ...prev, buktiTransfer: undefined }));
    } catch {
      setErrors((prev) => ({
        ...prev,
        buktiTransfer: 'Gagal memverifikasi file gambar. Silakan coba file lain.',
      }));
    }
  }, []);

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    void processSelectedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    void processSelectedFile(file);
  };

  const handleQuickJuzClick = (chip: string) => {
    setTouched((prev) => ({ ...prev, juzDihafal: true }));
    if (chip === 'Belum Ada' || chip === 'Juz 1-30') {
      handleFieldChange('juzDihafal', chip);
      if (chip === 'Belum Ada' && !values.jumlahHafalan) {
        handleFieldChange('jumlahHafalan', '0');
      }
      if (chip === 'Juz 1-30') {
        handleFieldChange('jumlahHafalan', '30');
      }
      return;
    }

    const current = values.juzDihafal.trim();
    let nextVal = chip;
    if (current && current !== 'Belum Ada' && current !== 'Juz 1-30') {
      const parts = current
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      if (!parts.includes(chip)) {
        nextVal = [...parts, chip].join(', ');
      } else {
        nextVal = parts.join(', ');
      }
    }
    handleFieldChange('juzDihafal', nextVal);
  };

  const handleManualReset = () => {
    resetAllFields();
    setPreviewZoomOpen(false);
    setResetNotice(true);
    setTimeout(() => setResetNotice(false), 2500);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const allTouched: Partial<Record<FieldName, boolean>> = {
      buktiTransfer: true,
    };
    (Object.keys(values) as Array<keyof RegistrationFields>).forEach((k) => {
      allTouched[k] = true;
    });
    setTouched(allTouched);

    const validationErrors = validateAllRegistrationFields(
      values,
      transferFile
        ? {
            name: transferFile.name,
            type: transferFile.type,
            size: transferFile.size,
          }
        : null
    );

    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0 || !transferFile) {
      const firstErrorKey = Object.keys(validationErrors)[0];
      if (firstErrorKey && formRef.current) {
        const el = formRef.current.querySelector<HTMLElement>(
          `[data-field="${firstErrorKey}"]`
        );
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el?.focus();
      }
      return;
    }

    const sanitized = sanitizeRegistrationFields(values);
    const base64Data = await fileToBase64(transferFile);
    const succeeded = await onSubmitRegistration(sanitized, transferFile, base64Data);
    if (succeeded) {
      resetAllFields();
    }
  };

  const inputBaseClass = (hasError: boolean) =>
    `mt-1.5 block min-h-[46px] w-full rounded-lg border bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none sm:min-h-[42px] sm:text-sm ${
      hasError
        ? 'border-red-500 focus:border-red-600 focus:ring-2 focus:ring-red-500/20'
        : 'border-slate-300 focus:border-[#166db3] focus:ring-2 focus:ring-[#166db3]/20'
    }`;

  return (
    <section id="formulir-psb" className="bg-slate-50 py-6 sm:py-12 lg:py-14">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        {/* Section Heading & Live Progress */}
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:pb-6">
          <div>
            <p className="font-display text-xs font-semibold tracking-wide text-[#166db3]">
              Formulir Pendaftaran Online
            </p>
            <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-slate-900 sm:mt-1.5 sm:text-3xl">
              Data Calon Santri Baru
            </h2>
            <p className="mt-1 font-body text-xs leading-relaxed text-slate-600 sm:mt-1.5 sm:text-sm">
              Tanda <span className="text-red-600">*</span> wajib diisi dengan data yang benar.
            </p>
          </div>

          <div className="w-full shrink-0 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 sm:w-64 sm:border-0 sm:bg-transparent sm:p-0">
            <div className="flex items-center justify-between text-xs font-medium text-slate-600">
              <span>Kelengkapan Data</span>
              <span className="font-display font-bold text-[#166db3] tabular-nums">
                {completionPercent}%
              </span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 sm:mt-2">
              <div
                className="h-full rounded-full bg-[#166db3] transition-transform duration-300 origin-left"
                style={{ transform: `scaleX(${completionPercent / 100})` }}
              />
            </div>
          </div>
        </div>

        {resetNotice && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-medium text-sky-900 sm:mt-6"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#166db3]" />
            <span>Seluruh kolom formulir berhasil direset.</span>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 sm:mt-6"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{submitError}</span>
          </div>
        )}

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className="mt-5 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:mt-8 sm:rounded-2xl sm:p-8 lg:p-10"
        >
          <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:gap-y-5 md:grid-cols-12">
              {/* 1. Jenjang Pendaftaran */}
              <div className="md:col-span-6">
                <label htmlFor="jenjang" className="block text-sm font-semibold text-slate-800">
                  Jenjang Pendaftaran <span className="text-red-600">*</span>
                </label>
                <select
                  id="jenjang"
                  data-field="jenjang"
                  required
                  value={values.jenjang}
                  onChange={(e) => handleFieldChange('jenjang', e.target.value)}
                  onBlur={(e) => handleFieldBlur('jenjang', e.target.value)}
                  aria-invalid={Boolean(errors.jenjang)}
                  className={inputBaseClass(Boolean(errors.jenjang))}
                >
                  <option value="">-- Pilih Jenjang Pendaftaran --</option>
                  {JENJANG_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                {errors.jenjang && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.jenjang}</span>
                  </p>
                )}
              </div>

              {/* 2. Nama Lengkap */}
              <div className="md:col-span-6">
                <label htmlFor="namaLengkap" className="block text-sm font-semibold text-slate-800">
                  Nama Lengkap Calon Santri <span className="text-red-600">*</span>
                </label>
                <input
                  id="namaLengkap"
                  data-field="namaLengkap"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={100}
                  placeholder="Sesuai Ijazah"
                  value={values.namaLengkap}
                  onChange={(e) => handleFieldChange('namaLengkap', e.target.value)}
                  onBlur={(e) => handleFieldBlur('namaLengkap', e.target.value)}
                  aria-invalid={Boolean(errors.namaLengkap)}
                  className={inputBaseClass(Boolean(errors.namaLengkap))}
                />
                {errors.namaLengkap && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.namaLengkap}</span>
                  </p>
                )}
              </div>

              {/* 3. Jenis Kelamin */}
              <div className="md:col-span-6">
                <label
                  id="jenisKelamin-label"
                  htmlFor="jenisKelamin"
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById('jenisKelamin')?.focus();
                  }}
                  className="block text-sm font-semibold text-slate-800"
                >
                  Jenis Kelamin <span className="text-red-600">*</span>
                </label>
                <div
                  role="radiogroup"
                  aria-labelledby="jenisKelamin-label"
                  className="mt-1.5 grid grid-cols-2 gap-3"
                >
                  {JENIS_KELAMIN_OPTIONS.map((gender) => {
                    const active = values.jenisKelamin === gender;
                    return (
                      <button
                        key={gender}
                        id={gender === 'Laki-laki' ? 'jenisKelamin' : undefined}
                        type="button"
                        data-field={gender === 'Laki-laki' ? 'jenisKelamin' : undefined}
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          setTouched((prev) => ({ ...prev, jenisKelamin: true }));
                          handleFieldChange('jenisKelamin', gender);
                          setErrors((prev) => ({ ...prev, jenisKelamin: undefined }));
                        }}
                        className={`flex min-h-[46px] items-center justify-center gap-2 rounded-lg border px-4 py-2 font-body text-base font-normal transition-colors cursor-pointer sm:min-h-[42px] sm:text-sm ${
                          active
                            ? 'border-[#166db3] bg-[#eff7fd] text-[#166db3] ring-1 ring-[#166db3]'
                            : errors.jenisKelamin
                              ? 'border-red-400 bg-white text-slate-700 hover:bg-slate-50'
                              : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
                        }`}
                      >
                        {active && <Check className="h-4 w-4 shrink-0" />}
                        <span>{gender}</span>
                      </button>
                    );
                  })}
                </div>
                {errors.jenisKelamin && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.jenisKelamin}</span>
                  </p>
                )}
              </div>

              {/* 4. Yatim / Tidak */}
              <div className="md:col-span-6">
                <label htmlFor="statusYatim" className="block text-sm font-semibold text-slate-800">
                  Status Yatim / Tidak <span className="text-red-600">*</span>
                </label>
                <select
                  id="statusYatim"
                  data-field="statusYatim"
                  required
                  value={values.statusYatim}
                  onChange={(e) => handleFieldChange('statusYatim', e.target.value)}
                  onBlur={(e) => handleFieldBlur('statusYatim', e.target.value)}
                  aria-invalid={Boolean(errors.statusYatim)}
                  className={inputBaseClass(Boolean(errors.statusYatim))}
                >
                  <option value="">-- Pilih Status --</option>
                  {YATIM_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                {errors.statusYatim && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.statusYatim}</span>
                  </p>
                )}
              </div>

              {/* 5. Tempat Lahir */}
              <div className="md:col-span-6">
                <label htmlFor="tempatLahir" className="block text-sm font-semibold text-slate-800">
                  Tempat Lahir <span className="text-red-600">*</span>
                </label>
                <input
                  id="tempatLahir"
                  data-field="tempatLahir"
                  type="text"
                  required
                  maxLength={80}
                  placeholder="Sesuai Ijazah"
                  value={values.tempatLahir}
                  onChange={(e) => handleFieldChange('tempatLahir', e.target.value)}
                  onBlur={(e) => handleFieldBlur('tempatLahir', e.target.value)}
                  aria-invalid={Boolean(errors.tempatLahir)}
                  className={inputBaseClass(Boolean(errors.tempatLahir))}
                />
                {errors.tempatLahir && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.tempatLahir}</span>
                  </p>
                )}
              </div>

              {/* 6. Tanggal Lahir */}
              <div className="md:col-span-6">
                <label htmlFor="tanggalLahir" className="block text-sm font-semibold text-slate-800">
                  Tanggal Lahir <span className="text-red-600">*</span>
                </label>
                <ModernDatePicker
                  id="tanggalLahir"
                  value={values.tanggalLahir}
                  hasError={Boolean(errors.tanggalLahir)}
                  onChange={(nextDate) => handleFieldChange('tanggalLahir', nextDate)}
                  onBlur={(currentDate) => handleFieldBlur('tanggalLahir', currentDate)}
                />
                {errors.tanggalLahir && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.tanggalLahir}</span>
                  </p>
                )}
              </div>

              {/* 7. Alamat Domisili */}
              <div className="md:col-span-12">
                <label
                  htmlFor="alamatDomisili"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Alamat Domisili Saat Ini <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="alamatDomisili"
                  data-field="alamatDomisili"
                  required
                  rows={2}
                  maxLength={300}
                  placeholder="Jl. Salak RT. 11 Tanah Grogot"
                  value={values.alamatDomisili}
                  onChange={(e) => handleFieldChange('alamatDomisili', e.target.value)}
                  onBlur={(e) => handleFieldBlur('alamatDomisili', e.target.value)}
                  aria-invalid={Boolean(errors.alamatDomisili)}
                  className={inputBaseClass(Boolean(errors.alamatDomisili))}
                />
                {errors.alamatDomisili && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.alamatDomisili}</span>
                  </p>
                )}
              </div>

              {/* 8. Sekolah Asal */}
              <div className="md:col-span-6">
                <label htmlFor="sekolahAsal" className="block text-sm font-semibold text-slate-800">
                  Sekolah Asal <span className="text-red-600">*</span>
                </label>
                <input
                  id="sekolahAsal"
                  data-field="sekolahAsal"
                  type="text"
                  required
                  maxLength={120}
                  placeholder="SDIT Harapan Bangsa"
                  value={values.sekolahAsal}
                  onChange={(e) => handleFieldChange('sekolahAsal', e.target.value)}
                  onBlur={(e) => handleFieldBlur('sekolahAsal', e.target.value)}
                  aria-invalid={Boolean(errors.sekolahAsal)}
                  className={inputBaseClass(Boolean(errors.sekolahAsal))}
                />
                {errors.sekolahAsal && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.sekolahAsal}</span>
                  </p>
                )}
              </div>

              {/* 9. Alamat Sekolah Asal */}
              <div className="md:col-span-6">
                <label
                  htmlFor="alamatSekolahAsal"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Alamat Sekolah Asal <span className="text-red-600">*</span>
                </label>
                <input
                  id="alamatSekolahAsal"
                  data-field="alamatSekolahAsal"
                  type="text"
                  required
                  maxLength={250}
                  placeholder="Jl. Pemuda No. 1 Tanah Grogot"
                  value={values.alamatSekolahAsal}
                  onChange={(e) => handleFieldChange('alamatSekolahAsal', e.target.value)}
                  onBlur={(e) => handleFieldBlur('alamatSekolahAsal', e.target.value)}
                  aria-invalid={Boolean(errors.alamatSekolahAsal)}
                  className={inputBaseClass(Boolean(errors.alamatSekolahAsal))}
                />
                {errors.alamatSekolahAsal && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.alamatSekolahAsal}</span>
                  </p>
                )}
              </div>

              {/* 10. Jumlah Hafalan Al-Qur'an */}
              <div className="md:col-span-6">
                <label
                  htmlFor="jumlahHafalan"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Jumlah Hafalan Al-Qur&apos;an <span className="text-red-600">*</span>
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="jumlahHafalan"
                    data-field="jumlahHafalan"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={30}
                    step="0.5"
                    required
                    placeholder="0 - 30"
                    value={values.jumlahHafalan}
                    onChange={(e) => handleFieldChange('jumlahHafalan', e.target.value)}
                    onBlur={(e) => handleFieldBlur('jumlahHafalan', e.target.value)}
                    aria-invalid={Boolean(errors.jumlahHafalan)}
                    className={`block min-h-[46px] w-full rounded-lg border bg-white py-2.5 pl-3.5 pr-14 text-base text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none sm:min-h-[42px] sm:text-sm ${
                      errors.jumlahHafalan
                        ? 'border-red-500 focus:border-red-600 focus:ring-2 focus:ring-red-500/20'
                        : 'border-slate-300 focus:border-[#166db3] focus:ring-2 focus:ring-[#166db3]/20'
                    }`}
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-semibold text-slate-500">
                    Juz
                  </span>
                </div>
                {errors.jumlahHafalan && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.jumlahHafalan}</span>
                  </p>
                )}
              </div>

              {/* 11. Juz yang Dihafal */}
              <div className="md:col-span-6">
                <label htmlFor="juzDihafal" className="block text-sm font-semibold text-slate-800">
                  Juz yang Dihafal <span className="text-red-600">*</span>
                </label>
                <input
                  id="juzDihafal"
                  data-field="juzDihafal"
                  type="text"
                  required
                  maxLength={150}
                  placeholder='Contoh: Juz 30, Juz 29 (atau pilih "Belum Ada")'
                  value={values.juzDihafal}
                  onChange={(e) => handleFieldChange('juzDihafal', e.target.value)}
                  onBlur={(e) => handleFieldBlur('juzDihafal', e.target.value)}
                  aria-invalid={Boolean(errors.juzDihafal)}
                  className={inputBaseClass(Boolean(errors.juzDihafal))}
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {QUICK_JUZ_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => handleQuickJuzClick(opt)}
                      className="min-h-[34px] rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-[#166db3]/50 hover:bg-[#eff7fd] hover:text-[#166db3] cursor-pointer"
                    >
                      + {opt}
                    </button>
                  ))}
                </div>
                {errors.juzDihafal && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.juzDihafal}</span>
                  </p>
                )}
              </div>

              {/* 12. Tinggi Badan */}
              <div className="md:col-span-6">
                <label htmlFor="tinggiBadan" className="block text-sm font-semibold text-slate-800">
                  Tinggi Badan <span className="text-red-600">*</span>
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="tinggiBadan"
                    data-field="tinggiBadan"
                    type="number"
                    inputMode="numeric"
                    min={70}
                    max={230}
                    step="1"
                    required
                    placeholder="Contoh: 152"
                    value={values.tinggiBadan}
                    onChange={(e) => handleFieldChange('tinggiBadan', e.target.value)}
                    onBlur={(e) => handleFieldBlur('tinggiBadan', e.target.value)}
                    aria-invalid={Boolean(errors.tinggiBadan)}
                    className={`block min-h-[46px] w-full rounded-lg border bg-white py-2.5 pl-3.5 pr-12 text-base text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none sm:min-h-[42px] sm:text-sm ${
                      errors.tinggiBadan
                        ? 'border-red-500 focus:border-red-600 focus:ring-2 focus:ring-red-500/20'
                        : 'border-slate-300 focus:border-[#166db3] focus:ring-2 focus:ring-[#166db3]/20'
                    }`}
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-semibold text-slate-500">
                    cm
                  </span>
                </div>
                {errors.tinggiBadan && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.tinggiBadan}</span>
                  </p>
                )}
              </div>

              {/* 13. Berat Badan */}
              <div className="md:col-span-6">
                <label htmlFor="beratBadan" className="block text-sm font-semibold text-slate-800">
                  Berat Badan <span className="text-red-600">*</span>
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="beratBadan"
                    data-field="beratBadan"
                    type="number"
                    inputMode="decimal"
                    min={12}
                    max={180}
                    step="0.5"
                    required
                    placeholder="Contoh: 45"
                    value={values.beratBadan}
                    onChange={(e) => handleFieldChange('beratBadan', e.target.value)}
                    onBlur={(e) => handleFieldBlur('beratBadan', e.target.value)}
                    aria-invalid={Boolean(errors.beratBadan)}
                    className={`block min-h-[46px] w-full rounded-lg border bg-white py-2.5 pl-3.5 pr-12 text-base text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none sm:min-h-[42px] sm:text-sm ${
                      errors.beratBadan
                        ? 'border-red-500 focus:border-red-600 focus:ring-2 focus:ring-red-500/20'
                        : 'border-slate-300 focus:border-[#166db3] focus:ring-2 focus:ring-[#166db3]/20'
                    }`}
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-semibold text-slate-500">
                    kg
                  </span>
                </div>
                {errors.beratBadan && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.beratBadan}</span>
                  </p>
                )}
              </div>

              {/* 14. Hobi */}
              <div className="md:col-span-6">
                <label htmlFor="hobi" className="block text-sm font-semibold text-slate-800">
                  Hobi <span className="text-red-600">*</span>
                </label>
                <input
                  id="hobi"
                  data-field="hobi"
                  type="text"
                  required
                  maxLength={100}
                  placeholder="Contoh: Membaca, Memanah, Futsal"
                  value={values.hobi}
                  onChange={(e) => handleFieldChange('hobi', e.target.value)}
                  onBlur={(e) => handleFieldBlur('hobi', e.target.value)}
                  aria-invalid={Boolean(errors.hobi)}
                  className={inputBaseClass(Boolean(errors.hobi))}
                />
                {errors.hobi && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.hobi}</span>
                  </p>
                )}
              </div>

              {/* 15. Cita-cita */}
              <div className="md:col-span-6">
                <label htmlFor="citaCita" className="block text-sm font-semibold text-slate-800">
                  Cita-cita <span className="text-red-600">*</span>
                </label>
                <input
                  id="citaCita"
                  data-field="citaCita"
                  type="text"
                  required
                  maxLength={100}
                  placeholder="Contoh: Hafidz Qur'an, Dokter, Insinyur"
                  value={values.citaCita}
                  onChange={(e) => handleFieldChange('citaCita', e.target.value)}
                  onBlur={(e) => handleFieldBlur('citaCita', e.target.value)}
                  aria-invalid={Boolean(errors.citaCita)}
                  className={inputBaseClass(Boolean(errors.citaCita))}
                />
                {errors.citaCita && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.citaCita}</span>
                  </p>
                )}
              </div>

              {/* 16. Nama Ayah / Wali */}
              <div className="md:col-span-6">
                <label
                  htmlFor="namaAyahWali"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Nama Ayah/Wali <span className="text-red-600">*</span>
                </label>
                <input
                  id="namaAyahWali"
                  data-field="namaAyahWali"
                  type="text"
                  required
                  maxLength={100}
                  placeholder="Nama lengkap Ayah atau Wali"
                  value={values.namaAyahWali}
                  onChange={(e) => handleFieldChange('namaAyahWali', e.target.value)}
                  onBlur={(e) => handleFieldBlur('namaAyahWali', e.target.value)}
                  aria-invalid={Boolean(errors.namaAyahWali)}
                  className={inputBaseClass(Boolean(errors.namaAyahWali))}
                />
                {errors.namaAyahWali && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.namaAyahWali}</span>
                  </p>
                )}
              </div>

              {/* 17. No. HP Ayah / Wali */}
              <div className="md:col-span-6">
                <label
                  htmlFor="noHpAyahWali"
                  className="block text-sm font-semibold text-slate-800"
                >
                  No. HP Ayah/Wali <span className="text-red-600">*</span>
                </label>
                <input
                  id="noHpAyahWali"
                  data-field="noHpAyahWali"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  maxLength={18}
                  placeholder="08xxxxxxxxxx"
                  value={values.noHpAyahWali}
                  onChange={(e) => handleFieldChange('noHpAyahWali', e.target.value)}
                  onBlur={(e) => handleFieldBlur('noHpAyahWali', e.target.value)}
                  aria-invalid={Boolean(errors.noHpAyahWali)}
                  className={`${inputBaseClass(Boolean(errors.noHpAyahWali))} tabular-nums`}
                />
                {errors.noHpAyahWali && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.noHpAyahWali}</span>
                  </p>
                )}
              </div>

              {/* 18. Nama Ibu */}
              <div className="md:col-span-6">
                <label htmlFor="namaIbu" className="block text-sm font-semibold text-slate-800">
                  Nama Ibu Kandung <span className="text-red-600">*</span>
                </label>
                <input
                  id="namaIbu"
                  data-field="namaIbu"
                  type="text"
                  required
                  maxLength={100}
                  placeholder="Nama lengkap Ibu"
                  value={values.namaIbu}
                  onChange={(e) => handleFieldChange('namaIbu', e.target.value)}
                  onBlur={(e) => handleFieldBlur('namaIbu', e.target.value)}
                  aria-invalid={Boolean(errors.namaIbu)}
                  className={inputBaseClass(Boolean(errors.namaIbu))}
                />
                {errors.namaIbu && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.namaIbu}</span>
                  </p>
                )}
              </div>

              {/* 19. No. HP Ibu */}
              <div className="md:col-span-6">
                <label htmlFor="noHpIbu" className="block text-sm font-semibold text-slate-800">
                  No. HP / WhatsApp Ibu <span className="text-red-600">*</span>
                </label>
                <input
                  id="noHpIbu"
                  data-field="noHpIbu"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  maxLength={18}
                  placeholder="08xxxxxxxxxx"
                  value={values.noHpIbu}
                  onChange={(e) => handleFieldChange('noHpIbu', e.target.value)}
                  onBlur={(e) => handleFieldBlur('noHpIbu', e.target.value)}
                  aria-invalid={Boolean(errors.noHpIbu)}
                  className={`${inputBaseClass(Boolean(errors.noHpIbu))} tabular-nums`}
                />
                {errors.noHpIbu && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.noHpIbu}</span>
                  </p>
                )}
              </div>

              {/* 20. Dapat Info PSB Dari */}
              <div className="md:col-span-12">
                <label htmlFor="sumberInfo" className="block text-sm font-semibold text-slate-800">
                  Dapat Info PSB Dari <span className="text-red-600">*</span>
                </label>
                <select
                  id="sumberInfo"
                  data-field="sumberInfo"
                  required
                  value={values.sumberInfo}
                  onChange={(e) => handleFieldChange('sumberInfo', e.target.value)}
                  onBlur={(e) => handleFieldBlur('sumberInfo', e.target.value)}
                  aria-invalid={Boolean(errors.sumberInfo)}
                  className={inputBaseClass(Boolean(errors.sumberInfo))}
                >
                  <option value="">-- Pilih Sumber Informasi --</option>
                  {INFO_PSB_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                {errors.sumberInfo && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.sumberInfo}</span>
                  </p>
                )}
              </div>
              {/* 21. Upload Bukti Transfer */}
              <div className={transferFile && previewUrl ? 'md:col-span-6' : 'md:col-span-12'}>
                <label className="block text-sm font-semibold text-slate-800">
                  Bukti Transfer Uang Pendaftaran <span className="text-red-600">*</span>
                </label>

                <input
                  ref={fileInputRef}
                  id="buktiTransfer"
                  data-field="buktiTransfer"
                  type="file"
                  accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                  onChange={handleFileInputChange}
                  className="sr-only"
                />

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`mt-1.5 flex min-h-[164px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors sm:min-h-[220px] sm:py-6 ${
                    isDragging
                      ? 'border-[#166db3] bg-[#eff7fd]'
                      : errors.buktiTransfer
                        ? 'border-red-400 bg-red-50/40 hover:border-red-500'
                        : 'border-slate-300 bg-slate-50/70 hover:border-[#166db3] hover:bg-[#eff7fd]/40'
                  }`}
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white shadow-xs">
                    <Upload className="h-5 w-5 text-[#166db3]" />
                  </div>
                  <p className="mt-3 font-display text-sm font-semibold text-slate-800">
                    {transferFile
                      ? 'Klik atau seret file baru untuk mengganti'
                      : 'Klik untuk pilih atau seret file ke sini'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Hanya format <strong className="text-slate-500">JPG, JPEG, PNG</strong> ·
                    Maksimal ({(MAX_TRANSFER_FILE_BYTES / (1024 * 1024)).toFixed(0)} MB)
                  </p>
                </div>

                {errors.buktiTransfer && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.buktiTransfer}</span>
                  </p>
                )}
              </div>

              {/* Preview Hasil Upload: hanya muncul setelah user berhasil upload */}
              {transferFile && previewUrl && (
                <div className="md:col-span-6">
                  <span className="block text-sm font-semibold text-slate-800">
                    Preview Hasil Upload
                  </span>

                  <div className="mt-1.5 flex min-h-[220px] flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-white">
                      <img
                        src={previewUrl}
                        alt="Pratinjau bukti transfer pendaftaran"
                        onClick={() => setPreviewZoomOpen(true)}
                        className="h-44 w-full cursor-zoom-in object-contain bg-slate-100/60"
                      />
                      <button
                        type="button"
                        onClick={() => setPreviewZoomOpen(true)}
                        className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-800 shadow-xs hover:border-[#166db3] hover:text-[#166db3] cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Perbesar</span>
                      </button>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Berkas Terverifikasi</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600 tabular-nums">
                            {formatFileSize(transferFile.size)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs font-medium text-slate-700">
                          {transferFile.name}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#166db3] hover:text-[#166db3] sm:min-h-[32px] sm:px-2.5 cursor-pointer"
                        >
                          Ganti
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewZoomOpen(false);
                            void processSelectedFile(null);
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 sm:min-h-[32px] sm:px-2.5 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
          </div>

          {previewZoomOpen && previewUrl && transferFile && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Preview Bukti Transfer"
              onClick={() => setPreviewZoomOpen(false)}
            >
              <div
                className="relative max-h-[92dvh] w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl sm:p-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div className="min-w-0 pr-3">
                    <p className="truncate font-display text-sm font-bold text-slate-900">
                      Preview Bukti Transfer: {transferFile.name}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Ukuran: {formatFileSize(transferFile.size)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewZoomOpen(false)}
                    aria-label="Tutup preview"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 sm:h-8 sm:w-8 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-3 flex max-h-[72dvh] items-center justify-center overflow-auto rounded-lg bg-slate-100 p-2">
                  <img
                    src={previewUrl}
                    alt="Preview ukuran penuh bukti transfer"
                    className="max-h-[68dvh] w-auto rounded object-contain"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Form Action Footer */}
          <div className="mt-8 flex flex-col-reverse items-stretch justify-between gap-3 border-t border-slate-200 pt-5 sm:mt-10 sm:flex-row sm:items-center sm:pt-6">
            <button
              type="button"
              onClick={handleManualReset}
              disabled={isSubmitting}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:min-h-[44px] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset Formulir</span>
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#166db3] px-7 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#135d99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166db3] disabled:opacity-60 sm:min-h-[46px] cursor-pointer"
            >
              <Send className="h-4 w-4" />
              <span>{isSubmitting ? 'Mengirim Data...' : 'Kirim Pendaftaran'}</span>
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
