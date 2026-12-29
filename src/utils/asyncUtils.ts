// PENERAPAN ASYNCHRONOUS UTILS - MODUL 3
// PROMISE, RESOLVE, REJECT, THEN, ASYNC, AWAIT

// 1. Membuat Promise sendiri
export const cekKoneksiAPI = (): Promise<string> => {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      const berhasil = true;

      if (berhasil) {
        resolve("Koneksi API berhasil!");
      } else {
        reject(new Error("Koneksi API gagal!"));
      }
    }, 1000);
  });
};

// 2. Menggunakan Promise.resolve()
export const contohResolve = (): Promise<string> => {
  return Promise.resolve("Promise berhasil diselesaikan!");
};

// 3. Menggunakan Promise.reject()
export const contohReject = (): Promise<string> => {
  return Promise.reject(new Error("Promise mengalami kegagalan!"));
};

// 4. Menggunakan .then() dan .catch()
export const ujiPromiseThen = (): void => {
  cekKoneksiAPI()
    .then((hasil) => {
      console.log("Hasil .then():", hasil);
    })
    .catch((error: Error) => {
      console.error("Hasil .catch():", error.message);
    });
};

// 5. Menggunakan async dan await
export const ujiAsyncAwait = async (): Promise<void> => {
  try {
    const hasil = await cekKoneksiAPI();

    console.log("Hasil async/await:", hasil);
  } catch (error) {
    console.error("Terjadi kesalahan:", error);
  }
};

// 6. Pemeriksaan kesiapan layanan rute eksternal dengan Promise.resolve / Promise.reject / .then()
export const verifyRouteServiceAvailability = (): Promise<string> => {
  const endpoint =
    "https://router.project-osrm.org/route/v1/driving/112.6308,-7.9826;112.6145,-7.9525?overview=false";

  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Timeout memeriksa layanan rute OSRM"));
    }, 3500);

    fetch(endpoint)
      .then((res) => {
        clearTimeout(timer);
        if (res.ok) {
          return Promise.resolve("Layanan Peta & Rute Aktif");
        }
        return Promise.reject(new Error(`HTTP ${res.status}`));
      })
      .then((msg) => resolve(msg))
      .catch((err) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error("Gagal cek rute"));
      });
  });
};
