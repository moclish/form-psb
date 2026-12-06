import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { RegistrationRecord } from '../types/psb.ts';
import { extractDriveFileId } from '../utils/validation.ts';

const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let redirectCheckPromise: Promise<{
  user: User;
  accessToken: string;
  idToken: string;
} | null> | null = null;

function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function formatFirebaseAuthError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case 'auth/popup-blocked':
      return 'Popup login Google diblokir browser. Izinkan popup untuk situs ini atau buka halaman /admin langsung di tab baru.';
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum proses masuk selesai. Silakan coba lagi.';
    case 'auth/cancelled-popup-request':
      return 'Permintaan login sebelumnya dibatalkan. Klik tombol Sign in with Google sekali saja.';
    case 'auth/unauthorized-domain':
      return `Domain ${window.location.hostname} belum diizinkan pada Firebase Authentication.`;
    case 'auth/network-request-failed':
      return 'Koneksi internet bermasalah saat menghubungi Google. Periksa jaringan Anda lalu coba lagi.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Browser tidak mendukung popup login. Buka halaman /admin melalui Chrome atau Safari.';
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return 'Login Google gagal. Silakan coba lagi.';
  }
}

export const SHEET_HEADERS = [
  'Waktu Daftar',
  'Kode Pendaftaran',
  'Jenjang Pendaftaran',
  'Nama Lengkap',
  'Jenis Kelamin',
  'Tempat Lahir',
  'Tanggal Lahir',
  'Yatim / Tidak',
  'Alamat Domisili',
  'Sekolah Asal',
  'Alamat Sekolah Asal',
  'Jumlah Hafalan (Juz)',
  'Juz yang Dihafal',
  'Tinggi Badan (cm)',
  'Berat Badan (kg)',
  'Hobi',
  'Cita-cita',
  'Nama Ayah / Wali',
  'No. HP Ayah / Wali',
  'Nama Ibu',
  'No. HP Ibu',
  'Sumber Info PSB',
  'Bukti Transfer',
];

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const checkRedirectSignInResult = async (): Promise<{
  user: User;
  accessToken: string;
  idToken: string;
} | null> => {
  if (!redirectCheckPromise) {
    redirectCheckPromise = (async () => {
      try {
        const result = await getRedirectResult(auth);
        if (!result) return null;
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (!credential?.accessToken) {
          throw new Error(
            'Token akses Google Sheets tidak ditemukan setelah kembali dari login. Silakan masuk ulang.'
          );
        }
        cachedAccessToken = credential.accessToken;
        const idToken = await result.user.getIdToken();
        return {
          user: result.user,
          accessToken: cachedAccessToken,
          idToken,
        };
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      }
    })();
  }
  return redirectCheckPromise;
};

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string;
  idToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Token akses Google Sheets tidak ditemukan.');
    }
    cachedAccessToken = credential.accessToken;
    const idToken = await result.user.getIdToken();
    return {
      user: result.user,
      accessToken: cachedAccessToken,
      idToken,
    };
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment') &&
      !isInIframe()
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const getFirebaseIdToken = async (): Promise<string | null> => {
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
};

export const getCurrentGoogleUser = (): User | null => {
  return auth.currentUser;
};

export const logoutGoogle = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
  redirectCheckPromise = null;
};

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) {
    return match[1];
  }
  return trimmed;
}

export function extractDriveFolderId(input: string): string {
  const trimmed = input.trim();
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) {
    return folderMatch[1];
  }
  const idQueryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idQueryMatch?.[1]) {
    return idQueryMatch[1];
  }
  return trimmed;
}

function escapeSheetCell(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

function escapePhoneCell(phone: string): string {
  const cleaned = phone.trim();
  if (!cleaned) return '';
  return `'${cleaned}`;
}

export async function createPsbSpreadsheet(
  accessToken: string,
  title = 'Data Pendaftaran Santri Baru (PSB)'
): Promise<{
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheetTabName: string;
}> {
  const tabName = 'Pendaftar PSB';
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [
        {
          properties: {
            title: tabName,
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Gagal membuat Google Spreadsheet: ${errText}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties: { title: string };
    sheets: Array<{ properties: { sheetId: number; title: string } }>;
  };

  const sheetId = created.sheets[0]?.properties.sheetId ?? 0;

  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values/${encodeURIComponent(
      `'${tabName}'!A1`
    )}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [SHEET_HEADERS],
      }),
    }
  );

  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: 0,
                endRowIndex: 1,
                startColumnIndex: 0,
                endColumnIndex: SHEET_HEADERS.length,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.086, green: 0.427, blue: 0.702 },
                  textFormat: {
                    foregroundColor: { red: 1, green: 1, blue: 1 },
                    bold: true,
                    fontSize: 10,
                  },
                  horizontalAlignment: 'LEFT',
                  verticalAlignment: 'MIDDLE',
                },
              },
              fields:
                'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)',
            },
          },
        ],
      }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties.title,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTabName: tabName,
  };
}

