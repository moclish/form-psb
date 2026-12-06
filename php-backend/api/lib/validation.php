<?php
declare(strict_types=1);

const PSB_MAX_TRANSFER_FILE_BYTES = 5 * 1024 * 1024;
const PSB_JENJANG_OPTIONS = ['SMP / MTs', 'SMA / MA', 'Program Tahfidz'];
const PSB_JENIS_KELAMIN_OPTIONS = ['Laki-laki', 'Perempuan'];
const PSB_YATIM_OPTIONS = ['Tidak Yatim', 'Yatim', 'Piatu', 'Yatim Piatu'];
const PSB_INFO_OPTIONS = [
    'Instagram',
    'Facebook',
    'WhatsApp / Broadcast',
    'Website Resmi',
    'Spanduk / Baliho',
    'Rekomendasi Keluarga / Wali Santri',
    'Kegiatan / Kajian',
    'Lainnya',
];

/**
 * @param mixed $value
 */
function psb_sanitize_text($value): string
{
    if (!is_string($value)) {
        return '';
    }
    $collapsed = preg_replace('/\s+/u', ' ', $value);
    return trim($collapsed ?? $value);
}

function psb_normalize_phone(string $value): string
{
    $cleaned = preg_replace('/[\s()-]/', '', $value);
    return trim($cleaned ?? $value);
}

function psb_is_valid_indonesian_phone(string $value): bool
{
    $normalized = psb_normalize_phone($value);
    return preg_match('/^(\+62|62|0)8[1-9][0-9]{7,11}$/', $normalized) === 1;
}

function psb_has_unsafe_script_pattern(string $value): bool
{
    $patterns = [
        '/<\s*\/?\s*[a-zA-Z][^>]*>/i',
        '/<\s*script/i',
        '/<\s*iframe/i',
        '/<\s*svg/i',
        '/<\s*img/i',
        '/javascript\s*:/i',
        '/vbscript\s*:/i',
        '/data\s*:\s*text\/html/i',
        '/\bon(?:error|load|click|mouseover|focus|blur|submit|change|input)\s*=/i',
        '/\b(?:eval|Function|setTimeout|setInterval)\s*\(/i',
        '/document\.(?:cookie|write|location)/i',
        '/window\.(?:location|open)/i',
        '/(?:union\s+select|drop\s+table|insert\s+into|delete\s+from|;\s*--)/i',
        '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/',
    ];
    foreach ($patterns as $pattern) {
        if (preg_match($pattern, $value) === 1) {
            return true;
        }
    }
    return false;
}

function psb_verify_image_magic_bytes(string $binary): ?string
{
    if (strlen($binary) < 8) {
        return null;
    }

    $detectedMime = null;
    if (substr($binary, 0, 3) === "\xFF\xD8\xFF") {
        $detectedMime = 'image/jpeg';
    } elseif (substr($binary, 0, 8) === "\x89\x50\x4E\x47\x0D\x0A\x1A\x0A") {
        $detectedMime = 'image/png';
    }

    if ($detectedMime === null) {
        return null;
    }

    if (function_exists('getimagesizefromstring')) {
        $info = @getimagesizefromstring($binary);
        if (!is_array($info) || ($info[0] ?? 0) <= 0 || ($info[1] ?? 0) <= 0) {
            return null;
        }
        if (($info['mime'] ?? '') !== $detectedMime) {
            return null;
        }
    }

    return $detectedMime;
}

