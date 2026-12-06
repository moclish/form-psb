import {
  INFO_PSB_OPTIONS,
  JENIS_KELAMIN_OPTIONS,
  JENJANG_OPTIONS,
  YATIM_OPTIONS,
  type RegistrationFields,
} from '../types/psb.ts';

export type FieldName = keyof RegistrationFields | 'buktiTransfer';
export type ValidationErrors = Partial<Record<FieldName, string>>;

export const MAX_TRANSFER_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png'] as const;
export const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png'] as const;

const UNSAFE_PATTERNS: RegExp[] = [
  /<\s*\/?\s*[a-zA-Z][^>]*>/i,
  /<\s*script/i,
  /<\s*iframe/i,
  /<\s*svg/i,
  /<\s*img/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /data\s*:\s*text\/html/i,
  /\bon(?:error|load|click|mouseover|focus|blur|submit|change|input)\s*=/i,
  /\b(?:eval|Function|setTimeout|setInterval)\s*\(/i,
  /document\.(?:cookie|write|location)/i,
  /window\.(?:location|open)/i,
  /(?:union\s+select|drop\s+table|insert\s+into|delete\s+from|;\s*--)/i,
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/,
];

const NAME_SAFE_REGEX = /^[a-zA-Z\u00C0-\u024F\s.,'`-]+$/;

export function hasUnsafeScriptPattern(value: string): boolean {
  return UNSAFE_PATTERNS.some((pattern) => pattern.test(value));
}

export function sanitizeTextInput(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim();
}

export function normalizePhoneNumber(value: string): string {
  return value.replace(/[\s()-]/g, '').trim();
}

export function isValidIndonesianPhone(value: string): boolean {
  const normalized = normalizePhoneNumber(value);
  return /^(\+62|62|0)8[1-9][0-9]{7,11}$/.test(normalized);
}

export function verifyImageMagicBytes(bytes: Uint8Array): 'image/jpeg' | 'image/png' | null {
  if (bytes.length < 8) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  return null;
}

export function validateSingleField(
  name: keyof RegistrationFields,
  rawValue: string
): string | undefined {
  const value = sanitizeTextInput(rawValue);

  if (!value) {
    return 'Kolom ini wajib diisi.';
  }

  if (hasUnsafeScriptPattern(value)) {
    return 'Input mengandung karakter atau pola skrip yang tidak diizinkan.';
  }

  switch (name) {
    case 'jenjang': {
      if (!JENJANG_OPTIONS.includes(value as (typeof JENJANG_OPTIONS)[number])) {
        return 'Pilih jenjang pendaftaran yang tersedia.';
      }
      return undefined;
    }

    case 'namaLengkap':
    case 'namaAyahWali':
    case 'namaIbu': {
      if (value.length < 3 || value.length > 100) {
        return 'Nama harus terdiri dari 3 hingga 100 karakter.';
      }
      if (!NAME_SAFE_REGEX.test(value)) {
        return 'Nama hanya boleh berisi huruf, spasi, titik, koma, apostrof, atau tanda hubung.';
      }
      return undefined;
    }

    case 'jenisKelamin': {
      if (!JENIS_KELAMIN_OPTIONS.includes(value as (typeof JENIS_KELAMIN_OPTIONS)[number])) {
        return 'Pilih jenis kelamin Laki-laki atau Perempuan.';
      }
      return undefined;
    }

    case 'statusYatim': {
      if (!YATIM_OPTIONS.includes(value as (typeof YATIM_OPTIONS)[number])) {
        return 'Pilih status yang sesuai.';
      }
      return undefined;
    }

    case 'tempatLahir': {
      if (value.length < 2 || value.length > 80) {
        return 'Tempat lahir harus 2 hingga 80 karakter.';
      }
      if (!/^[a-zA-Z0-9\s.,'-]+$/.test(value)) {
        return 'Tempat lahir hanya boleh berisi huruf, angka, dan tanda baca umum.';
      }
      return undefined;
    }

    case 'tanggalLahir': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return 'Format tanggal lahir tidak valid.';
      }
      const parsed = new Date(`${value}T00:00:00`);
      if (Number.isNaN(parsed.getTime())) {
        return 'Tanggal lahir tidak valid.';
      }
      const today = new Date();
      let age = today.getFullYear() - parsed.getFullYear();
      const monthDiff = today.getMonth() - parsed.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < parsed.getDate())) {
        age -= 1;
      }
      if (parsed > today) {
        return 'Tanggal lahir tidak boleh di masa depan.';
      }
      if (age < 4 || age > 25) {
        return 'Usia calon santri harus antara 4 hingga 25 tahun.';
      }
      return undefined;
    }

    case 'alamatDomisili': {
      if (value.length < 10 || value.length > 300) {
        return 'Alamat domisili minimal 10 karakter (maksimal 300 karakter).';
      }
      return undefined;
    }

    case 'sekolahAsal': {
      if (value.length < 3 || value.length > 120) {
        return 'Nama sekolah asal harus 3 hingga 120 karakter.';
      }
      return undefined;
    }

    case 'alamatSekolahAsal': {
      if (value.length < 8 || value.length > 250) {
        return 'Alamat sekolah asal minimal 8 karakter (maksimal 250 karakter).';
      }
      return undefined;
    }

    case 'jumlahHafalan': {
      const normalized = value.replace(',', '.');
      if (!/^\d+(\.\d+)?$/.test(normalized)) {
        return 'Masukkan angka jumlah hafalan (0 hingga 30 Juz).';
      }
      const num = Number(normalized);
      if (Number.isNaN(num) || num < 0 || num > 30) {
        return 'Jumlah hafalan harus antara 0 hingga 30 Juz.';
      }
      return undefined;
    }

    case 'juzDihafal': {
      if (value.length < 1 || value.length > 150) {
        return 'Sebutkan juz yang dihafal (contoh: Juz 30, atau tulis "-" jika belum).';
      }
      if (!/^[a-zA-Z0-9\s,.\-/()]+$/.test(value)) {
        return 'Gunakan huruf, angka, koma, atau tanda hubung yang wajar.';
      }
      return undefined;
    }

    case 'tinggiBadan': {
      if (!/^\d+(\.\d+)?$/.test(value)) {
        return 'Tinggi badan harus berupa angka dalam cm.';
      }
      const height = Number(value);
      if (Number.isNaN(height) || height < 70 || height > 230) {
        return 'Tinggi badan harus antara 70 hingga 230 cm.';
      }
      return undefined;
    }

    case 'beratBadan': {
      const normalized = value.replace(',', '.');
      if (!/^\d+(\.\d+)?$/.test(normalized)) {
        return 'Berat badan harus berupa angka dalam kg.';
      }
      const weight = Number(normalized);
      if (Number.isNaN(weight) || weight < 12 || weight > 180) {
        return 'Berat badan harus antara 12 hingga 180 kg.';
      }
      return undefined;
    }

    case 'hobi':
    case 'citaCita': {
      if (value.length < 2 || value.length > 100) {
        return 'Isian harus terdiri dari 2 hingga 100 karakter.';
      }
      if (!/^[a-zA-Z0-9\s,.'&-]+$/.test(value)) {
        return 'Isian hanya boleh berisi huruf, angka, dan tanda baca umum.';
      }
      return undefined;
    }

    case 'noHpAyahWali':
    case 'noHpIbu': {
      if (!isValidIndonesianPhone(value)) {
        return 'Masukkan nomor HP WhatsApp aktif yang valid (contoh: 081234567890).';
      }
      return undefined;
    }

    case 'sumberInfo': {
      if (!INFO_PSB_OPTIONS.includes(value as (typeof INFO_PSB_OPTIONS)[number])) {
        return 'Pilih sumber informasi PSB.';
      }
      return undefined;
    }

    default:
      return undefined;
  }
}