export async function inspectAndPrepareSpreadsheet(
  accessToken: string,
  spreadsheetIdOrUrl: string
): Promise<{
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheetTabName: string;
}> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOrUrl);
  if (!spreadsheetId || !/^[a-zA-Z0-9-_]{15,}$/.test(spreadsheetId)) {
    throw new Error('ID atau URL Google Spreadsheet tidak valid.');
  }

  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!metaRes.ok) {
    throw new Error(
      'Tidak dapat mengakses spreadsheet tersebut. Pastikan Anda memiliki akses edit dan ID benar.'
    );
  }

  const meta = (await metaRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties: { title: string };
    sheets: Array<{ properties: { title: string } }>;
  };

  const firstTab = meta.sheets[0]?.properties.title;
  if (!firstTab) {
    throw new Error('Spreadsheet tidak memiliki tab sheet.');
  }

  const headerRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `'${firstTab}'!A1:X1`
    )}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (headerRes.ok) {
    const headerData = (await headerRes.json()) as { values?: string[][] };
    if (!headerData.values || headerData.values.length === 0 || headerData.values[0].length === 0) {
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
          `'${firstTab}'!A1`
        )}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            values: [SHEET_HEADERS],
          }),
        }
      );
    }
  }

  return {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetTitle: meta.properties.title,
    spreadsheetUrl: meta.spreadsheetUrl,
    sheetTabName: firstTab,
  };
}

export async function createDriveFolder(
  accessToken: string,
  folderName = 'Bukti Transfer PSB Al-Furqan'
): Promise<{ driveFolderId: string; driveFolderName: string }> {
  const cleanName = folderName.trim() || 'Bukti Transfer PSB Al-Furqan';
  const res = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: cleanName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal membuat folder Google Drive: ${errText}`);
  }

  const created = (await res.json()) as { id: string; name: string };
  return {
    driveFolderId: created.id,
    driveFolderName: created.name || cleanName,
  };
}

export async function inspectDriveFolder(
  accessToken: string,
  folderIdOrUrl: string
): Promise<{ driveFolderId: string; driveFolderName: string }> {
  const folderId = extractDriveFolderId(folderIdOrUrl);
  if (!folderId || !/^[a-zA-Z0-9_-]{10,120}$/.test(folderId)) {
    throw new Error('URL atau ID Folder Google Drive tidak valid.');
  }

  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        folderId
      )}?fields=id,name,mimeType`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (res.ok) {
      const meta = (await res.json()) as { id: string; name?: string; mimeType?: string };
      if (meta.mimeType && meta.mimeType !== 'application/vnd.google-apps.folder') {
        throw new Error('Tautan tersebut bukan folder Google Drive.');
      }
      return {
        driveFolderId: meta.id,
        driveFolderName: meta.name || '',
      };
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'Tautan tersebut bukan folder Google Drive.') {
      throw err;
    }
  }

  return {
    driveFolderId: folderId,
    driveFolderName: '',
  };
}

export async function uploadProofToDrive(
  accessToken: string,
  fileBlob: Blob,
  fileName: string,
  mimeType: string,
  driveFolderId?: string
): Promise<string> {
  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: fileName,
    mimeType,
  };
  if (driveFolderId && /^[a-zA-Z0-9_-]{10,120}$/.test(driveFolderId)) {
    metadata.parents = [driveFolderId];
  }

  const boundary = `psb_boundary_${Date.now()}`;
  const metadataPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`;
  const closingPart = `\r\n--${boundary}--`;

  const bodyBlob = new Blob([metadataPart, fileBlob, closingPart]);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: bodyBlob,
    }
  );

  if (!uploadRes.ok) {
    throw new Error('Gagal mengunggah bukti transfer ke Google Drive.');
  }

  const uploaded = (await uploadRes.json()) as { id: string; webViewLink?: string };
  return uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`;
}

