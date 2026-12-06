import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  Loader2,
  LogOut,
  PlusCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  appendRecordToGoogleSheet,
  checkRedirectSignInResult,
  createDriveFolder,
  createPsbSpreadsheet,
  deleteProofFromDrive,
  deleteRegistrationFromGoogleSheet,
  findDriveFileIdsByName,
  getAccessToken,
  getCurrentGoogleUser,
  getFirebaseIdToken,
  googleSignIn,
  inspectAndPrepareSpreadsheet,
  inspectDriveFolder,
  logoutGoogle,
  uploadProofToDrive,
} from '../services/googleWorkspace.ts';
import type { AdminAppConfig, RegistrationRecord } from '../types/psb.ts';
import { parseApiJson } from '../utils/api.ts';
import { extractDriveFileId, formatProofFileName } from '../utils/validation.ts';

interface AdminPageProps {
  onBackToForm: () => void;
  onConfigUpdated: () => void;
}

interface PendingConfirmAction {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
  execute: () => Promise<void>;
}

const APPS_SCRIPT_TEMPLATE = `function extractDriveFileId_(url) {
  if (!url) return "";
  var m = String(url).match(/\\/d\\/([a-zA-Z0-9_-]+)/) || String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : "";
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : "";
  if (action === "ping") {
    return ContentService.createTextOutput(JSON.stringify({ status: "ok", supportsDelete: true }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  return ContentService.createTextOutput(JSON.stringify({ status: "ok" }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheets()[0];

  if (data.action === "delete") {
    var targetCode = String(data.registrationCode || "").trim();
    var deletedRows = 0;
    var fileIds = {};
    if (data.driveFileId) {
      fileIds[String(data.driveFileId)] = true;
    }
    var extractedFromPayload = extractDriveFileId_(data.driveFileUrl);
    if (extractedFromPayload) {
      fileIds[extractedFromPayload] = true;
    }

    if (targetCode && sheet.getLastRow() > 1) {
      var values = sheet.getDataRange().getValues();
      for (var r = values.length - 1; r >= 1; r--) {
        if (String(values[r][1] || "").trim() === targetCode) {
          for (var c = values[r].length - 1; c >= 0; c--) {
            var foundId = extractDriveFileId_(values[r][c]);
            if (foundId) {
              fileIds[foundId] = true;
            }
          }
          sheet.deleteRow(r + 1);
          deletedRows++;
        }
      }
    }

    var deletedFiles = 0;
    var idKeys = Object.keys(fileIds);
    for (var i = 0; i < idKeys.length; i++) {
      try {
        DriveApp.getFileById(idKeys[i]).setTrashed(true);
        deletedFiles++;
      } catch (err) {}
    }

    if (deletedFiles === 0 && data.buktiTransferName) {
      try {
        var targetName = String(data.buktiTransferName);
        var files = data.driveFolderId
          ? DriveApp.getFolderById(data.driveFolderId).getFilesByName(targetName)
          : DriveApp.getFilesByName(targetName);
        while (files.hasNext()) {
          files.next().setTrashed(true);
          deletedFiles++;
        }
      } catch (err2) {}
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: "ok",
      action: "delete",
      deletedRows: deletedRows,
      deletedFiles: deletedFiles
    })).setMimeType(ContentService.MimeType.JSON);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      "Waktu Daftar", "Kode Pendaftaran", "Jenjang", "Nama Lengkap",
      "Jenis Kelamin", "Tempat Lahir", "Tanggal Lahir", "Yatim/Tidak",
      "Alamat Domisili", "Sekolah Asal", "Alamat Sekolah Asal",
      "Jumlah Hafalan (Juz)", "Juz Dihafal", "Tinggi (cm)", "Berat (kg)",
      "Hobi", "Cita-cita", "Nama Ayah/Wali", "No HP Ayah/Wali",
      "Nama Ibu", "No HP Ibu", "Info PSB Dari", "Bukti Transfer"
    ]);
  }

  var fileUrl = data.buktiTransferName || "-";
  var fileId = "";
  if (data.buktiTransferBase64) {
    var ext = (data.buktiTransferMime === "image/png") ? "png" : "jpg";
    var safeNama = String(data.namaLengkap || "Santri")
      .replace(/[\\\\/:*?"<>|\\r\\n]+/g, " ")
      .replace(/\\s+/g, " ")
      .trim();
    var targetFileName = data.buktiTransferName || ("bukti " + safeNama + "." + ext);
    var blob = Utilities.newBlob(
      Utilities.base64Decode(data.buktiTransferBase64),
      data.buktiTransferMime || "image/jpeg",
      targetFileName
    );
    var file = data.driveFolderId
      ? DriveApp.getFolderById(data.driveFolderId).createFile(blob)
      : DriveApp.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    fileUrl = file.getUrl();
    fileId = file.getId();
  }

  sheet.appendRow([
    data.submittedAt, data.registrationCode, data.jenjang, data.namaLengkap,
    data.jenisKelamin, data.tempatLahir, data.tanggalLahir, data.statusYatim,
    data.alamatDomisili, data.sekolahAsal, data.alamatSekolahAsal,
    data.jumlahHafalan, data.juzDihafal, data.tinggiBadan, data.beratBadan,
    data.hobi, data.citaCita, data.namaAyahWali, "'" + data.noHpAyahWali,
    data.namaIbu, "'" + data.noHpIbu, data.sumberInfo, fileUrl
  ]);

  return ContentService.createTextOutput(JSON.stringify({
    status: "ok",
    fileUrl: fileUrl,
    fileId: fileId
  })).setMimeType(ContentService.MimeType.JSON);
}`;

