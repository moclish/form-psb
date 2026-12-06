export async function parseApiJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text.trim()) {
    return {} as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    if (res.status === 413) {
      throw new Error(
        'Ukuran berkas terlalu besar untuk server. Gunakan gambar bukti transfer di bawah 2 MB.'
      );
    }
    throw new Error(
      res.ok
        ? 'Respons server tidak valid. Silakan muat ulang halaman.'
        : `Server mengembalikan status ${res.status}. Silakan coba beberapa saat lagi.`
    );
  }
}
