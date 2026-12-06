<?php
declare(strict_types=1);

const PSB_PRIMARY_ADMIN_EMAIL = 'yyscalfurqan@gmail.com';
const PSB_DEFAULT_WA_PUTRA = 'https://chat.whatsapp.com/SantriPutraIkhwanOfficial';
const PSB_DEFAULT_WA_PUTRI = 'https://chat.whatsapp.com/SantriPutriAkhwatOfficial';

function psb_data_dir(): string
{
    $custom = getenv('PSB_DATA_DIR');
    if (is_string($custom) && trim($custom) !== '') {
        return rtrim(trim($custom), '/\\');
    }
    return dirname(__DIR__, 2) . '/.data';
}

function psb_uploads_dir(): string
{
    return psb_data_dir() . '/uploads';
}

function psb_registrations_file(): string
{
    return psb_data_dir() . '/registrations.json';
}

function psb_config_file(): string
{
    return psb_data_dir() . '/config.json';
}

function psb_ensure_storage_dirs(): void
{
    $dataDir = psb_data_dir();
    $uploadsDir = psb_uploads_dir();

    if (!is_dir($dataDir)) {
        mkdir($dataDir, 0750, true);
    }
    if (!is_dir($uploadsDir)) {
        mkdir($uploadsDir, 0750, true);
    }

    $denyHtaccess = implode("\n", [
        'Options -Indexes',
        '<IfModule mod_authz_core.c>',
        '  Require all denied',
        '</IfModule>',
        '<IfModule !mod_authz_core.c>',
        '  Order allow,deny',
        '  Deny from all',
        '</IfModule>',
        '<IfModule mod_php.c>',
        '  php_flag engine off',
        '</IfModule>',
        '<IfModule mod_php8.c>',
        '  php_flag engine off',
        '</IfModule>',
        'RemoveHandler .php .phtml .php3 .php4 .php5 .php7 .php8',
        'SetHandler none',
        '',
    ]);

    foreach ([$dataDir, $uploadsDir] as $dir) {
        $htaccessPath = $dir . '/.htaccess';
        if (!file_exists($htaccessPath)) {
            @file_put_contents($htaccessPath, $denyHtaccess, LOCK_EX);
        }
        $indexGuardPath = $dir . '/index.php';
        if (!file_exists($indexGuardPath)) {
            @file_put_contents($indexGuardPath, "<?php http_response_code(403); exit;\n", LOCK_EX);
        }
    }
}

function psb_str_starts_with(string $haystack, string $needle): bool
{
    return $needle === '' || strpos($haystack, $needle) === 0;
}

function psb_str_ends_with(string $haystack, string $needle): bool
{
    if ($needle === '') {
        return true;
    }
    $len = strlen($needle);
    return strlen($haystack) >= $len && substr($haystack, -$len) === $needle;
}

function psb_str_contains(string $haystack, string $needle): bool
{
    return $needle === '' || strpos($haystack, $needle) !== false;
}

/**
 * Menjalankan operasi kritikal dengan exclusive file lock agar aman dari race condition.
 *
 * @return mixed
 */
function psb_with_lock(string $lockName, callable $callback)
{
    psb_ensure_storage_dirs();
    $lockFile = psb_data_dir() . '/.' . preg_replace('/[^a-zA-Z0-9_-]/', '', $lockName) . '.lock';
    $fp = fopen($lockFile, 'c+');
    if ($fp === false) {
        throw new RuntimeException('Gagal membuka file lock penyimpanan.');
    }
    try {
        if (!flock($fp, LOCK_EX)) {
            throw new RuntimeException('Gagal memperoleh kunci penyimpanan.');
        }
        return $callback();
    } finally {
        flock($fp, LOCK_UN);
        fclose($fp);
    }
}

/**
 * @param mixed $data
 */
function psb_write_json_atomic(string $filePath, $data): void
{
    psb_ensure_storage_dirs();
    $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    $tmpFile = $filePath . '.tmp.' . bin2hex(random_bytes(4));
    if (file_put_contents($tmpFile, $json) === false) {
        throw new RuntimeException('Gagal menulis file konfigurasi/data sementara.');
    }
    @chmod($tmpFile, 0640);
    if (!rename($tmpFile, $filePath)) {
        @unlink($tmpFile);
        throw new RuntimeException('Gagal menyimpan perubahan file secara atomik.');
    }
}

function psb_read_firebase_api_key(): string
{
    $candidates = [
        dirname(__DIR__) . '/firebase-applet-config.json',
        dirname(__DIR__, 2) . '/firebase-applet-config.json',
    ];
    foreach ($candidates as $path) {
        if (is_file($path)) {
            $raw = @file_get_contents($path);
            if ($raw !== false) {
                $parsed = json_decode($raw, true);
                if (is_array($parsed) && isset($parsed['apiKey']) && is_string($parsed['apiKey'])) {
                    return trim($parsed['apiKey']);
                }
            }
        }
    }
    return '';
}

