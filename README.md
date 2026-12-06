# Portal Pendaftaran Santri Baru

Aplikasi web pendaftaran santri baru yang dirancang responsif, aman, dan terintegrasi langsung dengan Google Sheets, Google Drive, dan grup WhatsApp calon wali santri.

## Fitur Utama

- **Formulir Pendaftaran** — Pengisian data calon santri secara terstruktur dengan validasi lengkap, pemilih tanggal lahir interaktif, serta unggah dan optimasi otomatis foto bukti transfer.
- **Halaman Konfirmasi Pendaftaran** — Menampilkan ringkasan data pendaftar (nama lengkap, kode pendaftaran, jenjang, jenis kelamin) beserta tautan langsung ke grup WhatsApp khusus Putra atau Putri.
- **Panel Admin** — Halaman pengelolaan khusus admin untuk:
  - Menghubungkan atau membuat Google Spreadsheet dan folder Google Drive bukti transfer.
  - Mengatur tautan Apps Script Webhook untuk sinkronisasi otomatis dari perangkat mana pun.
  - Mengelola tautan grup WhatsApp Putra dan Putri.
  - Memantau, mengunduh bukti transfer, menyinkronkan, dan menghapus data pendaftar secara tersinkronisasi antara portal, Google Sheets, dan Google Drive.
  - Mengelola daftar email asisten admin yang diizinkan mengakses panel.

## Teknologi

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS
- **Backend Development:** Express
- **Backend Produksi:** PHP + konfigurasi Apache/LiteSpeed
- **Autentikasi & Integrasi:** Firebase Authentication, Google Sheets API, Google Drive API, Google Apps Script Webhook
