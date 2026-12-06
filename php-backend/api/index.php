<?php
declare(strict_types=1);

require_once __DIR__ . '/lib/config.php';
require_once __DIR__ . '/lib/validation.php';
require_once __DIR__ . '/lib/auth.php';
require_once __DIR__ . '/lib/webhook.php';

/**
 * @param mixed $data
 */
function psb_json_response($data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function psb_read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        psb_json_response(['error' => 'Payload JSON tidak valid.'], 400);
    }
    return $decoded;
}

function psb_resolve_route(): string
{
    $requestPath = (string) (parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
    $scriptName = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? '/api/index.php'));
    $scriptDir = rtrim(dirname($scriptName), '/');

    $route = $requestPath;
    if ($scriptDir !== '' && $scriptDir !== '/' && psb_str_starts_with($requestPath, $scriptDir)) {
        $route = substr($requestPath, strlen($scriptDir));
    } elseif (preg_match('#(?:^|/)api(/.*)?$#', $requestPath, $m) === 1) {
        $route = $m[1] ?? '/';
    }

    if (psb_str_starts_with($route, '/index.php')) {
        $route = substr($route, strlen('/index.php'));
    }

    $route = '/' . ltrim($route, '/');
    if ($route !== '/') {
        $route = rtrim($route, '/');
    }
    return $route;
}