export async function appendRecordToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  record: RegistrationRecord,
  driveFileUrl?: string
): Promise<string> {
  const formattedDate = new Date(record.submittedAt).toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const rowValues = [
    formattedDate,
    escapeSheetCell(record.registrationCode),
    escapeSheetCell(record.jenjang),
    escapeSheetCell(record.namaLengkap),
    escapeSheetCell(record.jenisKelamin),
    escapeSheetCell(record.tempatLahir),
    escapeSheetCell(record.tanggalLahir),
    escapeSheetCell(record.statusYatim),
    escapeSheetCell(record.alamatDomisili),
    escapeSheetCell(record.sekolahAsal),
    escapeSheetCell(record.alamatSekolahAsal),
    escapeSheetCell(record.jumlahHafalan),
    escapeSheetCell(record.juzDihafal),
    escapeSheetCell(record.tinggiBadan),
    escapeSheetCell(record.beratBadan),
    escapeSheetCell(record.hobi),
    escapeSheetCell(record.citaCita),
    escapeSheetCell(record.namaAyahWali),
    escapePhoneCell(record.noHpAyahWali),
    escapeSheetCell(record.namaIbu),
    escapePhoneCell(record.noHpIbu),
    escapeSheetCell(record.sumberInfo),
    escapeSheetCell(record.buktiTransferName),
    driveFileUrl || record.driveFileUrl || 'Tersimpan di server portal',
  ];

  const range = `'${tabName}'!A1`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [rowValues],
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal mengirim baris ke Google Sheets: ${errText}`);
  }

  const result = (await res.json()) as {
    updates?: { updatedRange?: string };
  };
  return result.updates?.updatedRange || tabName;
}

export async function deleteRegistrationFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  preferredTabName: string,
  registrationCode: string
): Promise<{ deletedRows: number; extractedDriveUrls: string[] }> {
  if (!spreadsheetId || !registrationCode) {
    return { deletedRows: 0, extractedDriveUrls: [] };
  }

  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=sheets.properties(sheetId,title)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (metaRes.status === 401) {
    throw new Error(
      'Sesi izin Google Sheets telah habis. Silakan klik Keluar lalu masuk ulang dengan Google sebelum menghapus data.'
    );
  }
  if (!metaRes.ok) {
    const errText = await metaRes.text();
    throw new Error(`Gagal mengakses Google Spreadsheet: ${errText}`);
  }

  const meta = (await metaRes.json()) as {
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  };

  const targetSheet =
    meta.sheets?.find((s) => s.properties?.title === preferredTabName)?.properties ||
    meta.sheets?.[0]?.properties;

  if (targetSheet?.sheetId === undefined || !targetSheet.title) {
    return { deletedRows: 0, extractedDriveUrls: [] };
  }

  const valuesRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`'${targetSheet.title}'!A:Z`)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (valuesRes.status === 401) {
    throw new Error(
      'Sesi izin Google Sheets telah habis. Silakan klik Keluar lalu masuk ulang dengan Google sebelum menghapus data.'
    );
  }
  if (!valuesRes.ok) {
    const errText = await valuesRes.text();
    throw new Error(`Gagal membaca baris Google Sheets: ${errText}`);
  }

  const valuesData = (await valuesRes.json()) as { values?: string[][] };
  const rows = valuesData.values || [];
  const targetCode = registrationCode.trim();
  const matchedRowIndices: number[] = [];
  const extractedDriveUrls: string[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;
    if (String(row[1] ?? '').trim() === targetCode) {
      matchedRowIndices.push(i);
      for (const cell of row) {
        const cellStr = String(cell ?? '').trim();
        if (cellStr.includes('drive.google.com') && extractDriveFileId(cellStr)) {
          extractedDriveUrls.push(cellStr);
        }
      }
    }
  }

  if (matchedRowIndices.length === 0) {
    return { deletedRows: 0, extractedDriveUrls };
  }

  const requests = matchedRowIndices
    .slice()
    .sort((a, b) => b - a)
    .map((rowIndex) => ({
      deleteDimension: {
        range: {
          sheetId: targetSheet.sheetId,
          dimension: 'ROWS',
          startIndex: rowIndex,
          endIndex: rowIndex + 1,
        },
      },
    }));

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    }
  );

  if (!batchRes.ok) {
    const errText = await batchRes.text();
    throw new Error(`Gagal menghapus baris di Google Sheets: ${errText}`);
  }

  return {
    deletedRows: matchedRowIndices.length,
    extractedDriveUrls,
  };
}

export async function findDriveFileIdsByName(
  accessToken: string,
  fileName: string,
  driveFolderId?: string
): Promise<string[]> {
  const cleanName = fileName.trim();
  if (!cleanName) return [];
  const escapedName = cleanName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const qParts = [`name = '${escapedName}'`, 'trashed = false'];
  if (driveFolderId && /^[a-zA-Z0-9_-]{10,120}$/.test(driveFolderId)) {
    qParts.push(`'${driveFolderId}' in parents`);
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      qParts.join(' and ')
    )}&fields=files(id,name)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) return [];
  const data = (await res.json()) as { files?: Array<{ id?: string }> };
  return (data.files || []).map((f) => f.id).filter((id): id is string => Boolean(id));
}

export async function deleteProofFromDrive(
  accessToken: string,
  fileIdOrUrl: string
): Promise<{ deleted: boolean; permissionDenied?: boolean }> {
  const fileId = extractDriveFileId(fileIdOrUrl);
  if (!fileId) return { deleted: false };

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (res.status === 204 || res.ok) {
    return { deleted: true };
  }
  if (res.status === 401) {
    throw new Error(
      'Sesi izin Google Drive telah habis. Silakan klik Keluar lalu masuk ulang dengan Google.'
    );
  }
  if (res.status === 403 || res.status === 404) {
    return { deleted: false, permissionDenied: true };
  }
  return { deleted: false };
}
