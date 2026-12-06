import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  AdminAppConfig,
  PublicAppConfig,
  RegistrationFields,
  RegistrationRecord,
} from './src/types/psb.ts';
import {
  MAX_TRANSFER_FILE_BYTES,
  extractDriveFileId,
  formatProofFileName,
  sanitizeRegistrationFields,
  validateAllRegistrationFields,
  verifyImageMagicBytes,
} from './src/utils/validation.ts';

interface FirebaseConfigFile {
  apiKey?: string;
  projectId?: string;
}

interface VerifiedAdminRequest extends Request {
  adminEmail?: string;
}

const DEFAULT_PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const REGISTRATIONS_FILE = path.resolve(DATA_DIR, 'registrations.json');
const CONFIG_FILE = path.resolve(DATA_DIR, 'config.json');
const FIREBASE_CONFIG_FILE = path.resolve(process.cwd(), 'firebase-applet-config.json');

const PRIMARY_ADMIN_EMAIL = 'yyscalfurqan@gmail.com';

const DEFAULT_CONFIG: AdminAppConfig = {
  waGroupPutra: 'https://chat.whatsapp.com/SantriPutraIkhwanOfficial',
  waGroupPutri: 'https://chat.whatsapp.com/SantriPutriAkhwatOfficial',
  sheetConnected: false,
  spreadsheetId: '',
  spreadsheetTitle: '',
  spreadsheetUrl: '',
  sheetTabName: '',
  driveFolderId: '',
  driveFolderName: '',
  webhookConfigured: false,
  hasAdmin: true,
  primaryAdminEmail: PRIMARY_ADMIN_EMAIL,
  allowedAdminEmails: [],
  appsScriptWebhookUrl: '',
};

function ensureStorageDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function readFirebaseApiKey(): string {
  try {
    if (fs.existsSync(FIREBASE_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf-8')) as FirebaseConfigFile;
      return parsed.apiKey ?? '';
    }
  } catch {
    // Ignore read error
  }
  return '';
}

function normalizeAllowedEmails(emails: unknown): string[] {
  if (!Array.isArray(emails)) return [];
  const unique = new Set<string>();
  for (const item of emails) {
    if (typeof item === 'string') {
      const normalized = item.trim().toLowerCase();
      if (normalized && normalized !== PRIMARY_ADMIN_EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        unique.add(normalized);
      }
    }
  }
  return Array.from(unique).slice(0, 20);
}

function readConfig(): AdminAppConfig {
  ensureStorageDirs();
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) as Partial<AdminAppConfig>;
      const merged: AdminAppConfig = {
        ...DEFAULT_CONFIG,
        ...raw,
        primaryAdminEmail: PRIMARY_ADMIN_EMAIL,
        allowedAdminEmails: normalizeAllowedEmails(raw.allowedAdminEmails),
      };
      merged.hasAdmin = true;
      merged.webhookConfigured = Boolean(merged.appsScriptWebhookUrl);
      merged.sheetConnected = Boolean(merged.spreadsheetId || merged.appsScriptWebhookUrl);
      return merged;
    }
  } catch {
    // Fallback to default
  }
  return { ...DEFAULT_CONFIG };
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  ensureStorageDirs();
  const tmpPath = `${filePath}.tmp.${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function writeConfig(next: AdminAppConfig): AdminAppConfig {
  ensureStorageDirs();
  const normalized: AdminAppConfig = {
    ...DEFAULT_CONFIG,
    ...next,
    primaryAdminEmail: PRIMARY_ADMIN_EMAIL,
    allowedAdminEmails: normalizeAllowedEmails(next.allowedAdminEmails),
    hasAdmin: true,
    webhookConfigured: Boolean(next.appsScriptWebhookUrl),
    sheetConnected: Boolean(next.spreadsheetId || next.appsScriptWebhookUrl),
  };
  writeJsonAtomic(CONFIG_FILE, normalized);
  return normalized;
}

function toPublicConfig(cfg: AdminAppConfig): PublicAppConfig {
  return {
    waGroupPutra: cfg.waGroupPutra,
    waGroupPutri: cfg.waGroupPutri,
    sheetConnected: cfg.sheetConnected,
    spreadsheetId: cfg.spreadsheetId,
    spreadsheetTitle: cfg.spreadsheetTitle,
    spreadsheetUrl: cfg.spreadsheetUrl,
    sheetTabName: cfg.sheetTabName,
    driveFolderId: cfg.driveFolderId,
    driveFolderName: cfg.driveFolderName,
    webhookConfigured: Boolean(cfg.appsScriptWebhookUrl),
    hasAdmin: true,
  };
}

function readRegistrations(): RegistrationRecord[] {
  ensureStorageDirs();
  try {
    if (fs.existsSync(REGISTRATIONS_FILE)) {
      const data = JSON.parse(fs.readFileSync(REGISTRATIONS_FILE, 'utf-8'));
      if (Array.isArray(data)) {
        return data as RegistrationRecord[];
      }
    }
  } catch {
    // Ignore parse error
  }
  return [];
}

function writeRegistrations(records: RegistrationRecord[]): void {
  writeJsonAtomic(REGISTRATIONS_FILE, records);
}

function isAllowedAppsScriptUrl(rawUrl: string): boolean {
  if (!rawUrl) return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

function isAllowedWhatsAppUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return parsed.hostname === 'chat.whatsapp.com' || parsed.hostname === 'wa.me';
  } catch {
    return false;
  }
}

function isAllowedSpreadsheetUrl(rawUrl: string): boolean {
  if (!rawUrl) return true;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 'docs.google.com';
  } catch {
    return false;
  }
}

function isValidDriveFolderId(folderId: string): boolean {
  if (!folderId) return true;
  return /^[a-zA-Z0-9_-]{10,120}$/.test(folderId);
}

async function verifyFirebaseIdToken(idToken: string): Promise<{ email: string } | null> {
  const apiKey = readFirebaseApiKey();
  if (!apiKey || !idToken) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.email || user.emailVerified === false) return null;
    return { email: user.email };
  } catch {
    return null;
  }
}

async function requireAdmin(
  req: VerifiedAdminRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Diperlukan autentikasi Google Admin.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Sesi Google Admin tidak valid atau kedaluwarsa.' });
    return;
  }

  const cfg = readConfig();
  const emailLower = verified.email.toLowerCase();
  const isAllowed =
    emailLower === PRIMARY_ADMIN_EMAIL ||
    cfg.allowedAdminEmails.some((allowed) => allowed.toLowerCase() === emailLower);

  if (!isAllowed) {
    res.status(403).json({
      error:
        'Akses ditolak. Hanya email pemilik (yyscalfurqan@gmail.com) atau email asisten yang ditambahkan pemilik yang dapat mengelola Admin Sheet.',
    });
    return;
  }

  req.adminEmail = verified.email;
  next();
}

function generateRegistrationCode(existingCount: number): string {
  const year = new Date().getFullYear();
  const seq = String(existingCount + 1).padStart(4, '0');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `PSB-${year}-${seq}-${suffix}`;
}

async function forwardToAppsScriptWebhook(
  webhookUrl: string,
  record: RegistrationRecord,
  imageBase64: string,
  driveFolderId: string
): Promise<{ ok: boolean; fileUrl?: string }> {
  if (!isAllowedAppsScriptUrl(webhookUrl) || !webhookUrl) {
    return { ok: false };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        registrationCode: record.registrationCode,
        submittedAt: record.submittedAt,
        jenjang: record.jenjang,
        namaLengkap: record.namaLengkap,
        jenisKelamin: record.jenisKelamin,
        tempatLahir: record.tempatLahir,
        tanggalLahir: record.tanggalLahir,
        statusYatim: record.statusYatim,
        alamatDomisili: record.alamatDomisili,
        sekolahAsal: record.sekolahAsal,
        alamatSekolahAsal: record.alamatSekolahAsal,
        jumlahHafalan: record.jumlahHafalan,
        juzDihafal: record.juzDihafal,
        tinggiBadan: record.tinggiBadan,
        beratBadan: record.beratBadan,
        hobi: record.hobi,
        citaCita: record.citaCita,
        namaAyahWali: record.namaAyahWali,
        noHpAyahWali: record.noHpAyahWali,
        namaIbu: record.namaIbu,
        noHpIbu: record.noHpIbu,
        sumberInfo: record.sumberInfo,
        buktiTransferName: record.buktiTransferName,
        buktiTransferMime: record.buktiTransferMime,
        buktiTransferBase64: imageBase64,
        driveFolderId,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) {
      return { ok: false };
    }
    try {
      const text = await response.text();
      const parsed = JSON.parse(text) as { fileUrl?: string };
      if (parsed && typeof parsed.fileUrl === 'string' && parsed.fileUrl.startsWith('https://')) {
        return { ok: true, fileUrl: parsed.fileUrl };
      }
    } catch {
      // Ignore non-JSON response from older webhook deployments
    }
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

async function deleteViaAppsScriptWebhook(
  webhookUrl: string,
  payload: {
    registrationCode: string;
    namaLengkap: string;
    buktiTransferName: string;
    driveFileId: string;
    driveFileUrl: string;
    driveFolderId: string;
  }
): Promise<{
  supported: boolean;
  deletedRows: number;
  deletedFiles: number;
}> {
  if (!isAllowedAppsScriptUrl(webhookUrl) || !webhookUrl) {
    return { supported: false, deletedRows: 0, deletedFiles: 0 };
  }

  try {
    const pingUrl = new URL(webhookUrl);
    pingUrl.searchParams.set('action', 'ping');
    const pingController = new AbortController();
    const pingTimer = setTimeout(() => pingController.abort(), 7000);
    const pingRes = await fetch(pingUrl.toString(), {
      method: 'GET',
      signal: pingController.signal,
    });
    clearTimeout(pingTimer);

    const pingContentType = pingRes.headers.get('content-type') || '';
    if (!pingRes.ok || !pingContentType.includes('application/json')) {
      return { supported: false, deletedRows: 0, deletedFiles: 0 };
    }

    const pingJson = (await pingRes.json()) as { supportsDelete?: boolean };
    if (!pingJson?.supportsDelete) {
      return { supported: false, deletedRows: 0, deletedFiles: 0 };
    }

    const delController = new AbortController();
    const delTimer = setTimeout(() => delController.abort(), 12000);
    const delRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete',
        ...payload,
      }),
      signal: delController.signal,
    });
    clearTimeout(delTimer);

    if (!delRes.ok) {
      return { supported: true, deletedRows: 0, deletedFiles: 0 };
    }

    try {
      const delJson = (await delRes.json()) as {
        deletedRows?: number;
        deletedFiles?: number;
      };
      return {
        supported: true,
        deletedRows: Number(delJson.deletedRows || 0),
        deletedFiles: Number(delJson.deletedFiles || 0),
      };
    } catch {
      return { supported: true, deletedRows: 0, deletedFiles: 0 };
    }
  } catch {
    return { supported: false, deletedRows: 0, deletedFiles: 0 };
  }
}

async function startServer(): Promise<void> {
  ensureStorageDirs();
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/public-config', (_req, res) => {
    const cfg = readConfig();
    res.json(toPublicConfig(cfg));
  });

  app.post('/api/registrations', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Payload pendaftaran tidak valid.' });
        return;
      }

      const rawFields: RegistrationFields = {
        jenjang: String(body.jenjang ?? ''),
        namaLengkap: String(body.namaLengkap ?? ''),
        jenisKelamin: String(body.jenisKelamin ?? ''),
        tempatLahir: String(body.tempatLahir ?? ''),
        tanggalLahir: String(body.tanggalLahir ?? ''),
        statusYatim: String(body.statusYatim ?? ''),
        alamatDomisili: String(body.alamatDomisili ?? ''),
        sekolahAsal: String(body.sekolahAsal ?? ''),
        alamatSekolahAsal: String(body.alamatSekolahAsal ?? ''),
        jumlahHafalan: String(body.jumlahHafalan ?? ''),
        juzDihafal: String(body.juzDihafal ?? ''),
        tinggiBadan: String(body.tinggiBadan ?? ''),
        beratBadan: String(body.beratBadan ?? ''),
        hobi: String(body.hobi ?? ''),
        citaCita: String(body.citaCita ?? ''),
        namaAyahWali: String(body.namaAyahWali ?? ''),
        noHpAyahWali: String(body.noHpAyahWali ?? ''),
        namaIbu: String(body.namaIbu ?? ''),
        noHpIbu: String(body.noHpIbu ?? ''),
        sumberInfo: String(body.sumberInfo ?? ''),
      };

      const rawFileName = String(body.buktiTransferName ?? '');
      const rawFileMime = String(body.buktiTransferMime ?? '');
      const rawBase64 = String(body.buktiTransferBase64 ?? '');

      const base64Clean = rawBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
      if (!base64Clean) {
        res.status(400).json({
          error: 'Bukti transfer wajib diunggah.',
          fieldErrors: { buktiTransfer: 'Bukti transfer wajib diunggah.' },
        });
        return;
      }

      const imageBuffer = Buffer.from(base64Clean, 'base64');
      const validationErrors = validateAllRegistrationFields(rawFields, {
        name: rawFileName,
        type: rawFileMime,
        size: imageBuffer.byteLength,
      });

      if (Object.keys(validationErrors).length > 0) {
        res.status(400).json({
          error: 'Mohon periksa kembali isian formulir yang belum valid.',
          fieldErrors: validationErrors,
        });
        return;
      }

      if (imageBuffer.byteLength > MAX_TRANSFER_FILE_BYTES) {
        res.status(400).json({
          error: 'Ukuran file bukti transfer maksimal 5 MB.',
          fieldErrors: { buktiTransfer: 'Ukuran file bukti transfer maksimal 5 MB.' },
        });
        return;
      }

      const detectedMime = verifyImageMagicBytes(new Uint8Array(imageBuffer));
      if (!detectedMime) {
        res.status(400).json({
          error: 'File gambar bukti transfer tidak valid atau rusak. Gunakan JPG, JPEG, atau PNG asli.',
          fieldErrors: {
            buktiTransfer: 'File gambar tidak valid. Gunakan file JPG, JPEG, atau PNG asli.',
          },
        });
        return;
      }

      const sanitized = sanitizeRegistrationFields(rawFields);
      const id = crypto.randomUUID();
      const ext = detectedMime === 'image/png' ? 'png' : 'jpg';
      const safeFileName = `${id}.${ext}`;
      const targetFilePath = path.resolve(UPLOADS_DIR, safeFileName);

      if (!targetFilePath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Nama file tidak valid.' });
        return;
      }

      fs.writeFileSync(targetFilePath, imageBuffer);

      const existing = readRegistrations();
      const registrationCode = generateRegistrationCode(existing.length);
      const submittedAt = new Date().toISOString();

      const proofFileName = formatProofFileName(sanitized.namaLengkap, detectedMime);

      const cfg = readConfig();
      const record: RegistrationRecord = {
        ...sanitized,
        id,
        registrationCode,
        submittedAt,
        buktiTransferName: proofFileName,
        buktiTransferMime: detectedMime,
        buktiTransferSize: imageBuffer.byteLength,
        buktiTransferUrl: `/api/admin/uploads/${safeFileName}`,
        sheetSynced: false,
      };

      let syncedVia: 'apps-script-webhook' | 'server-queue' = 'server-queue';
      if (cfg.appsScriptWebhookUrl) {
        const pushed = await forwardToAppsScriptWebhook(
          cfg.appsScriptWebhookUrl,
          record,
          base64Clean,
          cfg.driveFolderId
        );
        if (pushed.ok) {
          record.sheetSynced = true;
          record.sheetRowRange = 'Apps Script Webhook';
          if (pushed.fileUrl) {
            record.driveFileUrl = pushed.fileUrl;
          }
          syncedVia = 'apps-script-webhook';
        }
      }

      existing.unshift(record);
      writeRegistrations(existing);

      const isPutra = record.jenisKelamin === 'Laki-laki';
      const whatsappGroupUrl = isPutra ? cfg.waGroupPutra : cfg.waGroupPutri;
      const whatsappGroupLabel = isPutra
        ? 'Grup WhatsApp Khusus Santri Putra (Ikhwan)'
        : 'Grup WhatsApp Khusus Santri Putri (Akhwat)';

      res.status(201).json({
        record,
        whatsappGroupUrl,
        whatsappGroupLabel,
        syncedVia,
      });
    } catch (error) {
      console.error('Error processing registration:', error);
      res.status(500).json({ error: 'Terjadi kesalahan saat menyimpan pendaftaran.' });
    }
  });

  app.post('/api/admin/session', requireAdmin, (_req: VerifiedAdminRequest, res) => {
    const cfg = readConfig();
    const registrations = readRegistrations();
    res.json({
      config: cfg,
      registrations,
    });
  });

  app.get('/api/admin/registrations', requireAdmin, (_req, res) => {
    const registrations = readRegistrations();
    res.json({ registrations });
  });

  app.get('/api/admin/uploads/:filename', requireAdmin, (req, res) => {
    const filename = String(req.params.filename ?? '');
    if (!/^[a-zA-Z0-9-]+\.(jpg|png)$/.test(filename)) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }

    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Berkas tidak ditemukan.' });
      return;
    }

    const contentType = filename.endsWith('.png') ? 'image/png' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  app.put('/api/admin/config', requireAdmin, (req: VerifiedAdminRequest, res) => {
    const body = req.body as Partial<AdminAppConfig>;
    const current = readConfig();

    const waGroupPutra = String(body.waGroupPutra ?? current.waGroupPutra).trim();
    const waGroupPutri = String(body.waGroupPutri ?? current.waGroupPutri).trim();
    const spreadsheetId = String(body.spreadsheetId ?? current.spreadsheetId).trim();
    const spreadsheetTitle = String(body.spreadsheetTitle ?? current.spreadsheetTitle).trim();
    const spreadsheetUrl = String(body.spreadsheetUrl ?? current.spreadsheetUrl).trim();
    const sheetTabName = String(body.sheetTabName ?? current.sheetTabName).trim();
    const driveFolderId = String(body.driveFolderId ?? current.driveFolderId).trim();
    const driveFolderName = String(body.driveFolderName ?? current.driveFolderName).trim().slice(0, 120);
    const appsScriptWebhookUrl = String(
      body.appsScriptWebhookUrl ?? current.appsScriptWebhookUrl
    ).trim();

    if (!isAllowedWhatsAppUrl(waGroupPutra) || !isAllowedWhatsAppUrl(waGroupPutri)) {
      res.status(400).json({
        error: 'Link grup WhatsApp harus berupa tautan https://chat.whatsapp.com/... atau https://wa.me/...',
      });
      return;
    }

    if (!isAllowedSpreadsheetUrl(spreadsheetUrl)) {
      res.status(400).json({
        error: 'URL Google Spreadsheet harus menggunakan domain https://docs.google.com.',
      });
      return;
    }

    if (!isAllowedAppsScriptUrl(appsScriptWebhookUrl)) {
      res.status(400).json({
        error: 'URL Apps Script Webhook harus berasal dari https://script.google.com/.',
      });
      return;
    }

    if (!isValidDriveFolderId(driveFolderId)) {
      res.status(400).json({
        error: 'ID Folder Google Drive tidak valid.',
      });
      return;
    }

    const updated = writeConfig({
      ...current,
      primaryAdminEmail: PRIMARY_ADMIN_EMAIL,
      waGroupPutra,
      waGroupPutri,
      spreadsheetId,
      spreadsheetTitle,
      spreadsheetUrl,
      sheetTabName,
      driveFolderId,
      driveFolderName: driveFolderId ? driveFolderName : '',
      appsScriptWebhookUrl,
    });

    res.json({ config: updated });
  });

  app.put('/api/admin/admins', requireAdmin, (req: VerifiedAdminRequest, res) => {
    if (req.adminEmail?.toLowerCase() !== PRIMARY_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'Hanya pemilik utama (yyscalfurqan@gmail.com) yang dapat mengubah daftar email admin.',
      });
      return;
    }

    const body = req.body as { allowedAdminEmails?: unknown };
    if (!Array.isArray(body.allowedAdminEmails)) {
      res.status(400).json({ error: 'Format daftar email admin tidak valid.' });
      return;
    }

    for (const item of body.allowedAdminEmails) {
      if (typeof item !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.trim())) {
        res.status(400).json({ error: `Format email tidak valid: ${String(item)}` });
        return;
      }
    }

    const current = readConfig();
    const updated = writeConfig({
      ...current,
      allowedAdminEmails: normalizeAllowedEmails(body.allowedAdminEmails),
    });

    res.json({ config: updated });
  });

  app.post('/api/admin/registrations/:id/mark-synced', requireAdmin, (req, res) => {
    const id = String(req.params.id ?? '');
    if (!/^[a-zA-Z0-9-]+$/.test(id)) {
      res.status(400).json({ error: 'ID pendaftar tidak valid.' });
      return;
    }
    const body = req.body as { sheetRowRange?: string; driveFileUrl?: string };
    const records = readRegistrations();
    const idx = records.findIndex((item) => item.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data pendaftar tidak ditemukan.' });
      return;
    }

    records[idx] = {
      ...records[idx],
      sheetSynced: true,
      sheetRowRange: body.sheetRowRange || records[idx].sheetRowRange || 'Google Sheets',
      driveFileUrl: body.driveFileUrl || records[idx].driveFileUrl,
    };
    writeRegistrations(records);
    res.json({ record: records[idx] });
  });

  app.delete('/api/admin/registrations/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id ?? '');
    if (!/^[a-zA-Z0-9-]+$/.test(id)) {
      res.status(400).json({ error: 'ID pendaftar tidak valid.' });
      return;
    }
    const body = (req.body ?? {}) as {
      driveFileUrl?: string;
      sheetAlreadyDeleted?: boolean;
      driveAlreadyDeleted?: boolean;
    };
    const records = readRegistrations();
    const target = records.find((item) => item.id === id);
    if (!target) {
      res.status(404).json({ error: 'Data pendaftar tidak ditemukan.' });
      return;
    }

    let localFileDeleted = false;
    const fileBase = path.basename(target.buktiTransferUrl);
    if (/^[a-zA-Z0-9-]+\.(jpg|png)$/.test(fileBase)) {
      const filePath = path.resolve(UPLOADS_DIR, fileBase);
      if (filePath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        localFileDeleted = true;
      }
    }

    const remaining = records.filter((item) => item.id !== id);
    writeRegistrations(remaining);

    const cfg = readConfig();
    const effectiveDriveUrl = String(body.driveFileUrl || target.driveFileUrl || '').trim();
    const driveFileId = extractDriveFileId(effectiveDriveUrl);

    let webhookResult = {
      configured: Boolean(cfg.appsScriptWebhookUrl),
      supported: false,
      deletedRows: 0,
      deletedFiles: 0,
    };

    if (cfg.appsScriptWebhookUrl && (!body.sheetAlreadyDeleted || !body.driveAlreadyDeleted)) {
      const hookOutcome = await deleteViaAppsScriptWebhook(cfg.appsScriptWebhookUrl, {
        registrationCode: target.registrationCode,
        namaLengkap: target.namaLengkap,
        buktiTransferName: target.buktiTransferName,
        driveFileId,
        driveFileUrl: effectiveDriveUrl,
        driveFolderId: cfg.driveFolderId,
      });
      webhookResult = {
        configured: true,
        supported: hookOutcome.supported,
        deletedRows: hookOutcome.deletedRows,
        deletedFiles: hookOutcome.deletedFiles,
      };
    }

    res.json({
      deletedId: id,
      localFileDeleted,
      webhook: webhookResult,
    });
  });

  const isProduction =
    process.env.NODE_ENV === 'production' ||
    /\.(cjs|mjs|js)$/i.test(process.argv[1] || '');

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const rawPort = process.env.PORT;
  const numericPort = rawPort && /^\d+$/.test(rawPort) ? Number(rawPort) : null;
  if (rawPort && !numericPort) {
    app.listen(rawPort, () => {
      console.log(`Server PSB running on socket ${rawPort}`);
    });
  } else {
    const listenPort = numericPort || DEFAULT_PORT;
    app.listen(listenPort, '0.0.0.0', () => {
      console.log(`Server PSB running at http://0.0.0.0:${listenPort}`);
    });
  }
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