export function validateTransferFileMeta(
  file: { name: string; type: string; size: number } | null
): string | undefined {
  if (!file) {
    return 'Bukti transfer pendaftaran wajib diunggah.';
  }

  const lowerName = file.name.toLowerCase();
  const hasValidExt = ALLOWED_IMAGE_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasValidExt) {
    return 'Format file hanya diperbolehkan JPG, JPEG, atau PNG.';
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return 'Tipe file gambar tidak valid. Gunakan file JPG, JPEG, atau PNG.';
  }

  if (file.size <= 0) {
    return 'File bukti transfer tidak boleh kosong.';
  }

  if (file.size > MAX_TRANSFER_FILE_BYTES) {
    return 'Ukuran file bukti transfer maksimal 5 MB.';
  }

  return undefined;
}

export function validateAllRegistrationFields(
  values: RegistrationFields,
  fileMeta: { name: string; type: string; size: number } | null
): ValidationErrors {
  const errors: ValidationErrors = {};
  (Object.keys(values) as Array<keyof RegistrationFields>).forEach((key) => {
    const error = validateSingleField(key, values[key]);
    if (error) {
      errors[key] = error;
    }
  });

  const fileError = validateTransferFileMeta(fileMeta);
  if (fileError) {
    errors.buktiTransfer = fileError;
  }

  return errors;
}

export function sanitizeRegistrationFields(values: RegistrationFields): RegistrationFields {
  return {
    jenjang: sanitizeTextInput(values.jenjang),
    namaLengkap: sanitizeTextInput(values.namaLengkap),
    jenisKelamin: sanitizeTextInput(values.jenisKelamin),
    tempatLahir: sanitizeTextInput(values.tempatLahir),
    tanggalLahir: sanitizeTextInput(values.tanggalLahir),
    statusYatim: sanitizeTextInput(values.statusYatim),
    alamatDomisili: sanitizeTextInput(values.alamatDomisili),
    sekolahAsal: sanitizeTextInput(values.sekolahAsal),
    alamatSekolahAsal: sanitizeTextInput(values.alamatSekolahAsal),
    jumlahHafalan: sanitizeTextInput(values.jumlahHafalan).replace(',', '.'),
    juzDihafal: sanitizeTextInput(values.juzDihafal),
    tinggiBadan: sanitizeTextInput(values.tinggiBadan),
    beratBadan: sanitizeTextInput(values.beratBadan).replace(',', '.'),
    hobi: sanitizeTextInput(values.hobi),
    citaCita: sanitizeTextInput(values.citaCita),
    namaAyahWali: sanitizeTextInput(values.namaAyahWali),
    noHpAyahWali: normalizePhoneNumber(values.noHpAyahWali),
    namaIbu: sanitizeTextInput(values.namaIbu),
    noHpIbu: normalizePhoneNumber(values.noHpIbu),
    sumberInfo: sanitizeTextInput(values.sumberInfo),
  };
}

export function formatProofFileName(
  namaLengkap: string,
  mimeOrFileName?: string
): string {
  const safeName = sanitizeTextInput(namaLengkap)
    .replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const lower = (mimeOrFileName || '').toLowerCase();
  const ext = lower.includes('png') ? 'png' : 'jpg';
  return `bukti ${safeName || 'santri'}.${ext}`;
}

export function extractDriveFileId(urlOrId: string): string {
  const trimmed = urlOrId.trim();
  if (!trimmed) return '';
  const dMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]{10,120})/);
  if (dMatch?.[1]) return dMatch[1];
  const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,120})/);
  if (idMatch?.[1]) return idMatch[1];
  if (/^[a-zA-Z0-9_-]{15,120}$/.test(trimmed)) return trimmed;
  return '';
}