export function AdminPage({ onBackToForm, onConfigUpdated }: AdminPageProps) {
  const [activeTab, setActiveTab] = useState<'sheets' | 'whatsapp' | 'data' | 'admins'>('sheets');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isLoadingSession, setIsLoadingSession] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [adminUserEmail, setAdminUserEmail] = useState<string | null>(null);
  const [config, setConfig] = useState<AdminAppConfig | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [existingSheetInput, setExistingSheetInput] = useState('');
  const [newFolderNameInput, setNewFolderNameInput] = useState('Bukti Transfer PSB Al-Furqan');
  const [existingFolderInput, setExistingFolderInput] = useState('');
  const [webhookInput, setWebhookInput] = useState('');
  const [waPutraInput, setWaPutraInput] = useState('');
  const [waPutriInput, setWaPutriInput] = useState('');
  const [newHelperEmail, setNewHelperEmail] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);

  const loadAdminSession = useCallback(async () => {
    setIsLoadingSession(true);
    setErrorMsg(null);
    try {
      const redirectRes = await checkRedirectSignInResult();

      const idToken = redirectRes?.idToken ?? (await getFirebaseIdToken());
      const accessToken = redirectRes?.accessToken ?? getAccessToken();
      const user = redirectRes?.user ?? getCurrentGoogleUser();
      if (!idToken || !accessToken || !user) {
        setAdminUserEmail(null);
        return;
      }

      const res = await fetch('/api/admin/session', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = await parseApiJson<{
        config?: AdminAppConfig;
        registrations?: RegistrationRecord[];
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat sesi admin.');
      }
      if (data.config) {
        setConfig(data.config);
        setWebhookInput(data.config.appsScriptWebhookUrl || '');
        setWaPutraInput(data.config.waGroupPutra || '');
        setWaPutriInput(data.config.waGroupPutri || '');
      }
      setRegistrations(data.registrations || []);
      setAdminUserEmail(user.email || 'Admin Google');
    } catch (err) {
      await logoutGoogle();
      setConfig(null);
      setRegistrations([]);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data admin.');
      setAdminUserEmail(null);
    } finally {
      setIsLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminSession();
  }, [loadAdminSession]);

  useEffect(() => {
    if (!confirmAction) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [confirmAction]);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await googleSignIn();
      if (res) {
        await loadAdminSession();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Login Google dibatalkan atau gagal. Silakan coba lagi.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logoutGoogle();
    setAdminUserEmail(null);
    setConfig(null);
    setRegistrations([]);
    setSuccessMsg(null);
    setErrorMsg(null);
  };

  const saveConfigToServer = async (partial: Partial<AdminAppConfig>) => {
    const idToken = await getFirebaseIdToken();
    if (!idToken) throw new Error('Sesi login Google telah berakhir. Silakan masuk ulang.');

    const res = await fetch('/api/admin/config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(partial),
    });

    const data = await parseApiJson<{ config?: AdminAppConfig; error?: string }>(res);
    if (!res.ok || !data.config) {
      throw new Error(data.error || 'Gagal menyimpan konfigurasi admin.');
    }
    setConfig(data.config);
    setWebhookInput(data.config.appsScriptWebhookUrl || '');
    setWaPutraInput(data.config.waGroupPutra || '');
    setWaPutriInput(data.config.waGroupPutri || '');
    onConfigUpdated();
    return data.config;
  };

  const handleCreateNewSheet = () => {
    setConfirmAction({
      title: 'Buat Spreadsheet Google Sheets Baru?',
      description:
        'Aplikasi akan membuat file Spreadsheet baru berjudul "Data Pendaftaran Santri Baru (PSB)" di Google Drive Anda beserta 24 kolom header otomatis.',
      confirmLabel: 'Buat Spreadsheet',
      tone: 'primary',
      execute: async () => {
        const accessToken = getAccessToken();
        if (!accessToken) throw new Error('Silakan login ulang dengan Google.');
        const sheetInfo = await createPsbSpreadsheet(accessToken);
        await saveConfigToServer(sheetInfo);
        setSuccessMsg(`Spreadsheet "${sheetInfo.spreadsheetTitle}" berhasil dibuat dan terhubung.`);
      },
    });
  };

  const handleConnectExistingSheet = () => {
    if (!existingSheetInput.trim()) {
      setErrorMsg('Masukkan URL atau ID Google Spreadsheet terlebih dahulu.');
      return;
    }
    setConfirmAction({
      title: 'Hubungkan Spreadsheet yang Ada?',
      description:
        'Aplikasi akan membaca tab pertama pada spreadsheet tersebut dan menyiapkan baris header kolom pendaftaran jika masih kosong.',
      confirmLabel: 'Hubungkan Sheet',
      tone: 'primary',
      execute: async () => {
        const accessToken = getAccessToken();
        if (!accessToken) throw new Error('Silakan login ulang dengan Google.');
        const sheetInfo = await inspectAndPrepareSpreadsheet(accessToken, existingSheetInput);
        await saveConfigToServer(sheetInfo);
        setExistingSheetInput('');
        setSuccessMsg(`Terhubung ke spreadsheet "${sheetInfo.spreadsheetTitle}".`);
      },
    });
  };

  const handleCreateDriveFolder = () => {
    const targetName = newFolderNameInput.trim() || 'Bukti Transfer PSB Al-Furqan';
    setConfirmAction({
      title: `Buat Folder "${targetName}" di Google Drive?`,
      description:
        'Folder baru akan dibuat di Google Drive Anda dan seluruh bukti transfer pendaftar akan otomatis disimpan ke dalam folder tersebut.',
      confirmLabel: 'Buat Folder',
      tone: 'primary',
      execute: async () => {
        const accessToken = getAccessToken();
        if (!accessToken) throw new Error('Silakan login ulang dengan Google.');
        const folderInfo = await createDriveFolder(accessToken, targetName);
        await saveConfigToServer(folderInfo);
        setSuccessMsg(`Folder "${folderInfo.driveFolderName}" berhasil dibuat dan dipilih.`);
      },
    });
  };

  const handleConnectExistingFolder = () => {
    if (!existingFolderInput.trim()) {
      setErrorMsg('Masukkan URL atau ID Folder Google Drive terlebih dahulu.');
      return;
    }
    setConfirmAction({
      title: 'Gunakan Folder Google Drive Ini?',
      description:
        'Bukti transfer pendaftar berikutnya akan disimpan ke folder Google Drive yang Anda tentukan.',
      confirmLabel: 'Simpan Folder',
      tone: 'primary',
      execute: async () => {
        const accessToken = getAccessToken();
        if (!accessToken) throw new Error('Silakan login ulang dengan Google.');
        const folderInfo = await inspectDriveFolder(accessToken, existingFolderInput);
        await saveConfigToServer(folderInfo);
        setExistingFolderInput('');
        setSuccessMsg(
          folderInfo.driveFolderName
            ? `Folder penyimpanan diatur ke "${folderInfo.driveFolderName}".`
            : `Folder penyimpanan diatur ke ID ${folderInfo.driveFolderId}.`
        );
      },
    });
  };

  const handleResetDriveFolder = () => {
    setConfirmAction({
      title: 'Reset Folder Bukti Transfer ke Default?',
      description:
        'Pengaturan folder khusus akan dihapus sehingga file bukti transfer kembali disimpan di folder utama (My Drive).',
      confirmLabel: 'Reset ke Default',
      tone: 'danger',
      execute: async () => {
        await saveConfigToServer({ driveFolderId: '', driveFolderName: '' });
        setSuccessMsg('Folder penyimpanan dikembalikan ke default (My Drive).');
      },
    });
  };

  const handleSaveWebhookAndWa = (target: 'webhook' | 'whatsapp') => {
    setConfirmAction({
      title:
        target === 'webhook'
          ? 'Simpan URL Apps Script Webhook?'
          : 'Simpan Tautan Grup WhatsApp?',
      description:
        target === 'webhook'
          ? 'Setiap pendaftar baru dari perangkat mana pun akan dikirim otomatis ke Google Apps Script Webhook ini.'
          : 'Tautan grup WhatsApp Putra dan Putri akan langsung digunakan pada halaman konfirmasi pendaftaran santri.',
      confirmLabel: 'Simpan Pengaturan',
      tone: 'primary',
      execute: async () => {
        if (target === 'webhook') {
          await saveConfigToServer({ appsScriptWebhookUrl: webhookInput.trim() });
          setSuccessMsg('URL Apps Script Webhook berhasil disimpan.');
        } else {
          await saveConfigToServer({
            waGroupPutra: waPutraInput.trim(),
            waGroupPutri: waPutriInput.trim(),
          });
          setSuccessMsg('Tautan grup WhatsApp Putra & Putri berhasil diperbarui.');
        }
      },
    });
  };

  const handleSyncAllPendingToSheet = () => {
    if (!config?.spreadsheetId || !config?.sheetTabName) {
      setErrorMsg('Hubungkan atau buat Google Spreadsheet terlebih dahulu pada tab Koneksi Sheet.');
      return;
    }

    const pending = registrations.filter((item) => !item.sheetSynced);
    if (pending.length === 0) {
      setSuccessMsg('Semua data pendaftar sudah tersinkron ke Google Sheets.');
      return;
    }

    setConfirmAction({
      title: `Sinkronkan ${pending.length} Data ke Google Sheets?`,
      description: `Sebanyak ${pending.length} pendaftar yang belum masuk ke spreadsheet "${config.spreadsheetTitle}" akan ditambahkan beserta unggahan bukti transfer ke Google Drive.`,
      confirmLabel: 'Sinkronkan Sekarang',
      tone: 'primary',
      execute: async () => {
        const accessToken = getAccessToken();
        const idToken = await getFirebaseIdToken();
        if (!accessToken || !idToken) throw new Error('Sesi login Google berakhir. Masuk ulang.');

        for (const record of pending) {
          let driveUrl = record.driveFileUrl;
          try {
            const imgRes = await fetch(record.buktiTransferUrl, {
              headers: { Authorization: `Bearer ${idToken}` },
            });
            if (imgRes.ok) {
              const blob = await imgRes.blob();
              driveUrl = await uploadProofToDrive(
                accessToken,
                blob,
                formatProofFileName(record.namaLengkap, record.buktiTransferMime),
                record.buktiTransferMime,
                config.driveFolderId
              );
            }
          } catch {
            // Continue appending row even if Drive preview upload fails
          }

          const updatedRange = await appendRecordToGoogleSheet(
            accessToken,
            config.spreadsheetId,
            config.sheetTabName,
            record,
            driveUrl
          );

          await fetch(`/api/admin/registrations/${record.id}/mark-synced`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              sheetRowRange: updatedRange,
              driveFileUrl: driveUrl,
            }),
          });
        }

        await loadAdminSession();
        setSuccessMsg(`${pending.length} data pendaftar berhasil disinkronkan ke Google Sheets.`);
      },
    });
  };

  const handleDeleteRecord = (record: RegistrationRecord) => {
    setConfirmAction({
      title: `Hapus Data ${record.namaLengkap}?`,
      description: `Data pendaftaran ${record.registrationCode}, baris terkait di Google Sheets, serta berkas bukti transfer di folder upload & Google Drive akan ikut dihapus agar tetap 100% sinkron.`,
      confirmLabel: 'Hapus & Sinkronkan',
      tone: 'danger',
      execute: async () => {
        const idToken = await getFirebaseIdToken();
        const accessToken = getAccessToken();
        if (!idToken) throw new Error('Sesi login berakhir.');

        let deletedSheetRows = 0;
        let extractedDriveUrls: string[] = [];

        if (accessToken && config?.spreadsheetId) {
          const sheetOutcome = await deleteRegistrationFromGoogleSheet(
            accessToken,
            config.spreadsheetId,
            config.sheetTabName,
            record.registrationCode
          );
          deletedSheetRows = sheetOutcome.deletedRows;
          extractedDriveUrls = sheetOutcome.extractedDriveUrls;
        }

        const candidateDriveUrls = Array.from(
          new Set(
            [record.driveFileUrl, ...extractedDriveUrls].filter(
              (u): u is string => Boolean(u && u.trim())
            )
          )
        );

        let driveDeletedViaOAuth = false;
        let drivePermissionNeededFallback = false;

        if (accessToken) {
          const candidateIds = new Set<string>();
          for (const url of candidateDriveUrls) {
            const fid = extractDriveFileId(url);
            if (fid) candidateIds.add(fid);
          }

          if (candidateIds.size === 0) {
            const byNameIds = await findDriveFileIdsByName(
              accessToken,
              formatProofFileName(record.namaLengkap, record.buktiTransferMime),
              config?.driveFolderId
            );
            byNameIds.forEach((fid) => candidateIds.add(fid));
          }

          for (const fid of candidateIds) {
            const delOutcome = await deleteProofFromDrive(accessToken, fid);
            if (delOutcome.deleted) {
              driveDeletedViaOAuth = true;
            } else if (delOutcome.permissionDenied) {
              drivePermissionNeededFallback = true;
            }
          }
        }

        const res = await fetch(`/api/admin/registrations/${record.id}`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            driveFileUrl: candidateDriveUrls[0] || '',
            sheetAlreadyDeleted: deletedSheetRows > 0,
            driveAlreadyDeleted: driveDeletedViaOAuth,
          }),
        });
        const delPayload = await parseApiJson<{
          error?: string;
          webhook?: {
            configured?: boolean;
            supported?: boolean;
            deletedRows?: number;
            deletedFiles?: number;
          };
        }>(res);
        if (!res.ok) {
          throw new Error(delPayload.error || 'Gagal menghapus data.');
        }

        await loadAdminSession();

        const webhookDeletedFiles = delPayload.webhook?.deletedFiles || 0;
        const webhookDeletedRows = delPayload.webhook?.deletedRows || 0;
        const totalSheetDeleted = deletedSheetRows + webhookDeletedRows;
        const totalDriveDeleted = driveDeletedViaOAuth || webhookDeletedFiles > 0;

        if (
          drivePermissionNeededFallback &&
          !totalDriveDeleted &&
          delPayload.webhook?.configured &&
          !delPayload.webhook?.supported
        ) {
          setSuccessMsg(
            `Data ${record.namaLengkap}, file upload server${
              totalSheetDeleted > 0 ? ', dan baris Google Sheets' : ''
            } berhasil dihapus. File di Google Drive dibuat oleh versi Apps Script lama — perbarui & deploy ulang kode Apps Script di tab Koneksi Google Sheets agar penghapusan file Drive ikut otomatis.`
          );
          return;
        }

        const parts: string[] = ['portal & folder upload server'];
        if (totalSheetDeleted > 0) parts.push('Google Sheets');
        if (totalDriveDeleted) parts.push('Google Drive');

        setSuccessMsg(
          `Data ${record.namaLengkap} berhasil dihapus permanen dari ${parts.join(', ')}.`
        );
      },
    });
  };

  const handleViewProofImage = async (record: RegistrationRecord) => {
    const idToken = await getFirebaseIdToken();
    if (!idToken) return;
    try {
      const res = await fetch(record.buktiTransferUrl, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = formatProofFileName(record.namaLengkap, record.buktiTransferMime);
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    } catch {
      setErrorMsg('Gagal mengunduh berkas bukti transfer.');
    }
  };

  const runConfirmedAction = async () => {
    if (!confirmAction) return;
    setIsWorking(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await confirmAction.execute();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Operasi gagal dijalankan.');
    } finally {
      setIsWorking(false);
      setConfirmAction(null);
    }
  };

  const pendingCount = registrations.filter((r) => !r.sheetSynced).length;

  return (
    <main className="flex-1 bg-slate-50 py-6 sm:py-10">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs sm:rounded-2xl">
          {/* Page Header */}
          <div className="flex flex-col gap-4 border-b border-slate-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
            <div className="flex items-start gap-3 sm:items-center">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#eff7fd] text-[#166db3]">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-base font-bold text-slate-900 sm:text-lg">
                  Panel Admin
                </h1>
                <p className="text-xs text-slate-500">
                  Kelola & sinkronisasi data pendaftar
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onBackToForm}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:self-auto cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali ke Formulir</span>
            </button>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-6">
            {errorMsg && (
              <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
            )}

            {!adminUserEmail ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-5 py-10 text-center sm:px-6 sm:py-14">
                <FileSpreadsheet className="h-11 w-11 text-[#166db3]" />
                <h2 className="mt-4 font-display text-lg font-bold text-slate-900">
                  Masuk dengan Akun Google
                </h2>
                <p className="mt-1.5 max-w-md text-sm text-slate-600">
                  Akses dibatasi hanya untuk email{' '}
                  <strong className="text-slate-900">Admin</strong> atau email
                  yang telah ditambahkan oleh admin.
                </p>

                <button
                  type="button"
                  disabled={isLoggingIn || isLoadingSession}
                  onClick={handleGoogleLogin}
                  className="gsi-material-button mt-6"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isLoggingIn || isLoadingSession ? 'Menghubungkan...' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>
              </div>
            ) : (
              <div>
                {/* Signed-in Bar */}
                <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 text-sm">
                    <span className="text-slate-500">Masuk sebagai: </span>
                    <span className="break-all font-display font-semibold text-slate-900">
                      {adminUserEmail}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex min-h-[38px] items-center gap-1.5 self-start rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Keluar</span>
                  </button>
                </div>

                {/* Navigation Tabs (Mobile-friendly scrollable strip) */}
                <div className="mt-4 flex gap-2 overflow-x-auto border-b border-slate-200 pb-3">
                  <button
                    type="button"
                    onClick={() => setActiveTab('sheets')}
                    className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === 'sheets'
                        ? 'bg-[#166db3] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Koneksi G-Sheets
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('whatsapp')}
                    className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === 'whatsapp'
                        ? 'bg-[#166db3] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Grup WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('data')}
                    className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                      activeTab === 'data'
                        ? 'bg-[#166db3] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Data Pendaftar ({registrations.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('admins')}
                    className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === 'admins'
                        ? 'bg-[#166db3] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Administrator
                  </button>
                </div>

                {/* Tab 1: Google Sheets Setup */}
                {activeTab === 'sheets' && (
                  <div className="mt-5 space-y-5 sm:mt-6 sm:space-y-6">
                    {config?.spreadsheetId ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 font-display text-sm font-bold text-emerald-900">
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                              <span>Terhubung ke Google Spreadsheet</span>
                            </p>
                            <p className="mt-1 break-words text-xs text-emerald-800">
                              File: <strong>{config.spreadsheetTitle}</strong> · Tab:{' '}
                              <strong>{config.sheetTabName}</strong>
                            </p>
                          </div>
                          {config.spreadsheetUrl && (
                            <a
                              href={config.spreadsheetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              <span>Buka Google Sheets</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                        Belum ada Google Spreadsheet yang terhubung. Buat spreadsheet baru atau
                        tempel tautan spreadsheet yang sudah ada di bawah ini.
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2">
                      <div className="rounded-xl border border-slate-200 p-4 sm:p-5">
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          Opsi 1: Buat Spreadsheet Baru
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          Otomatis membuat file Google Sheets baru di Google Drive Anda.
                        </p>
                        <button
                          type="button"
                          disabled={isWorking}
                          onClick={handleCreateNewSheet}
                          className="mt-4 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#166db3] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#135d99] disabled:opacity-50 sm:w-auto cursor-pointer"
                        >
                          <PlusCircle className="h-4 w-4" />
                          <span>Buat Spreadsheet</span>
                        </button>
                      </div>

                      <div className="rounded-xl border border-slate-200 p-4 sm:p-5">
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          Opsi 2: Hubungkan Spreadsheet yang Ada
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          Tempel URL lengkap atau ID Google Spreadsheet milik Anda.
                        </p>
                        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                          <input
                            type="text"
                            placeholder="https://docs.google.com/spreadsheets/d/..."
                            value={existingSheetInput}
                            onChange={(e) => setExistingSheetInput(e.target.value)}
                            className="block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-[#166db3] focus:outline-none sm:text-xs"
                          />
                          <button
                            type="button"
                            disabled={isWorking}
                            onClick={handleConnectExistingSheet}
                            className="min-h-[42px] shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-[#166db3] hover:text-[#166db3] cursor-pointer"
                          >
                            Hubungkan
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Google Drive Target Folder */}
                    <div className="rounded-xl border border-slate-200 p-4 sm:p-5">
                      <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-bold text-slate-900">
                            Folder Penyimpanan Bukti Transfer (Google Drive)
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {config?.driveFolderId ? (
                              <>
                                Tersimpan ke:{' '}
                                <strong className="text-emerald-800">
                                  {config.driveFolderName || `ID: ${config.driveFolderId}`}
                                </strong>
                              </>
                            ) : (
                              'Belum diatur — file saat ini disimpan di folder utama (My Drive).'
                            )}
                          </p>
                        </div>

                        {config?.driveFolderId && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <a
                              href={`https://drive.google.com/drive/folders/${config.driveFolderId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#166db3] hover:text-[#166db3]"
                            >
                              <span>Buka Folder</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              disabled={isWorking}
                              onClick={handleResetDriveFolder}
                              className="min-h-[36px] rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <label
                            htmlFor="newFolderNameInput"
                            className="block text-xs font-semibold text-slate-800"
                          >
                            Buat Folder Baru di Drive
                          </label>
                          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                            <input
                              id="newFolderNameInput"
                              type="text"
                              maxLength={100}
                              placeholder="Tulis nama folder anda"
                              value={newFolderNameInput}
                              onChange={(e) => setNewFolderNameInput(e.target.value)}
                              className="block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-[#166db3] focus:outline-none sm:text-xs"
                            />
                            <button
                              type="button"
                              disabled={isWorking}
                              onClick={handleCreateDriveFolder}
                              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#166db3] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#135d99] disabled:opacity-50 cursor-pointer"
                            >
                              <FolderPlus className="h-3.5 w-3.5" />
                              <span>Buat Folder</span>
                            </button>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="existingFolderInput"
                            className="block text-xs font-semibold text-slate-800"
                          >
                            Pakai Link / ID Folder yang Ada
                          </label>
                          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                            <input
                              id="existingFolderInput"
                              type="text"
                              placeholder="https://drive.google.com/drive/folders/..."
                              value={existingFolderInput}
                              onChange={(e) => setExistingFolderInput(e.target.value)}
                              className="block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-[#166db3] focus:outline-none sm:text-xs"
                            />
                            <button
                              type="button"
                              disabled={isWorking}
                              onClick={handleConnectExistingFolder}
                              className="min-h-[42px] shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-[#166db3] hover:text-[#166db3] cursor-pointer"
                            >
                              Simpan Folder
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Optional Unattended Apps Script Webhook */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div>
                          <h3 className="font-display text-sm font-bold text-slate-900">
                            Otomatisasi (Apps Script)
                          </h3>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                            Pasang skrip ini di menu <strong>Extensions &rarr; Apps Script</strong>{' '}
                            pada G-Sheet agar setiap pendaftar langsung terkirim otomatis.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
                            setCopiedScript(true);
                            setTimeout(() => setCopiedScript(false), 2000);
                          }}
                          className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#166db3] hover:text-[#166db3] sm:self-auto cursor-pointer"
                        >
                          {copiedScript ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span>Skrip Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Salin Kode</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                        <input
                          type="url"
                          placeholder="https://script.google.com/macros/s/.../exec"
                          value={webhookInput}
                          onChange={(e) => setWebhookInput(e.target.value)}
                          className="block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base focus:border-[#166db3] focus:outline-none sm:text-xs"
                        />
                        <button
                          type="button"
                          disabled={isWorking}
                          onClick={() => handleSaveWebhookAndWa('webhook')}
                          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#166db3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#135d99] cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>Simpan</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tab 2: WhatsApp Group Links */}
                {activeTab === 'whatsapp' && (
                  <div className="mt-5 space-y-5 rounded-xl border border-slate-200 p-4 sm:mt-6 sm:p-5">
                    <div>
                      <label
                        htmlFor="waPutraInput"
                        className="block text-sm font-semibold text-slate-800"
                      >
                        Link Grup WhatsApp Santri Putra (Laki-laki)
                      </label>
                      <input
                        id="waPutraInput"
                        type="url"
                        value={waPutraInput}
                        onChange={(e) => setWaPutraInput(e.target.value)}
                        placeholder="https://chat.whatsapp.com/..."
                        className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base focus:border-[#166db3] focus:outline-none sm:text-sm"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="waPutriInput"
                        className="block text-sm font-semibold text-slate-800"
                      >
                        Link Grup WhatsApp Santri Putri (Perempuan)
                      </label>
                      <input
                        id="waPutriInput"
                        type="url"
                        value={waPutriInput}
                        onChange={(e) => setWaPutriInput(e.target.value)}
                        placeholder="https://chat.whatsapp.com/..."
                        className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base focus:border-[#166db3] focus:outline-none sm:text-sm"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={isWorking}
                      onClick={() => handleSaveWebhookAndWa('whatsapp')}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#166db3] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#135d99] sm:w-auto cursor-pointer"
                    >
                      <Save className="h-4 w-4" />
                      <span>Simpan Tautan Grup WhatsApp</span>
                    </button>
                  </div>
                )}

                {/* Tab 3: Submissions Table / Mobile Cards */}
                {activeTab === 'data' && (
                  <div className="mt-5 sm:mt-6">
                    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs text-slate-600 tabular-nums">
                        Menampilkan <strong>{registrations.length}</strong> data pendaftar ·{' '}
                        <strong>{pendingCount}</strong> menunggu sinkronisasi sheet.
                      </p>

                      <button
                        type="button"
                        disabled={isWorking || pendingCount === 0}
                        onClick={handleSyncAllPendingToSheet}
                        className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#166db3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#135d99] disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Sinkronkan ke Google Sheets ({pendingCount})</span>
                      </button>
                    </div>

                    {registrations.length === 0 ? (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 py-10 text-center text-sm text-slate-500">
                        Belum ada pendaftar yang masuk.
                      </div>
                    ) : (
                      <>
                        {/* Mobile Card List */}
                        <div className="space-y-3 md:hidden">
                          {registrations.map((rec) => (
                            <div
                              key={rec.id}
                              className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-display text-xs font-semibold text-[#166db3] tabular-nums">
                                    {rec.registrationCode}
                                  </p>
                                  <p className="mt-0.5 truncate font-display text-sm font-bold text-slate-900">
                                    {rec.namaLengkap}
                                  </p>
                                </div>
                                {rec.sheetSynced ? (
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                                    <CheckCircle2 className="h-3 w-3" />
                                    <span>Tersinkron</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700">
                                    <AlertCircle className="h-3 w-3" />
                                    <span>Menunggu</span>
                                  </span>
                                )}
                              </div>

                              <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                                <span>Jenjang: {rec.jenjang}</span>
                                <span>Gender: {rec.jenisKelamin}</span>
                              </div>

                              <div className="mt-3.5 flex items-center gap-2 border-t border-slate-100 pt-3">
                                <button
                                  type="button"
                                  onClick={() => void handleViewProofImage(rec)}
                                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#166db3] hover:bg-slate-50 cursor-pointer"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  <span>Unduh Bukti</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRecord(rec)}
                                  aria-label={`Hapus ${rec.namaLengkap}`}
                                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Hapus</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block">
                          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                            <thead className="bg-slate-50 text-slate-700">
                              <tr>
                                <th className="px-4 py-3 font-semibold">Kode</th>
                                <th className="px-4 py-3 font-semibold">Nama Santri</th>
                                <th className="px-4 py-3 font-semibold">Jenjang</th>
                                <th className="px-4 py-3 font-semibold">Gender</th>
                                <th className="px-4 py-3 font-semibold">Status Sheet</th>
                                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 bg-white">
                              {registrations.map((rec) => (
                                <tr key={rec.id} className="hover:bg-slate-50">
                                  <td className="px-4 py-3 font-medium text-slate-900 tabular-nums whitespace-nowrap">
                                    {rec.registrationCode}
                                  </td>
                                  <td className="px-4 py-3 font-semibold text-slate-900">
                                    {rec.namaLengkap}
                                  </td>
                                  <td className="px-4 py-3 text-slate-600">{rec.jenjang}</td>
                                  <td className="px-4 py-3 text-slate-600">{rec.jenisKelamin}</td>
                                  <td className="px-4 py-3">
                                    {rec.sheetSynced ? (
                                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        <span>Tersinkron</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                                        <AlertCircle className="h-3.5 w-3.5" />
                                        <span>Menunggu</span>
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => void handleViewProofImage(rec)}
                                        className="font-semibold text-[#166db3] hover:underline cursor-pointer"
                                      >
                                        Unduh Bukti
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteRecord(rec)}
                                        aria-label={`Hapus ${rec.namaLengkap}`}
                                        className="text-red-600 hover:text-red-800 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Tab 4: Email Access Control */}
                {activeTab === 'admins' && config && (
                  <div className="mt-5 space-y-5 sm:mt-6">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                        <ShieldCheck className="h-4 w-4 text-[#166db3]" />
                        <span>Pemilik Utama</span>
                      </p>
                      <p className="mt-1 break-all text-sm font-medium text-slate-700">
                        {config.primaryAdminEmail}
                      </p>
                    </div>

                    {adminUserEmail?.toLowerCase() === config.primaryAdminEmail.toLowerCase() ? (
                      <div className="rounded-xl border border-slate-200 p-4 sm:p-5">
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          Tambah Email Asisten Admin
                        </h3>
                        <p className="mt-1 text-xs text-slate-600">
                          Email yang ditambahkan di bawah ini dapat ikut login untuk mengelola Admin
                          Sheet dan data pendaftar.
                        </p>

                        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                          <input
                            type="email"
                            placeholder="contoh.asisten@gmail.com"
                            value={newHelperEmail}
                            onChange={(e) => setNewHelperEmail(e.target.value)}
                            className="block min-h-[42px] w-full rounded-lg border border-slate-300 px-3.5 py-2 text-base focus:border-[#166db3] focus:outline-none sm:text-sm"
                          />
                          <button
                            type="button"
                            disabled={isWorking}
                            onClick={() => {
                              const candidate = newHelperEmail.trim().toLowerCase();
                              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) {
                                setErrorMsg('Masukkan alamat email Google yang valid.');
                                return;
                              }
                              if (
                                candidate === config.primaryAdminEmail.toLowerCase() ||
                                config.allowedAdminEmails.includes(candidate)
                              ) {
                                setErrorMsg('Email tersebut sudah terdaftar sebagai admin.');
                                return;
                              }
                              setConfirmAction({
                                title: `Tambahkan ${candidate} sebagai Admin?`,
                                description: `Akun Google ${candidate} akan diizinkan login ke Panel Admin Sheet untuk membantu mengelola data pendaftar.`,
                                confirmLabel: 'Tambahkan Email',
                                tone: 'primary',
                                execute: async () => {
                                  const idToken = await getFirebaseIdToken();
                                  if (!idToken) throw new Error('Sesi berakhir.');
                                  const nextList = [...config.allowedAdminEmails, candidate];
                                  const res = await fetch('/api/admin/admins', {
                                    method: 'PUT',
                                    headers: {
                                      'Content-Type': 'application/json',
                                      Authorization: `Bearer ${idToken}`,
                                    },
                                    body: JSON.stringify({ allowedAdminEmails: nextList }),
                                  });
                                  const data = await parseApiJson<{
                                    config?: AdminAppConfig;
                                    error?: string;
                                  }>(res);
                                  if (!res.ok || !data.config) {
                                    throw new Error(data.error || 'Gagal menambahkan email admin.');
                                  }
                                  setConfig(data.config);
                                  setNewHelperEmail('');
                                  setSuccessMsg(`Email ${candidate} berhasil ditambahkan.`);
                                },
                              });
                            }}
                            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#166db3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#135d99] cursor-pointer"
                          >
                            <UserPlus className="h-4 w-4" />
                            <span>Tambah Email</span>
                          </button>
                        </div>

                        <div className="mt-5">
                          <p className="text-xs font-semibold text-slate-700">
                            Daftar Email Tambahan ({config.allowedAdminEmails.length})
                          </p>
                          {config.allowedAdminEmails.length === 0 ? (
                            <p className="mt-2 text-xs text-slate-500">
                              Belum ada email asisten yang ditambahkan. Saat ini hanya{' '}
                              <strong>{config.primaryAdminEmail}</strong> yang dapat login.
                            </p>
                          ) : (
                            <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200">
                              {config.allowedAdminEmails.map((email) => (
                                <li
                                  key={email}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
                                >
                                  <span className="break-all font-medium text-slate-800">
                                    {email}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmAction({
                                        title: `Cabut Akses ${email}?`,
                                        description: `Akun ${email} tidak akan lagi bisa membuka Panel Admin Sheet.`,
                                        confirmLabel: 'Cabut Akses',
                                        tone: 'danger',
                                        execute: async () => {
                                          const idToken = await getFirebaseIdToken();
                                          if (!idToken) throw new Error('Sesi berakhir.');
                                          const nextList = config.allowedAdminEmails.filter(
                                            (item) => item !== email
                                          );
                                          const res = await fetch('/api/admin/admins', {
                                            method: 'PUT',
                                            headers: {
                                              'Content-Type': 'application/json',
                                              Authorization: `Bearer ${idToken}`,
                                            },
                                            body: JSON.stringify({ allowedAdminEmails: nextList }),
                                          });
                                          const data = await parseApiJson<{
                                            config?: AdminAppConfig;
                                            error?: string;
                                          }>(res);
                                          if (!res.ok || !data.config) {
                                            throw new Error(
                                              data.error || 'Gagal mencabut akses email.'
                                            );
                                          }
                                          setConfig(data.config);
                                          setSuccessMsg(`Akses untuk ${email} telah dicabut.`);
                                        },
                                      });
                                    }}
                                    className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Hapus</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-slate-200 p-4 text-xs text-slate-600">
                        Anda masuk sebagai asisten admin. Hanya pemilik utama (
                        <strong>{config.primaryAdminEmail}</strong>) yang dapat menambah atau mencabut
                        akses email admin lainnya.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation Dialog */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
            <h3 className="font-display text-base font-bold text-slate-900">
              {confirmAction.title}
            </h3>
            <p className="mt-2 font-body text-sm leading-relaxed text-slate-600">
              {confirmAction.description}
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
              <button
                type="button"
                disabled={isWorking}
                onClick={() => setConfirmAction(null)}
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isWorking}
                onClick={() => void runConfirmedAction()}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer ${
                  confirmAction.tone === 'danger'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#166db3] hover:bg-[#135d99]'
                }`}
              >
                {isWorking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{confirmAction.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