function psb_default_config(): array
{
    return [
        'waGroupPutra' => PSB_DEFAULT_WA_PUTRA,
        'waGroupPutri' => PSB_DEFAULT_WA_PUTRI,
        'sheetConnected' => false,
        'spreadsheetId' => '',
        'spreadsheetTitle' => '',
        'spreadsheetUrl' => '',
        'sheetTabName' => '',
        'driveFolderId' => '',
        'driveFolderName' => '',
        'webhookConfigured' => false,
        'hasAdmin' => true,
        'primaryAdminEmail' => PSB_PRIMARY_ADMIN_EMAIL,
        'allowedAdminEmails' => [],
        'appsScriptWebhookUrl' => '',
    ];
}

/**
 * @param mixed $emails
 */
function psb_normalize_allowed_emails($emails): array
{
    if (!is_array($emails)) {
        return [];
    }
    $unique = [];
    foreach ($emails as $item) {
        if (is_string($item)) {
            $normalized = strtolower(trim($item));
            if (
                $normalized !== '' &&
                $normalized !== PSB_PRIMARY_ADMIN_EMAIL &&
                preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $normalized) === 1
            ) {
                $unique[$normalized] = true;
            }
        }
    }
    return array_slice(array_keys($unique), 0, 20);
}

function psb_normalize_config(array $raw): array
{
    $merged = array_merge(psb_default_config(), $raw);
    $merged['primaryAdminEmail'] = PSB_PRIMARY_ADMIN_EMAIL;
    $merged['allowedAdminEmails'] = psb_normalize_allowed_emails($merged['allowedAdminEmails'] ?? []);
    $merged['hasAdmin'] = true;
    $merged['webhookConfigured'] = !empty($merged['appsScriptWebhookUrl']);
    $merged['sheetConnected'] = !empty($merged['spreadsheetId']) || !empty($merged['appsScriptWebhookUrl']);
    return $merged;
}

function psb_read_config(): array
{
    psb_ensure_storage_dirs();
    $file = psb_config_file();
    if (!is_file($file)) {
        return psb_default_config();
    }
    $raw = @file_get_contents($file);
    if ($raw === false || trim($raw) === '') {
        return psb_default_config();
    }
    $parsed = json_decode($raw, true);
    if (!is_array($parsed)) {
        return psb_default_config();
    }
    return psb_normalize_config($parsed);
}

function psb_write_config(array $next): array
{
    return psb_with_lock('config', function () use ($next): array {
        $normalized = psb_normalize_config($next);
        psb_write_json_atomic(psb_config_file(), $normalized);
        return $normalized;
    });
}

function psb_to_public_config(array $cfg): array
{
    return [
        'waGroupPutra' => (string) ($cfg['waGroupPutra'] ?? PSB_DEFAULT_WA_PUTRA),
        'waGroupPutri' => (string) ($cfg['waGroupPutri'] ?? PSB_DEFAULT_WA_PUTRI),
        'sheetConnected' => (bool) ($cfg['sheetConnected'] ?? false),
        'spreadsheetId' => (string) ($cfg['spreadsheetId'] ?? ''),
        'spreadsheetTitle' => (string) ($cfg['spreadsheetTitle'] ?? ''),
        'spreadsheetUrl' => (string) ($cfg['spreadsheetUrl'] ?? ''),
        'sheetTabName' => (string) ($cfg['sheetTabName'] ?? ''),
        'driveFolderId' => (string) ($cfg['driveFolderId'] ?? ''),
        'driveFolderName' => (string) ($cfg['driveFolderName'] ?? ''),
        'webhookConfigured' => !empty($cfg['appsScriptWebhookUrl']),
        'hasAdmin' => true,
    ];
}

function psb_read_registrations(): array
{
    psb_ensure_storage_dirs();
    $file = psb_registrations_file();
    if (!is_file($file)) {
        return [];
    }
    $raw = @file_get_contents($file);
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $parsed = json_decode($raw, true);
    return is_array($parsed) ? array_values($parsed) : [];
}

function psb_generate_uuid_v4(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return sprintf(
        '%s-%s-%s-%s-%s',
        substr($hex, 0, 8),
        substr($hex, 8, 4),
        substr($hex, 12, 4),
        substr($hex, 16, 4),
        substr($hex, 20, 12)
    );
}

function psb_generate_registration_code(int $existingCount): string
{
    $year = gmdate('Y');
    $seq = str_pad((string) ($existingCount + 1), 4, '0', STR_PAD_LEFT);
    $suffix = strtoupper(bin2hex(random_bytes(2)));
    return "PSB-{$year}-{$seq}-{$suffix}";
}