function psb_validate_single_field(string $name, string $rawValue): ?string
{
    $value = psb_sanitize_text($rawValue);

    if ($value === '') {
        return 'Kolom ini wajib diisi.';
    }

    if (psb_has_unsafe_script_pattern($value)) {
        return 'Input mengandung karakter atau pola skrip yang tidak diizinkan.';
    }

    $len = mb_strlen($value, 'UTF-8');

    switch ($name) {
        case 'jenjang':
            return in_array($value, PSB_JENJANG_OPTIONS, true)
                ? null
                : 'Pilih jenjang pendaftaran yang tersedia.';

        case 'namaLengkap':
        case 'namaAyahWali':
        case 'namaIbu':
            if ($len < 3 || $len > 100) {
                return 'Nama harus terdiri dari 3 hingga 100 karakter.';
            }
            if (preg_match('/^[a-zA-Z\x{00C0}-\x{024F}\s.,\'`-]+$/u', $value) !== 1) {
                return 'Nama hanya boleh berisi huruf, spasi, titik, koma, apostrof, atau tanda hubung.';
            }
            return null;

        case 'jenisKelamin':
            return in_array($value, PSB_JENIS_KELAMIN_OPTIONS, true)
                ? null
                : 'Pilih jenis kelamin Laki-laki atau Perempuan.';

        case 'statusYatim':
            return in_array($value, PSB_YATIM_OPTIONS, true)
                ? null
                : 'Pilih status yang sesuai.';

        case 'tempatLahir':
            if ($len < 2 || $len > 80) {
                return 'Tempat lahir harus 2 hingga 80 karakter.';
            }
            if (preg_match('/^[a-zA-Z0-9\s.,\'-]+$/', $value) !== 1) {
                return 'Tempat lahir hanya boleh berisi huruf, angka, dan tanda baca umum.';
            }
            return null;

        case 'tanggalLahir':
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) !== 1) {
                return 'Format tanggal lahir tidak valid.';
            }
            $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
            if ($parsed === false || $parsed->format('Y-m-d') !== $value) {
                return 'Tanggal lahir tidak valid.';
            }
            $today = new DateTimeImmutable('today');
            if ($parsed > $today) {
                return 'Tanggal lahir tidak boleh di masa depan.';
            }
            $age = (int) $parsed->diff($today)->y;
            if ($age < 4 || $age > 25) {
                return 'Usia calon santri harus antara 4 hingga 25 tahun.';
            }
            return null;

        case 'alamatDomisili':
            if ($len < 10 || $len > 300) {
                return 'Alamat domisili minimal 10 karakter (maksimal 300 karakter).';
            }
            return null;

        case 'sekolahAsal':
            if ($len < 3 || $len > 120) {
                return 'Nama sekolah asal harus 3 hingga 120 karakter.';
            }
            return null;

        case 'alamatSekolahAsal':
            if ($len < 8 || $len > 250) {
                return 'Alamat sekolah asal minimal 8 karakter (maksimal 250 karakter).';
            }
            return null;

        case 'jumlahHafalan':
            $normalized = str_replace(',', '.', $value);
            if (preg_match('/^\d+(\.\d+)?$/', $normalized) !== 1) {
                return 'Masukkan angka jumlah hafalan (0 hingga 30 Juz).';
            }
            $num = (float) $normalized;
            if ($num < 0 || $num > 30) {
                return 'Jumlah hafalan harus antara 0 hingga 30 Juz.';
            }
            return null;

        case 'juzDihafal':
            if ($len < 1 || $len > 150) {
                return 'Sebutkan juz yang dihafal (contoh: Juz 30, atau tulis "-" jika belum).';
            }
            if (preg_match('/^[a-zA-Z0-9\s,.\-\/()]+$/', $value) !== 1) {
                return 'Gunakan huruf, angka, koma, atau tanda hubung yang wajar.';
            }
            return null;

        case 'tinggiBadan':
            if (preg_match('/^\d+(\.\d+)?$/', $value) !== 1) {
                return 'Tinggi badan harus berupa angka dalam cm.';
            }
            $height = (float) $value;
            if ($height < 70 || $height > 230) {
                return 'Tinggi badan harus antara 70 hingga 230 cm.';
            }
            return null;

        case 'beratBadan':
            $normalized = str_replace(',', '.', $value);
            if (preg_match('/^\d+(\.\d+)?$/', $normalized) !== 1) {
                return 'Berat badan harus berupa angka dalam kg.';
            }
            $weight = (float) $normalized;
            if ($weight < 12 || $weight > 180) {
                return 'Berat badan harus antara 12 hingga 180 kg.';
            }
            return null;

        case 'hobi':
        case 'citaCita':
            if ($len < 2 || $len > 100) {
                return 'Isian harus terdiri dari 2 hingga 100 karakter.';
            }
            if (preg_match('/^[a-zA-Z0-9\s,.\'&-]+$/', $value) !== 1) {
                return 'Isian hanya boleh berisi huruf, angka, dan tanda baca umum.';
            }
            return null;

        case 'noHpAyahWali':
        case 'noHpIbu':
            if (!psb_is_valid_indonesian_phone($value)) {
                return 'Masukkan nomor HP WhatsApp aktif yang valid (contoh: 081234567890).';
            }
            return null;

        case 'sumberInfo':
            return in_array($value, PSB_INFO_OPTIONS, true)
                ? null
                : 'Pilih sumber informasi PSB.';

        default:
            return null;
    }
}

function psb_validate_transfer_file_meta(?array $file): ?string
{
    if ($file === null) {
        return 'Bukti transfer pendaftaran wajib diunggah.';
    }
    $lowerName = strtolower((string) ($file['name'] ?? ''));
    $hasValidExt = psb_str_ends_with($lowerName, '.jpg')
        || psb_str_ends_with($lowerName, '.jpeg')
        || psb_str_ends_with($lowerName, '.png');
    if (!$hasValidExt) {
        return 'Format file hanya diperbolehkan JPG, JPEG, atau PNG.';
    }

    $mime = (string) ($file['type'] ?? '');
    if (!in_array($mime, ['image/jpeg', 'image/png'], true)) {
        return 'Tipe file gambar tidak valid. Gunakan file JPG, JPEG, atau PNG.';
    }

    $size = (int) ($file['size'] ?? 0);
    if ($size <= 0) {
        return 'File bukti transfer tidak boleh kosong.';
    }
    if ($size > PSB_MAX_TRANSFER_FILE_BYTES) {
        return 'Ukuran file bukti transfer maksimal 5 MB.';
    }
    return null;
}

