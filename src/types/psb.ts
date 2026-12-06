export const JENJANG_OPTIONS = [
  'SMP / MTs',
  'SMA / MA',
  'Program Tahfidz',
] as const;

export const JENIS_KELAMIN_OPTIONS = ['Laki-laki', 'Perempuan'] as const;

export const YATIM_OPTIONS = [
  'Tidak Yatim',
  'Yatim',
  'Piatu',
  'Yatim Piatu',
] as const;

export const INFO_PSB_OPTIONS = [
  'Instagram',
  'Facebook',
  'WhatsApp / Broadcast',
  'Website Resmi',
  'Spanduk / Baliho',
  'Rekomendasi Keluarga / Wali Santri',
  'Kegiatan / Kajian',
  'Lainnya',
] as const;

export type JenjangOption = (typeof JENJANG_OPTIONS)[number];
export type JenisKelaminOption = (typeof JENIS_KELAMIN_OPTIONS)[number];
export type YatimOption = (typeof YATIM_OPTIONS)[number];
export type InfoPsbOption = (typeof INFO_PSB_OPTIONS)[number];

export interface RegistrationFields {
  jenjang: string;
  namaLengkap: string;
  jenisKelamin: string;
  tempatLahir: string;
  tanggalLahir: string;
  statusYatim: string;
  alamatDomisili: string;
  sekolahAsal: string;
  alamatSekolahAsal: string;
  jumlahHafalan: string;
  juzDihafal: string;
  tinggiBadan: string;
  beratBadan: string;
  hobi: string;
  citaCita: string;
  namaAyahWali: string;
  noHpAyahWali: string;
  namaIbu: string;
  noHpIbu: string;
  sumberInfo: string;
}

export interface RegistrationPayload extends RegistrationFields {
  buktiTransferName: string;
  buktiTransferMime: string;
  buktiTransferSize: number;
  buktiTransferBase64: string;
}

export interface RegistrationRecord extends RegistrationFields {
  id: string;
  registrationCode: string;
  submittedAt: string;
  buktiTransferName: string;
  buktiTransferMime: string;
  buktiTransferSize: number;
  buktiTransferUrl: string;
  sheetSynced: boolean;
  sheetRowRange?: string;
  driveFileUrl?: string;
}

export interface SubmissionSuccessData {
  record: RegistrationRecord;
  whatsappGroupUrl: string;
  whatsappGroupLabel: string;
  syncedVia: 'google-sheets-api' | 'apps-script-webhook' | 'server-queue';
}

export interface PublicAppConfig {
  waGroupPutra: string;
  waGroupPutri: string;
  sheetConnected: boolean;
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheetTabName: string;
  driveFolderId: string;
  driveFolderName: string;
  webhookConfigured: boolean;
  hasAdmin: boolean;
}

export interface AdminAppConfig extends PublicAppConfig {
  primaryAdminEmail: string;
  allowedAdminEmails: string[];
  appsScriptWebhookUrl: string;
}
