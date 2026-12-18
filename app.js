
const KEY_PRODUK = "enggal_jaya_produk";
const KEY_RIWAYAT = "enggal_jaya_riwayat";

let produkList = JSON.parse(localStorage.getItem(KEY_PRODUK)) || [];
let keranjang = [];
let riwayat = JSON.parse(localStorage.getItem(KEY_RIWAYAT)) || [];

// FORMAT RUPIAH
function rupiah(n) {
  return "Rp" + Number(n || 0).toLocaleString("id-ID");
}

// SIMPAN DATA
function simpanProduk() {
  localStorage.setItem(KEY_PRODUK, JSON.stringify(produkList));
}

function simpanRiwayat() {
  localStorage.setItem(KEY_RIWAYAT, JSON.stringify(riwayat));
}

// TAMBAH PRODUK
function tambahProduk() {
  const nama = document.getElementById("namaProduk").value.trim();
  const harga = Number(document.getElementById("hargaProduk").value);
  const file = document.getElementById("fotoProduk").files[0];

  if (!nama || harga <= 0) {
    alert("Isi nama dan harga produk!");
    return;
  }

  const simpan = foto => {
    produkList.push({
      id: Date.now(),
      nama,
      harga,
      foto: foto || ""
    });

    simpanProduk();
    renderProduk();

    document.getElementById("namaProduk").value = "";
    document.getElementById("hargaProduk").value = "";
    document.getElementById("fotoProduk").value = "";
  };

  if (file) {
    const reader = new FileReader();
    reader.onload = e => simpan(e.target.result);
    reader.readAsDataURL(file);
  } else {
    simpan("");
  }
}

// TAMPIL PRODUK
function renderProduk() {
  const area = document.getElementById("daftarKasir");
  if (!area) return;

  const cari = (document.getElementById("cari")?.value || "").toLowerCase();
  area.innerHTML = "";

  produkList
    .filter(p => p.nama.toLowerCase().includes(cari))
    .forEach(p => {
      area.innerHTML += `
        <div class="produk">
          ${p.foto
            ? `<img src="${p.foto}" alt="Foto produk">`
            : `<div class="tanpa-foto">📦</div>`}
          <h4>${p.nama}</h4>
          <p>${rupiah(p.harga)}</p>
          <button onclick="tambahKeranjang(${p.id})">Tambah</button>
          <button onclick="hapusProduk(${p.id})">Hapus</button>
        </div>`;
    });
}

// HAPUS PRODUK
function hapusProduk(id) {
  if (!confirm("Hapus produk ini?")) return;
  produkList = produkList.filter(p => p.id !== id);
  simpanProduk();
  renderProduk();
}

// KERANJANG
function tambahKeranjang(id) {
  const p = produkList.find(x => x.id === id);
  if (!p) return;

  const item = keranjang.find(x => x.id === id);

  if (item) item.jumlah++;
  else keranjang.push({...p, jumlah: 1});

  renderKeranjang();
}

function ubahJumlah(id, perubahan) {
  const item = keranjang.find(x => x.id === id);
  if (!item) return;

  item.jumlah += perubahan;

  if (item.jumlah <= 0) {
    keranjang = keranjang.filter(x => x.id !== id);
  }

  renderKeranjang();
}

function hitungTotal() {
  return keranjang.reduce(
    (total, p) => total + p.harga * p.jumlah, 0
  );
}

// TAMPIL KERANJANG
function renderKeranjang() {
  const area = document.getElementById("keranjang");
  if (!area) return;

  area.innerHTML = "";

  keranjang.forEach(p => {
    area.innerHTML += `
      <div class="item-keranjang">
        <b>${p.nama}</b>
        <p>${rupiah(p.harga)} x ${p.jumlah}</p>
        <button onclick="ubahJumlah(${p.id},-1)">−</button>
        <button onclick="ubahJumlah(${p.id},1)">+</button>
        <p>${rupiah(p.harga * p.jumlah)}</p>
      </div>`;
  });

  document.getElementById("total").textContent = rupiah(hitungTotal());
  hitungKembalian();
}

// PEMBAYARAN
function hitungKembalian() {
  const bayar = Number(document.getElementById("bayar")?.value || 0);
  const kembali = bayar - hitungTotal();

  const area = document.getElementById("kembalian");
  if (area) area.textContent = rupiah(Math.max(0, kembali));
}