function psb_validate_all_registration_fields(array $values, ?array $fileMeta): array
{
    $errors = [];
    foreach ($values as $key => $val) {
        $err = psb_validate_single_field((string) $key, (string) $val);
        if ($err !== null) {
            $errors[$key] = $err;
        }
    }
    $fileErr = psb_validate_transfer_file_meta($fileMeta);
    if ($fileErr !== null) {
        $errors['buktiTransfer'] = $fileErr;
    }
    return $errors;
}

function psb_sanitize_registration_fields(array $values): array
{
    return [
        'jenjang' => psb_sanitize_text($values['jenjang'] ?? ''),
        'namaLengkap' => psb_sanitize_text($values['namaLengkap'] ?? ''),
        'jenisKelamin' => psb_sanitize_text($values['jenisKelamin'] ?? ''),
        'tempatLahir' => psb_sanitize_text($values['tempatLahir'] ?? ''),
        'tanggalLahir' => psb_sanitize_text($values['tanggalLahir'] ?? ''),
        'statusYatim' => psb_sanitize_text($values['statusYatim'] ?? ''),
        'alamatDomisili' => psb_sanitize_text($values['alamatDomisili'] ?? ''),
        'sekolahAsal' => psb_sanitize_text($values['sekolahAsal'] ?? ''),
        'alamatSekolahAsal' => psb_sanitize_text($values['alamatSekolahAsal'] ?? ''),
        'jumlahHafalan' => str_replace(',', '.', psb_sanitize_text($values['jumlahHafalan'] ?? '')),
        'juzDihafal' => psb_sanitize_text($values['juzDihafal'] ?? ''),
        'tinggiBadan' => psb_sanitize_text($values['tinggiBadan'] ?? ''),
        'beratBadan' => str_replace(',', '.', psb_sanitize_text($values['beratBadan'] ?? '')),
        'hobi' => psb_sanitize_text($values['hobi'] ?? ''),
        'citaCita' => psb_sanitize_text($values['citaCita'] ?? ''),
        'namaAyahWali' => psb_sanitize_text($values['namaAyahWali'] ?? ''),
        'noHpAyahWali' => psb_normalize_phone((string) ($values['noHpAyahWali'] ?? '')),
        'namaIbu' => psb_sanitize_text($values['namaIbu'] ?? ''),
        'noHpIbu' => psb_normalize_phone((string) ($values['noHpIbu'] ?? '')),
        'sumberInfo' => psb_sanitize_text($values['sumberInfo'] ?? ''),
    ];
}

function psb_format_proof_file_name(string $namaLengkap, string $mimeOrFileName = ''): string
{
    $safeName = preg_replace('/[\\\\\/:*?"<>|\x00-\x1f]+/', ' ', psb_sanitize_text($namaLengkap));
    $safeName = preg_replace('/\s+/', ' ', (string) $safeName);
    $safeName = mb_substr(trim((string) $safeName), 0, 80, 'UTF-8');
    $lower = strtolower($mimeOrFileName);
    $ext = psb_str_contains($lower, 'png') ? 'png' : 'jpg';
    return 'bukti ' . ($safeName !== '' ? $safeName : 'santri') . '.' . $ext;
}

function psb_extract_drive_file_id(string $urlOrId): string
{
    $trimmed = trim($urlOrId);
    if ($trimmed === '') {
        return '';
    }
    if (preg_match('/\/d\/([a-zA-Z0-9_-]{10,120})/', $trimmed, $m) === 1) {
        return $m[1];
    }
    if (preg_match('/[?&]id=([a-zA-Z0-9_-]{10,120})/', $trimmed, $m) === 1) {
        return $m[1];
    }
    if (preg_match('/^[a-zA-Z0-9_-]{15,120}$/', $trimmed) === 1) {
        return $trimmed;
    }
    return '';
}

function psb_is_allowed_apps_script_url(string $rawUrl): bool
{
    if ($rawUrl === '') {
        return true;
    }
    $parts = parse_url($rawUrl);
    if (!is_array($parts)) {
        return false;
    }
    $scheme = strtolower((string) ($parts['scheme'] ?? ''));
    $host = strtolower((string) ($parts['host'] ?? ''));
    return $scheme === 'https' && in_array($host, ['script.google.com', 'script.googleusercontent.com'], true);
}

function psb_is_allowed_whatsapp_url(string $rawUrl): bool
{
    $parts = parse_url($rawUrl);
    if (!is_array($parts)) {
        return false;
    }
    $scheme = strtolower((string) ($parts['scheme'] ?? ''));
    $host = strtolower((string) ($parts['host'] ?? ''));
    return $scheme === 'https' && in_array($host, ['chat.whatsapp.com', 'wa.me'], true);
}

function psb_is_allowed_spreadsheet_url(string $rawUrl): bool
{
    if ($rawUrl === '') {
        return true;
    }
    $parts = parse_url($rawUrl);
    if (!is_array($parts)) {
        return false;
    }
    return strtolower((string) ($parts['scheme'] ?? '')) === 'https'
        && strtolower((string) ($parts['host'] ?? '')) === 'docs.google.com';
}

function psb_is_valid_drive_folder_id(string $folderId): bool
{
    if ($folderId === '') {
        return true;
    }
    return preg_match('/^[a-zA-Z0-9_-]{10,120}$/', $folderId) === 1;
}
