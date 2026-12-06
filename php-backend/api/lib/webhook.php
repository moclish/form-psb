<?php
declare(strict_types=1);

function psb_curl_request(string $method, string $url, ?string $jsonBody = null, int $timeout = 12): array
{
    if (!psb_is_allowed_apps_script_url($url)) {
        return ['ok' => false, 'status' => 0, 'contentType' => '', 'body' => ''];
    }

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 5,
            CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
        ];
        if (defined('CURLPROTO_HTTPS')) {
            $opts[CURLOPT_PROTOCOLS] = CURLPROTO_HTTPS;
            $opts[CURLOPT_REDIR_PROTOCOLS] = CURLPROTO_HTTPS;
        }
        if ($method === 'POST') {
            $opts[CURLOPT_POST] = true;
            $opts[CURLOPT_POSTFIELDS] = $jsonBody ?? '{}';
            $opts[CURLOPT_HTTPHEADER] = ['Content-Type: application/json'];
        }
        curl_setopt_array($ch, $opts);
        $body = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $contentType = (string) (curl_getinfo($ch, CURLINFO_CONTENT_TYPE) ?: '');
        $effectiveUrl = (string) (curl_getinfo($ch, CURLINFO_EFFECTIVE_URL) ?: $url);
        curl_close($ch);

        if (!psb_is_allowed_apps_script_url($effectiveUrl)) {
            return ['ok' => false, 'status' => 0, 'contentType' => '', 'body' => ''];
        }

        return [
            'ok' => is_string($body) && $status >= 200 && $status < 300,
            'status' => $status,
            'contentType' => $contentType,
            'body' => is_string($body) ? $body : '',
        ];
    }

    $httpOpts = [
        'method' => $method,
        'timeout' => $timeout,
        'follow_location' => 1,
        'max_redirects' => 5,
        'ignore_errors' => true,
    ];
    if ($method === 'POST') {
        $httpOpts['header'] = "Content-Type: application/json\r\n";
        $httpOpts['content'] = $jsonBody ?? '{}';
    }
    $ctx = stream_context_create(['http' => $httpOpts]);
    $body = @file_get_contents($url, false, $ctx);
    $status = 0;
    $contentType = '';
    if (isset($http_response_header) && is_array($http_response_header)) {
        foreach ($http_response_header as $hdr) {
            if (preg_match('/^HTTP\/\S+\s+(\d{3})/i', $hdr, $m) === 1) {
                $status = (int) $m[1];
            } elseif (stripos($hdr, 'Content-Type:') === 0) {
                $contentType = trim(substr($hdr, 13));
            }
        }
    }

    return [
        'ok' => is_string($body) && $status >= 200 && $status < 300,
        'status' => $status,
        'contentType' => $contentType,
        'body' => is_string($body) ? $body : '',
    ];
}

function psb_forward_to_apps_script_webhook(
    string $webhookUrl,
    array $record,
    string $imageBase64,
    string $driveFolderId
): array {
    if ($webhookUrl === '' || !psb_is_allowed_apps_script_url($webhookUrl)) {
        return ['ok' => false];
    }

    $payload = json_encode([
        'registrationCode' => $record['registrationCode'],
        'submittedAt' => $record['submittedAt'],
        'jenjang' => $record['jenjang'],
        'namaLengkap' => $record['namaLengkap'],
        'jenisKelamin' => $record['jenisKelamin'],
        'tempatLahir' => $record['tempatLahir'],
        'tanggalLahir' => $record['tanggalLahir'],
        'statusYatim' => $record['statusYatim'],
        'alamatDomisili' => $record['alamatDomisili'],
        'sekolahAsal' => $record['sekolahAsal'],
        'alamatSekolahAsal' => $record['alamatSekolahAsal'],
        'jumlahHafalan' => $record['jumlahHafalan'],
        'juzDihafal' => $record['juzDihafal'],
        'tinggiBadan' => $record['tinggiBadan'],
        'beratBadan' => $record['beratBadan'],
        'hobi' => $record['hobi'],
        'citaCita' => $record['citaCita'],
        'namaAyahWali' => $record['namaAyahWali'],
        'noHpAyahWali' => $record['noHpAyahWali'],
        'namaIbu' => $record['namaIbu'],
        'noHpIbu' => $record['noHpIbu'],
        'sumberInfo' => $record['sumberInfo'],
        'buktiTransferName' => $record['buktiTransferName'],
        'buktiTransferMime' => $record['buktiTransferMime'],
        'buktiTransferBase64' => $imageBase64,
        'driveFolderId' => $driveFolderId,
    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

    if ($payload === false) {
        return ['ok' => false];
    }

    $res = psb_curl_request('POST', $webhookUrl, $payload, 12);
    if (!$res['ok']) {
        return ['ok' => false];
    }

    $parsed = json_decode($res['body'], true);
    if (is_array($parsed) && isset($parsed['fileUrl']) && is_string($parsed['fileUrl']) && psb_str_starts_with($parsed['fileUrl'], 'https://')) {
        return ['ok' => true, 'fileUrl' => $parsed['fileUrl']];
    }

    return ['ok' => true];
}

function psb_delete_via_apps_script_webhook(string $webhookUrl, array $payload): array
{
    if ($webhookUrl === '' || !psb_is_allowed_apps_script_url($webhookUrl)) {
        return ['supported' => false, 'deletedRows' => 0, 'deletedFiles' => 0];
    }

    $sep = psb_str_contains($webhookUrl, '?') ? '&' : '?';
    $pingUrl = $webhookUrl . $sep . 'action=ping';
    $pingRes = psb_curl_request('GET', $pingUrl, null, 7);

    if (!$pingRes['ok'] || !psb_str_contains(strtolower($pingRes['contentType']), 'application/json')) {
        return ['supported' => false, 'deletedRows' => 0, 'deletedFiles' => 0];
    }

    $pingJson = json_decode($pingRes['body'], true);
    if (!is_array($pingJson) || empty($pingJson['supportsDelete'])) {
        return ['supported' => false, 'deletedRows' => 0, 'deletedFiles' => 0];
    }

    $delBody = json_encode(array_merge(['action' => 'delete'], $payload), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($delBody === false) {
        return ['supported' => true, 'deletedRows' => 0, 'deletedFiles' => 0];
    }

    $delRes = psb_curl_request('POST', $webhookUrl, $delBody, 12);
    if (!$delRes['ok']) {
        return ['supported' => true, 'deletedRows' => 0, 'deletedFiles' => 0];
    }

    $delJson = json_decode($delRes['body'], true);
    if (!is_array($delJson)) {
        return ['supported' => true, 'deletedRows' => 0, 'deletedFiles' => 0];
    }

    return [
        'supported' => true,
        'deletedRows' => (int) ($delJson['deletedRows'] ?? 0),
        'deletedFiles' => (int) ($delJson['deletedFiles'] ?? 0),
    ];
}