// STRUK THERMAL
function buatStruk(data) {
  let s = "\x1B\x40";
  s += "\x1B\x61\x01";
  s += "\x1B\x45\x01";
  s += "ENGGAL JAYA\n";
  s += "\x1B\x45\x00";
  s += "STRUK PEMBELIAN\n";
  s += "--------------------------------\n";
  s += "\x1B\x61\x00";
  s += "No: " + data.nomor + "\n";
  s += data.tanggal + "\n";
  s += "--------------------------------\n";

  data.items.forEach(p => {
    s += p.nama + "\n";
    s += p.jumlah + " x " + rupiah(p.harga) + "\n";
    s += "   " + rupiah(p.jumlah * p.harga) + "\n";
  });

  s += "--------------------------------\n";
  s += "\x1B\x45\x01";
  s += "TOTAL: " + rupiah(data.total) + "\n";
  s += "\x1B\x45\x00";
  s += "BAYAR: " + rupiah(data.bayar) + "\n";
  s += "KEMBALI: " + rupiah(data.kembali) + "\n";
  s += "--------------------------------\n";
  s += "\x1B\x61\x01";
  s += "Terima kasih\n";
  s += "Selamat berbelanja\n\n\n";
  s += "\x1D\x56\x00";
  return s;
}

function cetakStruk(data) {
  try {
    const encoded = btoa(
      unescape(encodeURIComponent(buatStruk(data)))
    );
    window.location.href = "rawbt:base64," + encoded;
  } catch (e) {
    alert("Gagal menyiapkan struk: " + e.message);
  }
}

// CHECKOUT BERHASIL
function checkout() {
  if (keranjang.length === 0) {
    alert("Keranjang masih kosong!");
    return;
  }

  const total = hitungTotal();
  const bayar = Number(document.getElementById("bayar").value);

  if (bayar < total) {
    alert("Uang pembayaran kurang!");
    return;
  }

  const data = {
    nomor: "EJ-" + Date.now(),
    tanggal: new Date().toLocaleString("id-ID"),
    items: keranjang.map(p => ({...p})),
    total,
    bayar,
    kembali: bayar - total
  };

  riwayat.unshift(data);
  simpanRiwayat();

  // KOSONGKAN KERANJANG
  keranjang = [];
  document.getElementById("bayar").value = "";

  renderKeranjang();
  renderRiwayat();

  // TAMPILKAN DETAIL TRANSAKSI
  tampilkanCheckoutBerhasil(data);
}

// HALAMAN DETAIL TRANSAKSI
function tampilkanCheckoutBerhasil(data) {
  let isi = `
    <div class="checkout-sukses">
      <h2>✅ TRANSAKSI BERHASIL</h2>
      <h3>ENGGAL JAYA</h3>
      <p>No: ${data.nomor}</p>
      <p>${data.tanggal}</p>
      <hr>
      <h3>RINCIAN BELANJA</h3>`;

  data.items.forEach(p => {
    isi += `
      <p>${p.nama}<br>
      ${p.jumlah} x ${rupiah(p.harga)}
      = ${rupiah(p.jumlah * p.harga)}</p>`;
  });

  isi += `
      <hr>
      <h3>TOTAL: ${rupiah(data.total)}</h3>
      <p>Bayar: ${rupiah(data.bayar)}</p>
      <h2>KEMBALIAN: ${rupiah(data.kembali)}</h2>
      <button onclick="cetakStrukUlang('${data.nomor}')">
        🖨️ CETAK STRUK
      </button>
      <button onclick="tutupCheckout()">
        TRANSAKSI BARU
      </button>
    </div>`;

  let modal = document.getElementById("checkoutBerhasil");

  if (!modal) {
    modal = document.createElement("div");
    modal.id = "checkoutBerhasil";
    document.body.appendChild(modal);
  }

  modal.innerHTML = isi;
  modal.style.display = "block";
}

// TUTUP DETAIL
function tutupCheckout() {
  document.getElementById("checkoutBerhasil").style.display = "none";
}

// CETAK ULANG
function cetakStrukUlang(nomor) {
  const data = riwayat.find(x => x.nomor === nomor);
  if (data) cetakStruk(data);
}

// RIWAYAT
function renderRiwayat() {
  const area = document.getElementById("riwayat");
  if (!area) return;

  area.innerHTML = "";

  riwayat.forEach(data => {
    area.innerHTML += `
      <div class="riwayat-item">
        <b>${data.nomor}</b>
        <p>${data.tanggal}</p>
        <p>Total: ${rupiah(data.total)}</p>
        <button onclick="cetakStrukUlang('${data.nomor}')">
          Cetak Ulang
        </button>
      </div>`;
  });
}

// JALANKAN APLIKASI
document.addEventListener("DOMContentLoaded", function() {
  renderProduk();
  renderKeranjang();
  renderRiwayat();
});