try {
    psb_ensure_storage_dirs();

    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    $route = psb_resolve_route();

    // GET /api/health
    if ($method === 'GET' && $route === '/health') {
        psb_json_response(['status' => 'ok']);
    }

    // GET /api/public-config
    if ($method === 'GET' && $route === '/public-config') {
        $cfg = psb_read_config();
        psb_json_response(psb_to_public_config($cfg));
    }

    // POST /api/registrations
    if ($method === 'POST' && $route === '/registrations') {
        $body = psb_read_json_body();
        if (empty($body)) {
            psb_json_response(['error' => 'Payload pendaftaran tidak valid.'], 400);
        }

        $rawFields = [
            'jenjang' => (string) ($body['jenjang'] ?? ''),
            'namaLengkap' => (string) ($body['namaLengkap'] ?? ''),
            'jenisKelamin' => (string) ($body['jenisKelamin'] ?? ''),
            'tempatLahir' => (string) ($body['tempatLahir'] ?? ''),
            'tanggalLahir' => (string) ($body['tanggalLahir'] ?? ''),
            'statusYatim' => (string) ($body['statusYatim'] ?? ''),
            'alamatDomisili' => (string) ($body['alamatDomisili'] ?? ''),
            'sekolahAsal' => (string) ($body['sekolahAsal'] ?? ''),
            'alamatSekolahAsal' => (string) ($body['alamatSekolahAsal'] ?? ''),
            'jumlahHafalan' => (string) ($body['jumlahHafalan'] ?? ''),
            'juzDihafal' => (string) ($body['juzDihafal'] ?? ''),
            'tinggiBadan' => (string) ($body['tinggiBadan'] ?? ''),
            'beratBadan' => (string) ($body['beratBadan'] ?? ''),
            'hobi' => (string) ($body['hobi'] ?? ''),
            'citaCita' => (string) ($body['citaCita'] ?? ''),
            'namaAyahWali' => (string) ($body['namaAyahWali'] ?? ''),
            'noHpAyahWali' => (string) ($body['noHpAyahWali'] ?? ''),
            'namaIbu' => (string) ($body['namaIbu'] ?? ''),
            'noHpIbu' => (string) ($body['noHpIbu'] ?? ''),
            'sumberInfo' => (string) ($body['sumberInfo'] ?? ''),
        ];

        $rawFileName = (string) ($body['buktiTransferName'] ?? '');
        $rawFileMime = (string) ($body['buktiTransferMime'] ?? '');
        $rawBase64 = (string) ($body['buktiTransferBase64'] ?? '');

        $base64Clean = preg_replace('/^data:image\/[a-zA-Z+]+;base64,/', '', $rawBase64) ?? '';
        if ($base64Clean === '') {
            psb_json_response([
                'error' => 'Bukti transfer wajib diunggah.',
                'fieldErrors' => ['buktiTransfer' => 'Bukti transfer wajib diunggah.'],
            ], 400);
        }

        $imageBinary = base64_decode($base64Clean, true);
        if ($imageBinary === false) {
            psb_json_response([
                'error' => 'Data gambar bukti transfer tidak valid.',
                'fieldErrors' => ['buktiTransfer' => 'Data gambar tidak valid.'],
            ], 400);
        }

        $imageSize = strlen($imageBinary);
        $validationErrors = psb_validate_all_registration_fields($rawFields, [
            'name' => $rawFileName,
            'type' => $rawFileMime,
            'size' => $imageSize,
        ]);

        if (!empty($validationErrors)) {
            psb_json_response([
                'error' => 'Mohon periksa kembali isian formulir yang belum valid.',
                'fieldErrors' => $validationErrors,
            ], 400);
        }

        if ($imageSize > PSB_MAX_TRANSFER_FILE_BYTES) {
            psb_json_response([
                'error' => 'Ukuran file bukti transfer maksimal 5 MB.',
                'fieldErrors' => ['buktiTransfer' => 'Ukuran file bukti transfer maksimal 5 MB.'],
            ], 400);
        }

        $detectedMime = psb_verify_image_magic_bytes($imageBinary);
        if ($detectedMime === null) {
            psb_json_response([
                'error' => 'File gambar bukti transfer tidak valid atau rusak. Gunakan JPG, JPEG, atau PNG asli.',
                'fieldErrors' => ['buktiTransfer' => 'File gambar tidak valid. Gunakan file JPG, JPEG, atau PNG asli.'],
            ], 400);
        }

        $sanitized = psb_sanitize_registration_fields($rawFields);
        $id = psb_generate_uuid_v4();
        $ext = $detectedMime === 'image/png' ? 'png' : 'jpg';
        $safeFileName = "{$id}.{$ext}";
        $uploadsDir = realpath(psb_uploads_dir()) ?: psb_uploads_dir();
        $targetFilePath = $uploadsDir . DIRECTORY_SEPARATOR . $safeFileName;

        if (file_put_contents($targetFilePath, $imageBinary, LOCK_EX) === false) {
            throw new RuntimeException('Gagal menyimpan file bukti transfer.');
        }
        @chmod($targetFilePath, 0640);

        $cfg = psb_read_config();
        $proofFileName = psb_format_proof_file_name($sanitized['namaLengkap'], $detectedMime);

        $record = psb_with_lock('registrations', function () use (
            $sanitized,
            $id,
            $proofFileName,
            $detectedMime,
            $imageSize,
            $safeFileName
        ): array {
            $existing = psb_read_registrations();
            $registrationCode = psb_generate_registration_code(count($existing));
            $submittedAt = gmdate('c');

            $newRecord = array_merge($sanitized, [
                'id' => $id,
                'registrationCode' => $registrationCode,
                'submittedAt' => $submittedAt,
                'buktiTransferName' => $proofFileName,
                'buktiTransferMime' => $detectedMime,
                'buktiTransferSize' => $imageSize,
                'buktiTransferUrl' => "/api/admin/uploads/{$safeFileName}",
                'sheetSynced' => false,
            ]);

            array_unshift($existing, $newRecord);
            psb_write_json_atomic(psb_registrations_file(), $existing);
            return $newRecord;
        });

        $syncedVia = 'server-queue';
        if (!empty($cfg['appsScriptWebhookUrl'])) {
            $pushed = psb_forward_to_apps_script_webhook(
                (string) $cfg['appsScriptWebhookUrl'],
                $record,
                $base64Clean,
                (string) ($cfg['driveFolderId'] ?? '')
            );
            if (!empty($pushed['ok'])) {
                $record = psb_with_lock('registrations', function () use ($id, $pushed, $record): array {
                    $records = psb_read_registrations();
                    foreach ($records as $idx => $item) {
                        if (($item['id'] ?? '') === $id) {
                            $records[$idx]['sheetSynced'] = true;
                            $records[$idx]['sheetRowRange'] = 'Apps Script Webhook';
                            if (!empty($pushed['fileUrl'])) {
                                $records[$idx]['driveFileUrl'] = $pushed['fileUrl'];
                            }
                            psb_write_json_atomic(psb_registrations_file(), $records);
                            return $records[$idx];
                        }
                    }
                    return $record;
                });
                $syncedVia = 'apps-script-webhook';
            }
        }

        $isPutra = ($record['jenisKelamin'] ?? '') === 'Laki-laki';
        psb_json_response([
            'record' => $record,
            'whatsappGroupUrl' => $isPutra ? $cfg['waGroupPutra'] : $cfg['waGroupPutri'],
            'whatsappGroupLabel' => $isPutra
                ? 'Grup WhatsApp Khusus Santri Putra (Ikhwan)'
                : 'Grup WhatsApp Khusus Santri Putri (Akhwat)',
            'syncedVia' => $syncedVia,
        ], 201);
    }

    // POST /api/admin/session
    if ($method === 'POST' && $route === '/admin/session') {
        psb_require_admin();
        psb_json_response([
            'config' => psb_read_config(),
            'registrations' => psb_read_registrations(),
        ]);
    }

    // GET /api/admin/registrations
    if ($method === 'GET' && $route === '/admin/registrations') {
        psb_require_admin();
        psb_json_response(['registrations' => psb_read_registrations()]);
    }

    // GET /api/admin/uploads/{filename}
    if ($method === 'GET' && preg_match('#^/admin/uploads/([a-zA-Z0-9-]+\.(?:jpg|png))$#', $route, $m) === 1) {
        psb_require_admin();
        $filename = $m[1];
        $uploadsDir = realpath(psb_uploads_dir());
        $resolved = $uploadsDir ? realpath($uploadsDir . DIRECTORY_SEPARATOR . $filename) : false;

        if ($uploadsDir === false || $resolved === false || !psb_str_starts_with($resolved, $uploadsDir . DIRECTORY_SEPARATOR) || !is_file($resolved)) {
            psb_json_response(['error' => 'Berkas tidak ditemukan.'], 404);
        }

        $contentType = psb_str_ends_with($filename, '.png') ? 'image/png' : 'image/jpeg';
        http_response_code(200);
        header('Content-Type: ' . $contentType);
        header('Content-Length: ' . (string) filesize($resolved));
        header('Cache-Control: private, no-store');
        header('X-Content-Type-Options: nosniff');
        readfile($resolved);
        exit;
    }

    // PUT /api/admin/config
    if ($method === 'PUT' && $route === '/admin/config') {
        psb_require_admin();
        $body = psb_read_json_body();
        $current = psb_read_config();

        $waGroupPutra = trim((string) ($body['waGroupPutra'] ?? $current['waGroupPutra']));
        $waGroupPutri = trim((string) ($body['waGroupPutri'] ?? $current['waGroupPutri']));
        $spreadsheetId = trim((string) ($body['spreadsheetId'] ?? $current['spreadsheetId']));
        $spreadsheetTitle = trim((string) ($body['spreadsheetTitle'] ?? $current['spreadsheetTitle']));
        $spreadsheetUrl = trim((string) ($body['spreadsheetUrl'] ?? $current['spreadsheetUrl']));
        $sheetTabName = trim((string) ($body['sheetTabName'] ?? $current['sheetTabName']));
        $driveFolderId = trim((string) ($body['driveFolderId'] ?? $current['driveFolderId']));
        $driveFolderName = mb_substr(trim((string) ($body['driveFolderName'] ?? $current['driveFolderName'])), 0, 120, 'UTF-8');
        $appsScriptWebhookUrl = trim((string) ($body['appsScriptWebhookUrl'] ?? $current['appsScriptWebhookUrl']));

        if (!psb_is_allowed_whatsapp_url($waGroupPutra) || !psb_is_allowed_whatsapp_url($waGroupPutri)) {
            psb_json_response([
                'error' => 'Link grup WhatsApp harus berupa tautan https://chat.whatsapp.com/... atau https://wa.me/...',
            ], 400);
        }

        if (!psb_is_allowed_spreadsheet_url($spreadsheetUrl)) {
            psb_json_response([
                'error' => 'URL Google Spreadsheet harus menggunakan domain https://docs.google.com.',
            ], 400);
        }

        if (!psb_is_allowed_apps_script_url($appsScriptWebhookUrl)) {
            psb_json_response([
                'error' => 'URL Apps Script Webhook harus berasal dari https://script.google.com/.',
            ], 400);
        }

        if (!psb_is_valid_drive_folder_id($driveFolderId)) {
            psb_json_response(['error' => 'ID Folder Google Drive tidak valid.'], 400);
        }

        $updated = psb_write_config(array_merge($current, [
            'primaryAdminEmail' => PSB_PRIMARY_ADMIN_EMAIL,
            'waGroupPutra' => $waGroupPutra,
            'waGroupPutri' => $waGroupPutri,
            'spreadsheetId' => $spreadsheetId,
            'spreadsheetTitle' => $spreadsheetTitle,
            'spreadsheetUrl' => $spreadsheetUrl,
            'sheetTabName' => $sheetTabName,
            'driveFolderId' => $driveFolderId,
            'driveFolderName' => $driveFolderId !== '' ? $driveFolderName : '',
            'appsScriptWebhookUrl' => $appsScriptWebhookUrl,
        ]));

        psb_json_response(['config' => $updated]);
    }

    // PUT /api/admin/admins
    if ($method === 'PUT' && $route === '/admin/admins') {
        $adminEmail = psb_require_admin();
        if (strtolower($adminEmail) !== PSB_PRIMARY_ADMIN_EMAIL) {
            psb_json_response([
                'error' => 'Hanya pemilik utama (yyscalfurqan@gmail.com) yang dapat mengubah daftar email admin.',
            ], 403);
        }

        $body = psb_read_json_body();
        if (!isset($body['allowedAdminEmails']) || !is_array($body['allowedAdminEmails'])) {
            psb_json_response(['error' => 'Format daftar email admin tidak valid.'], 400);
        }

        foreach ($body['allowedAdminEmails'] as $item) {
            if (!is_string($item) || preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', trim($item)) !== 1) {
                psb_json_response(['error' => 'Format email tidak valid: ' . (is_scalar($item) ? (string) $item : '')], 400);
            }
        }

        $current = psb_read_config();
        $updated = psb_write_config(array_merge($current, [
            'allowedAdminEmails' => psb_normalize_allowed_emails($body['allowedAdminEmails']),
        ]));

        psb_json_response(['config' => $updated]);
    }

    // POST /api/admin/registrations/{id}/mark-synced
    if ($method === 'POST' && preg_match('#^/admin/registrations/([a-zA-Z0-9-]+)/mark-synced$#', $route, $m) === 1) {
        psb_require_admin();
        $id = $m[1];
        $body = psb_read_json_body();

        $updatedRecord = psb_with_lock('registrations', function () use ($id, $body): ?array {
            $records = psb_read_registrations();
            foreach ($records as $idx => $item) {
                if (($item['id'] ?? '') === $id) {
                    $records[$idx]['sheetSynced'] = true;
                    $records[$idx]['sheetRowRange'] = !empty($body['sheetRowRange']) && is_string($body['sheetRowRange'])
                        ? $body['sheetRowRange']
                        : ($records[$idx]['sheetRowRange'] ?? 'Google Sheets');
                    if (!empty($body['driveFileUrl']) && is_string($body['driveFileUrl'])) {
                        $records[$idx]['driveFileUrl'] = $body['driveFileUrl'];
                    }
                    psb_write_json_atomic(psb_registrations_file(), $records);
                    return $records[$idx];
                }
            }
            return null;
        });

        if ($updatedRecord === null) {
            psb_json_response(['error' => 'Data pendaftar tidak ditemukan.'], 404);
        }

        psb_json_response(['record' => $updatedRecord]);
    }

    // DELETE /api/admin/registrations/{id}
    if ($method === 'DELETE' && preg_match('#^/admin/registrations/([a-zA-Z0-9-]+)$#', $route, $m) === 1) {
        psb_require_admin();
        $id = $m[1];
        $body = psb_read_json_body();

        $target = psb_with_lock('registrations', function () use ($id): ?array {
            $records = psb_read_registrations();
            $found = null;
            $remaining = [];
            foreach ($records as $item) {
                if (($item['id'] ?? '') === $id) {
                    $found = $item;
                } else {
                    $remaining[] = $item;
                }
            }
            if ($found === null) {
                return null;
            }
            psb_write_json_atomic(psb_registrations_file(), $remaining);
            return $found;
        });

        if ($target === null) {
            psb_json_response(['error' => 'Data pendaftar tidak ditemukan.'], 404);
        }

        $localFileDeleted = false;
        $fileBase = basename((string) ($target['buktiTransferUrl'] ?? ''));
        if (preg_match('/^[a-zA-Z0-9-]+\.(jpg|png)$/', $fileBase) === 1) {
            $uploadsDir = realpath(psb_uploads_dir());
            $filePath = $uploadsDir ? realpath($uploadsDir . DIRECTORY_SEPARATOR . $fileBase) : false;
            if ($uploadsDir !== false && $filePath !== false && psb_str_starts_with($filePath, $uploadsDir . DIRECTORY_SEPARATOR) && is_file($filePath)) {
                $localFileDeleted = @unlink($filePath);
            }
        }

        $cfg = psb_read_config();
        $effectiveDriveUrl = trim((string) ($body['driveFileUrl'] ?? $target['driveFileUrl'] ?? ''));
        $driveFileId = psb_extract_drive_file_id($effectiveDriveUrl);
        $webhookUrl = (string) ($cfg['appsScriptWebhookUrl'] ?? '');

        $webhookResult = [
            'configured' => $webhookUrl !== '',
            'supported' => false,
            'deletedRows' => 0,
            'deletedFiles' => 0,
        ];

        $sheetAlreadyDeleted = !empty($body['sheetAlreadyDeleted']);
        $driveAlreadyDeleted = !empty($body['driveAlreadyDeleted']);

        if ($webhookUrl !== '' && (!$sheetAlreadyDeleted || !$driveAlreadyDeleted)) {
            $hookOutcome = psb_delete_via_apps_script_webhook($webhookUrl, [
                'registrationCode' => (string) ($target['registrationCode'] ?? ''),
                'namaLengkap' => (string) ($target['namaLengkap'] ?? ''),
                'buktiTransferName' => (string) ($target['buktiTransferName'] ?? ''),
                'driveFileId' => $driveFileId,
                'driveFileUrl' => $effectiveDriveUrl,
                'driveFolderId' => (string) ($cfg['driveFolderId'] ?? ''),
            ]);
            $webhookResult = [
                'configured' => true,
                'supported' => (bool) ($hookOutcome['supported'] ?? false),
                'deletedRows' => (int) ($hookOutcome['deletedRows'] ?? 0),
                'deletedFiles' => (int) ($hookOutcome['deletedFiles'] ?? 0),
            ];
        }

        psb_json_response([
            'deletedId' => $id,
            'localFileDeleted' => $localFileDeleted,
            'webhook' => $webhookResult,
        ]);
    }

    psb_json_response(['error' => 'Endpoint API tidak ditemukan.'], 404);
} catch (Throwable $e) {
    error_log('PSB API Error: ' . $e->getMessage());
    psb_json_response(['error' => 'Terjadi kesalahan pada server. Silakan coba lagi.'], 500);
}
