import { useEffect, useMemo, useState } from "react";
import "./App.css";
import { supabase } from "./supabaseClient";

const STORE_ID = "03384fbd-ed2c-4f84-a61c-cac5c0c3ded0";

const rupiah = (value) =>
  "Rp" + Number(value || 0).toLocaleString("id-ID");

export default function App() {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Semua");
  const [cart, setCart] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCheckout, setShowCheckout] = useState(false);
  const [customerReady, setCustomerReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [successOrder, setSuccessOrder] = useState(null);
  const [paymentProof, setPaymentProof] = useState(null);
  const [paymentSettings, setPaymentSettings] = useState(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [gpsLocation, setGpsLocation] = useState(null);
  const [deliveryQuote, setDeliveryQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");

  const [customer, setCustomer] = useState({
    name: "",
    phone: "",
    deliveryType: "delivery",
    address: "",
    payment: "qris",
    notes: "",
  });

  useEffect(() => {
    async function loadProducts() {
      setLoading(true);
      const { data, error } = await supabase
        .from("products")
        .select("id,name,category,price,stock,image_uri")
        .eq("store_id", STORE_ID)
        .order("created_at", { ascending: false });

      if (error) {
        setError(error.message);
        setProducts([]);
      } else {
        setProducts(data || []);
      }
      setLoading(false);
    }
    loadProducts();
  }, []);


  useEffect(() => {
    async function loadPaymentSettings() {
      const { data, error } = await supabase
        .from("store_payment_settings")
        .select("qris_image_path,bank_name,bank_account_number,bank_account_holder")
        .eq("store_id", STORE_ID)
        .maybeSingle();

      if (error) {
        console.error("Gagal mengambil pengaturan pembayaran:", error.message);
        return;
      }

      let qrisUrl = "";
      if (data?.qris_image_path) {
        const { data: imageData } = supabase.storage
          .from("store-payment-assets")
          .getPublicUrl(data.qris_image_path);
        qrisUrl = imageData?.publicUrl || "";
      }

      setPaymentSettings({
        ...data,
        qris_url: qrisUrl,
      });
    }

    loadPaymentSettings();
  }, []);

  const categories = useMemo(
    () => ["Semua", ...new Set(products.map(p => p.category).filter(Boolean))],
    [products]
  );

  const filteredProducts = useMemo(
    () => products.filter(p =>
      p.name.toLowerCase().includes(search.toLowerCase()) &&
      (category === "Semua" || p.category === category)
    ),
    [products, search, category]
  );

  function addToCart(product) {
    const found = cart.find(item => item.id === product.id);
    const quantity = found?.quantity || 0;

    if (quantity >= Number(product.stock)) {
      alert("Jumlah melebihi stok yang tersedia.");
      return;
    }

    setCart(current => {
      const item = current.find(p => p.id === product.id);
      return item
        ? current.map(p => p.id === product.id
            ? { ...p, quantity: p.quantity + 1 }
            : p)
        : [...current, { ...product, quantity: 1 }];
    });
  }

  function changeQuantity(id, amount) {
    setCart(current =>
      current
        .map(item => item.id === id
          ? { ...item, quantity: item.quantity + amount }
          : item)
        .filter(item => item.quantity > 0)
    );
  }

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cart.reduce(
    (sum, item) => sum + Number(item.price || 0) * item.quantity,
    0
  );


  useEffect(() => {
    if (!customerReady || !cartCount || !customer.address.trim()) {
      setDeliveryQuote(null);
      setQuoteError("");
      setQuoteLoading(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setQuoteLoading(true);
      setQuoteError("");
      setDeliveryQuote(null);

      try {
        const { data, error } = await supabase.functions.invoke(
          "estimate-delivery",
          {
            body: {
              delivery_address: customer.address.trim(),
              latitude: gpsLocation?.latitude ?? null,
              longitude: gpsLocation?.longitude ?? null
            }
          }
        );

        if (error) {
          let message = error.message || "Ongkir gagal dihitung.";
          try {
            const response = await error.context.json();
            if (response?.error) message = response.error;
          } catch {}
          throw new Error(message);
        }

        if (!data?.success || !Number.isFinite(Number(data.delivery_fee))) {
          throw new Error(data?.error || "Estimasi ongkir belum tersedia.");
        }

        if (!cancelled) setDeliveryQuote(data);
      } catch (err) {
        if (!cancelled) {
          setQuoteError(err.message || "Gagal menghitung ongkir.");
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }, 900);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    customerReady,
    customer.address,
    gpsLocation?.latitude,
    gpsLocation?.longitude,
    cartCount
  ]);

  async function useMyLocation() {
    setGpsError("");
    setGpsLocation(null);

    if (!navigator.geolocation) {
      setGpsError("GPS tidak didukung browser ini. Silakan isi alamat manual.");
      return;
    }

    setLocatingGps(true);

    if (navigator.permissions?.query) {
      try {
        const permission = await navigator.permissions.query({
          name: "geolocation"
        });

        if (permission.state === "denied") {
          setGpsError(
            "Akses lokasi diblokir browser. Tekan ikon pengaturan di samping alamat website, lalu ubah Lokasi menjadi Izinkan."
          );
          setLocatingGps(false);
          return;
        }
      } catch (error) {
        console.log("Status izin GPS tidak dapat diperiksa:", error);
      }
    }

    navigator.geolocation.getCurrentPosition(async (position) => {
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      setGpsLocation({ latitude: lat, longitude: lon });

      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1&accept-language=id`
        );
        if (!response.ok) throw new Error("Pencarian alamat gagal.");

        const result = await response.json();
        const a = result.address || {};
        const parts = [
          a.road || a.pedestrian || a.residential || a.footway,
          a.house_number,
          a.suburb || a.neighbourhood || a.village || a.hamlet,
          a.city_district || a.city || a.town || a.county,
          a.state
        ].filter(Boolean);

        const address = parts.length
          ? [...new Set(parts)].join(", ")
          : result.display_name;

        if (!address) throw new Error("Alamat tidak ditemukan.");
        setCustomer(prev => ({ ...prev, address }));
      } catch (error) {
        setCustomer(prev => ({
          ...prev,
          address: `Lokasi GPS: ${lat.toFixed(6)}, ${lon.toFixed(6)}`
        }));
        setGpsError("Koordinat ditemukan, tetapi alamat gagal dimuat. Lengkapi alamat secara manual.");
      } finally {
        setLocatingGps(false);
      }
    }, (error) => {
      const messages = {
        1: "Izin lokasi ditolak. Aktifkan izin lokasi browser.",
        2: "Lokasi tidak tersedia. Periksa GPS HP.",
        3: "GPS terlalu lama merespons. Coba lagi."
      };
      setGpsError(messages[error.code] || "Gagal mendapatkan lokasi GPS.");
      setLocatingGps(false);
    }, {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0
    });
  }

  function saveCustomerProfile(event) {
    event.preventDefault();

    if (!customer.name.trim() || !customer.phone.trim() || !customer.address.trim()) {
      alert("Nama, nomor WhatsApp, dan alamat wajib diisi.");
      return;
    }

    setCustomerReady(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submitOrder(event) {
    event.preventDefault();
    setCheckoutError("");

    if (!customer.name.trim() || !customer.phone.trim()) {
      setCheckoutError("Nama dan nomor HP wajib diisi.");
      return;
    }

    if (!customer.address.trim()) {
      setCheckoutError("Alamat pengiriman wajib diisi.");
      return;
    }

    if (!cart.length) {
      setCheckoutError("Keranjang masih kosong.");
      return;
    }

    const needsProof = ["qris", "bank_transfer"].includes(customer.payment);

    if (needsProof && !paymentProof) {
      setCheckoutError("Unggah foto bukti pembayaran terlebih dahulu.");
      return;
    }

    if (needsProof && !["image/jpeg", "image/png", "image/webp"].includes(paymentProof.type)) {
      setCheckoutError("Format foto harus JPG, PNG, atau WebP.");
      return;
    }

    if (needsProof && paymentProof.size > 4 * 1024 * 1024) {
      setCheckoutError("Ukuran foto maksimal 4 MB.");
      return;
    }

    setSubmitting(true);

    try {
      let proofBase64 = null;
      if (needsProof) {
        proofBase64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = String(reader.result || "");
            const comma = result.indexOf(",");
            if (comma < 0) return reject(new Error("Foto gagal dibaca."));
            resolve(result.slice(comma + 1));
          };
          reader.onerror = () => reject(new Error("Foto gagal dibaca."));
          reader.readAsDataURL(paymentProof);
        });
      }

      const { data, error } = await supabase.functions.invoke(
        "create-public-order",
        {
          body: {
            customer_name: customer.name.trim(),
            customer_phone: customer.phone.trim(),
            delivery_type: "delivery",
            delivery_address: customer.address.trim(),
            latitude: gpsLocation ? gpsLocation.latitude : null,
            longitude: gpsLocation ? gpsLocation.longitude : null,
            payment_method: customer.payment,
            notes: customer.notes.trim(),
            ...(needsProof ? {
              payment_proof_base64: proofBase64,
              payment_proof_mime: paymentProof.type,
            } : {}),
            items: cart.map(item => ({
              product_id: item.id,
              quantity: item.quantity,
            })),
          },
        }
      );

      if (error) {
        let message = error.message || "Pesanan gagal dikirim.";
        try {
          const response = await error.context.json();
          if (response?.error) message = response.error;
        } catch {}
        throw new Error(message);
      }

      if (!data?.success || !data?.order?.order_number) {
        throw new Error(data?.error || "Pesanan belum berhasil dibuat.");
      }

      setSuccessOrder(data.order);
      setPaymentProof(null);
      setCart([]);
      setShowCheckout(false);
      setCustomer({
        name: "",
        phone: "",
        deliveryType: "delivery",
        address: "",
        payment: "qris",
        notes: "",
      });
    } catch (err) {
      setCheckoutError(err.message || "Terjadi kesalahan.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!customerReady) {
    return (
      <div className="app">
        <header className="topbar">
          <div className="brand">
            <div className="brand-logo">EJ</div>
            <div>
              <h1>ENGGAL JAYA</h1>
              <p>Data pelanggan dan pengiriman</p>
            </div>
          </div>
        </header>

        <main>
          <section style={{
            background: "#fff",
            padding: "22px",
            borderRadius: "18px",
            marginTop: "25px",
            border: "1px solid #e5e7eb"
          }}>
            <h2>Selamat datang di ENG​GAL JAYA!</h2>
            <p>Isi data penerima terlebih dahulu sebelum mulai belanja.</p>

            <form onSubmit={saveCustomerProfile}>
              <label style={{ display: "block", marginBottom: "14px", fontWeight: "600" }}>
                Nama lengkap
                <input
                  style={fieldStyle}
                  value={customer.name}
                  onChange={e => setCustomer({ ...customer, name: e.target.value })}
                  placeholder="Nama penerima"
                  maxLength={120}
                  required
                />
              </label>

              <label style={{ display: "block", marginBottom: "14px", fontWeight: "600" }}>
                Nomor WhatsApp
                <input
                  style={fieldStyle}
                  type="tel"
                  value={customer.phone}
                  onChange={e => setCustomer({ ...customer, phone: e.target.value })}
                  placeholder="08xxxxxxxxxx"
                  maxLength={30}
                  required
                />
              </label>

              <button
                type="button"
                onClick={useMyLocation}
                disabled={locatingGps}
                style={{
                  ...fieldStyle,
                  background: "#176b3a",
                  color: "#fff",
                  border: "none",
                  fontWeight: "700",
                  marginBottom: "10px"
                }}
              >
                {locatingGps ? "MENCARI LOKASI GPS..." : "📍 GUNAKAN LOKASI SAYA"}
              </button>

              {gpsError && (
                <p style={{ color: "#c62828", fontSize: "13px" }}>{gpsError}</p>
              )}

              <label style={{ display: "block", marginBottom: "14px", fontWeight: "600" }}>
                Alamat lengkap pengiriman
                <textarea
                  style={{ ...fieldStyle, minHeight: "100px" }}
                  value={customer.address}
                  onChange={e => {
                    setCustomer({ ...customer, address: e.target.value });
                    setGpsLocation(null);
                  }}
                  placeholder="Nama jalan, nomor rumah, RT/RW, desa, kecamatan..."
                  required
                />
              </label>

              <button type="submit" style={{ width: "100%" }}>
                Simpan Data & Mulai Belanja
              </button>
            </form>
          </section>
        </main>

        <footer>
          <strong>ENGGAL JAYA</strong>
          <p>Belanja mudah, kebutuhan terpenuhi.</p>
        </footer>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brand-logo">EJ</div>
          <div>
            <h1>ENGGAL JAYA</h1>
            <p>Belanja mudah, kebutuhan terpenuhi.</p>
          </div>
        </div>
        <button className="cart-button" onClick={() =>
          document.getElementById("keranjang")?.scrollIntoView({ behavior: "smooth" })
        }>
          🛒 <span>{cartCount}</span>
        </button>
      </header>

      <main>
        <section className="hero">
          <div>
            <span className="hero-tag">SELAMAT DATANG</span>
            <h2>Temukan kebutuhanmu di sini.</h2>
            <p>Jelajahi produk ENG​GAL JAYA dengan mudah melalui HP.</p>
            <a href="#produk" className="hero-link">Lihat Produk ↓</a>
          </div>
          <div className="hero-art">🛍️</div>
        </section>

        <section className="search-section">
          <h2>Cari Produk</h2>
          <input
            type="search"
            placeholder="Ketik nama produk..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </section>

        <section id="produk" className="products-section">
          <div className="section-heading">
            <div>
              <h2>Produk Kami</h2>
              <p>Pilih produk yang ingin kamu beli.</p>
            </div>
            <span>{filteredProducts.length} produk</span>
          </div>

          <div className="categories">
            {categories.map(item => (
              <button
                key={item}
                className={category === item ? "category active" : "category"}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>

          {loading && <div className="empty">Sedang memuat produk...</div>}

          {!loading && error && (
            <div className="empty">
              Gagal memuat produk.
              <p>{error}</p>
            </div>
          )}

          {!loading && !error && (
            <div className="product-grid">
              {filteredProducts.map(product => (
                <article className="product-card" key={product.id}>
                  <div className="product-image">
                    {product.image_uri ? (
                      <img
                        src={product.image_uri}
                        alt={product.name}
                        style={{
                          width: "100%",
                          height: "100%",
                          minHeight: "125px",
                          objectFit: "cover",
                        }}
                      />
                    ) : "📦"}
                  </div>
                  <div className="product-info">
                    <span className="product-category">
                      {product.category || "Produk"}
                    </span>
                    <h3>{product.name}</h3>
                    <p className="price">{rupiah(product.price)}</p>
                    <p className="price">Stok: {Number(product.stock || 0)}</p>
                    <button
                      onClick={() => addToCart(product)}
                      disabled={Number(product.stock) <= 0}
                    >
                      {Number(product.stock) <= 0
                        ? "Stok Habis"
                        : "+ Masukkan Keranjang"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {!loading && !error && filteredProducts.length === 0 && (
            <div className="empty">Produk tidak ditemukan.</div>
          )}
        </section>

        <section id="keranjang" className="cart-summary" style={{ display: "block" }}>
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px"
          }}>
            <div>
              <h2>Keranjang Belanja</h2>
              <p>{cartCount} produk dipilih</p>
            </div>
            <strong>{rupiah(cartTotal)}</strong>
          </div>

          {cart.map(item => (
            <div key={item.id} style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "10px 0",
              borderBottom: "1px solid #eee",
              gap: "10px"
            }}>
              <div>
                <strong>{item.name}</strong>
                <p>{item.quantity} × {rupiah(item.price)}</p>
              </div>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <button type="button" onClick={() => changeQuantity(item.id, -1)}>−</button>
                <strong>{item.quantity}</strong>
                <button
                  type="button"
                  onClick={() => addToCart(item)}
                  disabled={item.quantity >= Number(item.stock)}
                >+</button>
              </div>
            </div>
          ))}

          <div style={{
            marginTop: "18px",
            padding: "16px",
            background: "#f0f8f3",
            borderRadius: "12px",
            border: "1px solid #cde5d5"
          }}>
            <h3 style={{ marginTop: 0 }}>Rincian Belanja</h3>

            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "9px" }}>
              <span>Subtotal barang</span>
              <strong>{rupiah(cartTotal)}</strong>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "9px" }}>
              <span>Jarak rute jalan</span>
              <strong>
                {quoteLoading ? "Menghitung..." :
                  deliveryQuote ? `${deliveryQuote.distance_km} km` : "Belum tersedia"}
              </strong>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "9px" }}>
              <span>Ongkos kirim</span>
              <strong>
                {quoteLoading ? "Menghitung..." :
                  deliveryQuote ? rupiah(deliveryQuote.delivery_fee) : "Menunggu estimasi"}
              </strong>
            </div>

            {quoteError && (
              <p style={{
                color: "#b91c1c",
                background: "#fee2e2",
                padding: "10px",
                borderRadius: "8px",
                fontSize: "13px"
              }}>
                {quoteError}
              </p>
            )}

            {!quoteError && !deliveryQuote && !quoteLoading && (
              <p style={{ fontSize: "12px", color: "#666" }}>
                Ongkir akan dihitung setelah alamat pengiriman tersedia.
              </p>
            )}

            <div style={{
              borderTop: "1px solid #cbd5d1",
              paddingTop: "12px",
              marginTop: "12px",
              display: "flex",
              justifyContent: "space-between",
              fontSize: "18px"
            }}>
              <strong>Total</strong>
              <strong>
                {rupiah(cartTotal + (deliveryQuote ? Number(deliveryQuote.delivery_fee) : 0))}
              </strong>
            </div>
            <p style={{ fontSize: "11px", color: "#666", marginBottom: 0 }}>
              Estimasi berdasarkan rute jalan. Ongkir akhir dihitung ulang saat pesanan dikirim.
            </p>
          </div>

          <button
            onClick={() => {
              setCheckoutError("");
              setSuccessOrder(null);
              setShowCheckout(true);
            }}
            disabled={!cart.length || quoteLoading || !deliveryQuote}
            style={{ marginTop: "15px" }}
          >
            Lanjut Checkout
          </button>
        </section>

        {showCheckout && (
          <section style={{
            background: "#fff",
            padding: "20px",
            margin: "20px 0",
            borderRadius: "14px",
            border: "1px solid #e5e7eb"
          }}>
            <h2>Checkout Pesanan</h2>
            <p>Lengkapi data untuk mengirim pesanan.</p>

            <form onSubmit={submitOrder}>
              <div style={{
                padding: "14px",
                marginBottom: "16px",
                background: "#f0f8f3",
                borderRadius: "10px"
              }}>
                <strong>Data Pengiriman</strong>
                <p>{customer.name}</p>
                <p>WhatsApp: {customer.phone}</p>
                <p>Alamat: {customer.address}</p>
                <button
                  type="button"
                  onClick={() => {
                    setShowCheckout(false);
                    setCustomerReady(false);
                  }}
                  style={{ background: "#777" }}
                >
                  Ubah Data Pelanggan
                </button>
              </div>

              <label style={{ display: "block", marginBottom: "14px", fontWeight: "600" }}>
                Metode pembayaran
                <select
                  style={fieldStyle}
                  value={customer.payment}
                  onChange={e => {
                    setCustomer({ ...customer, payment: e.target.value });
                    if (e.target.value === "cash") setPaymentProof(null);
                  }}
                >
                  <option value="qris">QRIS</option>
                  <option value="bank_transfer">Transfer bank</option>
                  <option value="cash">Tunai / Cash</option>
                </select>
              </label>

              {customer.payment === "qris" && (
                <div style={{
                  marginBottom: "16px", padding: "14px",
                  border: "1px solid #e5e7eb", borderRadius: "12px",
                  textAlign: "center", background: "#fff"
                }}>
                  <strong style={{ display: "block", marginBottom: "10px" }}>
                    Scan QRIS untuk membayar
                  </strong>
                  {paymentSettings?.qris_url ? (
                    <img
                      src={paymentSettings.qris_url}
                      alt="QRIS Enggal Jaya"
                      style={{
                        width: "100%", maxWidth: "280px",
                        height: "auto", objectFit: "contain",
                        borderRadius: "8px"
                      }}
                    />
                  ) : (
                    <p style={{ color: "#b91c1c", fontSize: "13px" }}>
                      QRIS belum dikonfigurasi oleh admin toko.
                    </p>
                  )}
                </div>
              )}

              {customer.payment === "bank_transfer" && (
                <div style={{
                  marginBottom: "16px", padding: "14px",
                  border: "1px solid #e5e7eb", borderRadius: "12px",
                  borderRadius: "12px", background: "#fff"
                }}>
                  <strong>Informasi Transfer Bank</strong>
                  {paymentSettings?.bank_name &&
                   paymentSettings?.bank_account_number ? (
                    <div style={{ marginTop: "10px", lineHeight: 1.8 }}>
                      <div>Bank: <strong>{paymentSettings.bank_name}</strong></div>
                      <div>Nomor rekening:</div>
                      <strong style={{
                        fontSize: "20px", letterSpacing: "1px",
                        overflowWrap: "anywhere"
                      }}>
                        {paymentSettings.bank_account_number}
                      </strong>
                      <div>Atas nama: <strong>
                        {paymentSettings.bank_account_holder || "-"}
                      </strong></div>
                    </div>
                  ) : (
                    <p style={{ color: "#b91c1c", fontSize: "13px" }}>
                      Informasi rekening belum dikonfigurasi oleh admin toko.
                    </p>
                  )}
                </div>
              )}

              {customer.payment === "cash" && (
                <p style={{ fontSize: "13px", color: "#666" }}>
                  Pembayaran tunai mengikuti konfirmasi admin toko.
                </p>
              )}

              {["qris", "bank_transfer"].includes(customer.payment) && (
                <label style={{
                  display: "block", marginBottom: "14px", padding: "14px",
                  border: "1px dashed #9ca3af", borderRadius: "10px",
                  fontWeight: "600"
                }}>
                  Foto bukti pembayaran <span style={{ color: "#b91c1c" }}>*</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    required
                    disabled={submitting}
                    onChange={e => {
                      setPaymentProof(e.target.files?.[0] || null);
                      setCheckoutError("");
                    }}
                    style={{ display: "block", marginTop: "10px", width: "100%" }}
                  />
                  <small style={{ display: "block", marginTop: "8px", color: "#666", fontWeight: "normal" }}>
                    JPG, PNG, atau WebP. Maksimal 4 MB.
                  </small>
                  {paymentProof && (
                    <small style={{ display: "block", marginTop: "6px", color: "#166534", overflowWrap: "anywhere" }}>
                      Foto dipilih: {paymentProof.name}
                    </small>
                  )}
                </label>
              )}

              <label style={{ display: "block", marginBottom: "14px", fontWeight: "600" }}>
                Catatan (opsional)
                <textarea
                  style={{ ...fieldStyle, minHeight: "70px" }}
                  value={customer.notes}
                  onChange={e => setCustomer({ ...customer, notes: e.target.value })}
                  placeholder="Catatan tambahan..."
                />
              </label>

              <div style={{
                display: "flex",
                justifyContent: "space-between",
                margin: "18px 0",
                fontSize: "18px"
              }}>
                <strong>Total</strong>
                <strong>{rupiah(cartTotal)}</strong>
              </div>

              {checkoutError && (
                <p style={{
                  color: "#b91c1c",
                  background: "#fee2e2",
                  padding: "10px",
                  borderRadius: "8px"
                }}>{checkoutError}</p>
              )}

              <button type="submit" disabled={submitting}>
                {submitting ? "Mengirim pesanan..." : "Kirim Pesanan"}
              </button>

              <button
                type="button"
                onClick={() => setShowCheckout(false)}
                disabled={submitting}
                style={{ marginLeft: "8px", background: "#777" }}
              >
                Batal
              </button>
            </form>
          </section>
        )}

        {successOrder && (
          <section style={{
            background: "#ecfdf5",
            border: "1px solid #86efac",
            borderRadius: "14px",
            padding: "20px",
            margin: "20px 0"
          }}>
            <h2>✅ Pesanan Berhasil!</h2>
            <p>Nomor pesanan:</p>
            <h3>{successOrder.order_number}</h3>
            <p>Total: <strong>{rupiah(successOrder.total)}</strong></p>
            <p>Silakan simpan nomor pesanan ini. Admin ENG​GAL JAYA akan mengonfirmasi pesanan dan petunjuk pembayaran.</p>
            <button onClick={() => setSuccessOrder(null)}>Tutup</button>
          </section>
        )}
      </main>

      <footer>
        <strong>ENGGAL JAYA</strong>
        <p>Website toko online dan sistem kasir.</p>
        <small>© 2026 ENG​GAL JAYA</small>
      </footer>
    </div>
  );
}

const fieldStyle = {
  width: "100%",
  padding: "12px",
  border: "1px solid #d1d5db",
  borderRadius: "9px",
  fontSize: "15px",
  boxSizing: "border-box",
  marginTop: "6px"
};
