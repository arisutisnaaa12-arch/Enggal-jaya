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
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [successOrder, setSuccessOrder] = useState(null);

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

  async function submitOrder(event) {
    event.preventDefault();
    setCheckoutError("");

    if (!customer.name.trim() || !customer.phone.trim()) {
      setCheckoutError("Nama dan nomor HP wajib diisi.");
      return;
    }

    if (customer.deliveryType === "delivery" && !customer.address.trim()) {
      setCheckoutError("Alamat pengiriman wajib diisi.");
      return;
    }

    if (!cart.length) {
      setCheckoutError("Keranjang masih kosong.");
      return;
    }

    setSubmitting(true);

    try {
      const { data, error } = await supabase.functions.invoke(
        "create-public-order",
        {
          body: {
            customer_name: customer.name.trim(),
            customer_phone: customer.phone.trim(),
            delivery_type: customer.deliveryType,
            delivery_address: customer.deliveryType === "delivery"
              ? customer.address.trim()
              : null,
            payment_method: customer.payment,
            notes: customer.notes.trim(),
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

          <button
            onClick={() => {
              setCheckoutError("");
              setSuccessOrder(null);
              setShowCheckout(true);
            }}
            disabled={!cart.length}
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
                Nomor HP / WhatsApp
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

              <label style={{ display: "block", marginBottom: "14px", fontWeight: "600" }}>
                Cara menerima pesanan
                <select
                  style={fieldStyle}
                  value={customer.deliveryType}
                  onChange={e => setCustomer({ ...customer, deliveryType: e.target.value })}
                >
                  <option value="delivery">Diantar ke alamat</option>
                  <option value="pickup">Ambil sendiri</option>
                </select>
              </label>

              {customer.deliveryType === "delivery" && (
                <label style={{ display: "block", marginBottom: "14px", fontWeight: "600" }}>
                  Alamat lengkap
                  <textarea
                    style={{ ...fieldStyle, minHeight: "90px" }}
                    value={customer.address}
                    onChange={e => setCustomer({ ...customer, address: e.target.value })}
                    placeholder="Alamat pengiriman..."
                    required
                  />
                </label>
              )}

              <label style={{ display: "block", marginBottom: "14px", fontWeight: "600" }}>
                Metode pembayaran
                <select
                  style={fieldStyle}
                  value={customer.payment}
                  onChange={e => setCustomer({ ...customer, payment: e.target.value })}
                >
                  <option value="qris">QRIS</option>
                  <option value="bank_transfer">Transfer bank</option>
                  <option value="cash">Tunai / Cash</option>
                </select>
              </label>

              <p style={{ fontSize: "13px", color: "#666" }}>
                Informasi QRIS dan rekening akan mengikuti pengaturan pembayaran di APK Admin setelah dikonfigurasi.
              </p>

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
