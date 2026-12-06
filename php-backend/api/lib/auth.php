<?php
declare(strict_types=1);

function psb_get_bearer_token(): ?string
{
    $candidates = [
        $_SERVER['HTTP_AUTHORIZATION'] ?? null,
        $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? null,
        $_SERVER['REDIRECT_REDIRECT_HTTP_AUTHORIZATION'] ?? null,
        $_SERVER['Authorization'] ?? null,
    ];

    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $key => $val) {
                if (strtolower((string) $key) === 'authorization') {
                    $candidates[] = $val;
                }
            }
        }
    }

    foreach ($candidates as $header) {
        if (is_string($header) && psb_str_starts_with($header, 'Bearer ')) {
            $token = trim(substr($header, 7));
            if ($token !== '') {
                return $token;
            }
        }
    }

    return null;
}

function psb_verify_firebase_id_token(string $idToken): ?string
{
    $apiKey = psb_read_firebase_api_key();
    if ($apiKey === '' || $idToken === '') {
        return null;
    }

    $url = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' . rawurlencode($apiKey);
    $payload = json_encode(['idToken' => $idToken]);
    if ($payload === false) {
        return null;
    }

    $body = null;
    $status = 0;

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
        ]);
        $res = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if (is_string($res)) {
            $body = $res;
        }
    } else {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/json\r\n",
                'content' => $payload,
                'timeout' => 10,
                'ignore_errors' => true,
            ],
        ]);
        $res = @file_get_contents($url, false, $ctx);
        if (is_string($res)) {
            $body = $res;
            if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m) === 1) {
                $status = (int) $m[1];
            }
        }
    }

    if ($status < 200 || $status >= 300 || $body === null) {
        return null;
    }

    $data = json_decode($body, true);
    if (!is_array($data) || empty($data['users'][0]) || !is_array($data['users'][0])) {
        return null;
    }

    $user = $data['users'][0];
    $email = isset($user['email']) && is_string($user['email']) ? trim($user['email']) : '';
    $emailVerified = $user['emailVerified'] ?? true;
    if ($email === '' || $emailVerified === false) {
        return null;
    }

    return $email;
}

function psb_require_admin(): string
{
    $token = psb_get_bearer_token();
    if ($token === null) {
        psb_json_response(['error' => 'Diperlukan autentikasi Google Admin.'], 401);
    }

    $verifiedEmail = psb_verify_firebase_id_token($token);
    if ($verifiedEmail === null) {
        psb_json_response(['error' => 'Sesi Google Admin tidak valid atau kedaluwarsa.'], 401);
    }

    $cfg = psb_read_config();
    $emailLower = strtolower($verifiedEmail);
    $isAllowed = $emailLower === PSB_PRIMARY_ADMIN_EMAIL;
    if (!$isAllowed) {
        foreach (($cfg['allowedAdminEmails'] ?? []) as $allowed) {
            if (is_string($allowed) && strtolower($allowed) === $emailLower) {
                $isAllowed = true;
                break;
            }
        }
    }

    if (!$isAllowed) {
        psb_json_response([
            'error' => 'Akses ditolak. Hanya email pemilik (yyscalfurqan@gmail.com) atau email asisten yang ditambahkan pemilik yang dapat mengelola Admin Sheet.',
        ], 403);
    }

    return $verifiedEmail;
}
