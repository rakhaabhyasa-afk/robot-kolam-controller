# Robot Kolam Controller — Bahan Praktikum

Halaman web statis (HTML + CSS + JS polos, **tanpa framework/build step**) untuk
mengendalikan Mobile Robot ESP32 lewat broker MQTT, lewat internet. Dipakai pada
praktikum mata kuliah Pengantar Robotika, modul *"Deploy Halaman Web Controller
ke Server & Menghubungkan MQTT Broker ke IoT Device"*.

Halaman ini **tidak menghubungi server mana pun** selain broker MQTT yang kamu
isi sendiri di form koneksi — tidak ada backend, tidak ada API key yang
di-hardcode. Library client MQTT (`mqtt.js`) dimuat langsung dari CDN
(`unpkg.com`) lewat tag `<script>` di `index.html`.

## Tema tampilan

Tema alam: kolam di siang hari dengan bebek, katak, ikan, capung, teratai, dan
rumput air. Semua gambar latar dibuat dengan SVG + CSS (tidak ada file gambar
tambahan). Tombol arah berbentuk daun teratai dan tombol Stop berbentuk bunga.
Font `Fredoka` dan `Nunito` dimuat dari Google Fonts; jika gagal dimuat, browser
memakai font bawaan.

## Struktur file

```
praktikum-controller-web/
├── index.html   # struktur halaman (form koneksi, D-pad kendali, log)
├── style.css    # tampilan dan animasi tema kolam
├── app.js       # logika koneksi MQTT + kirim/terima perintah
└── README.md
```

## Protokol yang dipakai (harus sama persis dengan firmware ESP32)

| Hal | Nilai |
| --- | --- |
| Topic perintah | `mf/<deviceId>/cmd` |
| Topic status | `mf/<deviceId>/status` |
| Payload perintah | `{"cmd":"move","dir":"F\|B\|L\|R\|S","speed":0-255}` |
| Port broker dari browser | WebSocket + TLS, contoh `8084` |

`<deviceId>` diisi sendiri di form — harus **sama persis** dengan `DEVICE_ID`
yang diisi di firmware ESP32 (lihat `esp32-firmware/mobile_robot_controller/`).

## Langkah menjalankan praktikum (ringkasan)

Langkah detail ada di modul "Deploy Halaman Web Controller ke Server &
Menghubungkan MQTT Broker ke IoT Device" pada menu Materi Pembelajaran. Secara
ringkas:

1. **Buat akun & repository GitHub**, lalu push folder ini (4 file: `index.html`,
   `style.css`, `app.js`, `README.md`) ke repository tersebut.
2. **Buat akun Vercel**, hubungkan ke repository GitHub itu lewat
   "Continue with GitHub", lalu `Add New... -> Project` dan pilih repository-nya.
   Vercel akan otomatis mendeteksi ini sebagai situs statis — tidak perlu
   pengaturan build apa pun. Klik **Deploy**.
3. **Buat akun & deployment broker di EMQX Cloud** (`cloud-intl.emqx.com`),
   catat host, lalu buat kredensial (username/password) di
   **Access Control → Authentication**.
4. Buka URL produksi Vercel kamu (`https://<nama-project>.vercel.app`), isi
   form koneksi dengan host/port/username/password dari EMQX Cloud dan Device
   ID yang sama dengan firmware, lalu klik **Hubungkan**.
5. Pastikan firmware ESP32 sudah diisi host, port TLS native (`8883`), dan
   kredensial yang **sama persis**, lalu upload dan nyalakan robotnya.
6. Tekan & tahan tombol arah di halaman web untuk menggerakkan robot.

## Menguji di komputer sendiri sebelum deploy

Tidak perlu server apa pun — cukup buka `index.html` langsung di browser
(klik dua kali, atau lewat ekstensi "Live Server" di editor). Karena broker
diakses lewat `wss://` (WebSocket + TLS) dari domain broker itu sendiri, tidak
ada masalah CORS atau mixed-content, baik dibuka dari `file://` lokal maupun
dari domain Vercel.

## Keamanan

- Kredensial broker diketik **langsung di form oleh pengguna**, tidak pernah
  ditulis di kode yang di-commit.
- Checkbox "Ingat data ini di browser ini" menyimpan isian ke
  `localStorage` murni di sisi browser — **jangan dicentang** di komputer lab
  bersama/publik.
- Tetap gunakan port TLS (`wss://`), bukan koneksi polos — broker MQTT cloud
  modern (termasuk EMQX Cloud) umumnya tidak mengizinkan koneksi tanpa
  enkripsi maupun tanpa kredensial.
