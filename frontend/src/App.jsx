import React, {
  useState,
  useEffect,
  createContext,
  useContext
} from 'react';

import {
  Routes,
  Route,
  Link,
  NavLink,
  useNavigate,
  useSearchParams,
  useParams,
  Navigate
} from 'react-router-dom';

import { api } from './api/client';

const Context = createContext();

const categories = [
  'CPU',
  'GPU',
  'Motherboard',
  'RAM',
  'Storage',
  'PSU',
  'Case',
  'Cooling',
  'Peripherals'
];

const hardwareImages = {
  CPU: '/images/cpu.jpg',
  GPU: '/images/gpu.jpg',
  Motherboard: '/images/motherboard.jpg',
  RAM: '/images/ram.jpg',
  Storage: '/images/storage.jpg',
  PSU: '/images/psu.jpg',
  Case: '/images/case.jpg',
  Cooling: '/images/cooling.jpg',
  Peripherals: '/images/peripherals.jpg'
};

const money = n =>
  new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP'
  }).format(Number(n || 0));

const useApp = () => useContext(Context);

function useLoad(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    setData(null);
    setError('');

    api(path, { signal: controller.signal })
      .then(setData)
      .catch(e => {
        if (e.name !== 'AbortError') {
          setError(e.message);
        }
      });

    return () => controller.abort();
  }, [path]);

  return { data, error, setData, setError };
}

function ProductImage({ p }) {
  const category = categories.find(
    c =>
      c.toLowerCase() ===
      String(p?.category || '').toLowerCase()
  );

  const fallback =
    hardwareImages[category] ||
    hardwareImages.Peripherals;

  const customImage = String(p?.image_url || '').trim();

  const initialImage =
    customImage && !/\.svg(?:[?#]|$)/i.test(customImage)
      ? customImage
      : fallback;

  const [src, setSrc] = useState(initialImage);

  useEffect(() => {
    setSrc(initialImage);
  }, [initialImage]);

  return (
    <img
      src={src}
      alt={p?.name || 'Computer Hardware'}
      loading="lazy"
      decoding="async"
      onError={() => {
        if (src !== fallback) {
          setSrc(fallback);
        }
      }}
    />
  );
}

function Card({ p }) {
  return (
    <article className="product-card">
      <Link to={'/products/' + p.id}>
        <div className="productArt">
          <ProductImage p={p} />
        </div>

        <small className="category-tag">
          {p.category}
        </small>

        <h3>{p.name}</h3>
      </Link>

      <strong className="product-price">
        {money(p.price)}
      </strong>

      <p
        className={
          p.stock > 0
            ? 'stock-available'
            : 'stock-unavailable'
        }
      >
        {p.stock > 0
          ? `${p.stock} units available`
          : 'Out of stock'}
      </p>

      <Link
        className="product-view"
        to={'/products/' + p.id}
      >
        View Product →
      </Link>
    </article>
  );
}

function Catalog() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');

  const { data, error } = useLoad(
    '/products?' +
      new URLSearchParams({ search, category })
  );

  return (
    <>
      <div className="welcome">
        <small>YOUR HARDWARE DESTINATION</small>
        <h1>Find your next upgrade.</h1>
      </div>

      <label className="search-box">
        <span aria-hidden="true">⌕</span>

        <input
          aria-label="Search hardware"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search hardware..."
        />
      </label>

      <section className="hero shop-hero">
        <img
          src="/images/gaming-pc.jpg"
          alt="Gaming Desktop Computer"
        />

        <small>LEVEL UP YOUR SETUP</small>

        <h1>Power your next build.</h1>

        <p>Build. Upgrade. Create.</p>

        <Link to="/builder">
          Explore PC Builder →
        </Link>
      </section>

      <h2>Categories</h2>

      <div className="category-strip">
        {['', ...categories].map(c => (
          <button
            key={c}
            className={category === c ? 'chosen' : ''}
            onClick={() => setCategory(c)}
          >
            {c && (
              <img
                src={hardwareImages[c]}
                alt={c}
                loading="lazy"
              />
            )}

            <span>{c || 'All'}</span>
          </button>
        ))}
      </div>

      <h2>{category || 'Featured Hardware'}</h2>

      {error && <p role="alert">{error}</p>}

      {!data && !error && (
        <p>Loading products...</p>
      )}

      <section className="grid">
        {data?.map(p => (
          <Card key={p.id} p={p} />
        ))}
      </section>

      {data?.length === 0 && (
        <p>No products found.</p>
      )}
    </>
  );
}

function Detail() {
  const { id } = useParams();

  const { data: p, error } = useLoad(
    '/products/' + id
  );

  const { role, online } = useApp();

  const [message, setMessage] = useState('');
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);

  async function addToCart() {
    setBusy(true);
    setMessage('');

    try {
      await api('/cart/' + id, {
        method: 'PUT',
        body: { quantity: qty }
      });

      setMessage('Product added to your cart.');
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p>{error}</p>;

  if (!p) return <p>Loading product...</p>;

  return (
    <>
      <Link to="/products">
        ← Back to products
      </Link>

      <section className="admin-panel">
        <div className="form-grid">
          <div
            className="productArt"
            style={{ height: 260 }}
          >
            <ProductImage p={p} />
          </div>

          <div>
            <small className="category-tag">
              {p.category}
            </small>

            <h1>{p.name}</h1>

            <strong className="product-price">
              {money(p.price)}
            </strong>

            <p>{p.description}</p>

            <p
              className={
                p.stock > 0
                  ? 'stock-available'
                  : 'stock-unavailable'
              }
            >
              {p.stock > 0
                ? `${p.stock} units available`
                : 'Out of stock'}
            </p>

            {role === 'customer' && (
              <>
                <label>
                  Quantity

                  <input
                    type="number"
                    min="1"
                    max={Math.min(p.stock, 100)}
                    value={qty}
                    onChange={e =>
                      setQty(Number(e.target.value))
                    }
                  />
                </label>

                <button
                  disabled={
                    !online ||
                    busy ||
                    !p.stock ||
                    !Number.isInteger(qty) ||
                    qty < 1 ||
                    qty > Math.min(p.stock, 100)
                  }
                  onClick={addToCart}
                >
                  {busy ? 'Saving...' : 'Add to Cart'}
                </button>

                <Link
                  className="product-view"
                  to="/cart"
                >
                  View Shopping Cart →
                </Link>
              </>
            )}

            {!role && (
              <Link
                className="product-view"
                to="/login"
              >
                Sign in to Shop
              </Link>
            )}

            {role === 'admin' && (
              <Link
                className="product-view"
                to="/admin"
              >
                Manage Inventory
              </Link>
            )}

            {message && (
              <p className="feedback" role="status">
                {message}
              </p>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

function Auth({ register = false }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const { setRole, online } = useApp();

  const navigate = useNavigate();

  async function submit(e) {
    e.preventDefault();

    setBusy(true);
    setMessage('');

    try {
      const data = await api(
        '/auth/' + (register ? 'register' : 'login'),
        {
          method: 'POST',
          body: { email, password }
        }
      );

      if (register) {
        navigate('/login');
        return;
      }

      sessionStorage.setItem('token', data.token);
      sessionStorage.setItem('role', data.role);

      setRole(data.role);

      navigate(
        data.role === 'admin' ? '/admin' : '/'
      );
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="admin-panel"
      style={{ maxWidth: 480, margin: '40px auto' }}
    >
      <div
        className="productArt"
        style={{ height: 180 }}
      >
        <img
          src="/images/gaming-pc.jpg"
          alt="PCForge Gaming Computer"
        />
      </div>

      <small>⚡ PCFORGE ACCOUNT</small>

      <h1>
        {register ? 'Create Account' : 'Welcome Back'}
      </h1>

      <p>
        {register
          ? 'Start building your next PC.'
          : 'Sign in to your PCForge account.'}
      </p>

      <form onSubmit={submit}>
        <label>
          Email Address

          <input
            type="email"
            required
            value={email}
            placeholder="Enter your email"
            onChange={e => setEmail(e.target.value)}
          />
        </label>

        <label>
          Password

          <input
            type="password"
            minLength={8}
            required
            value={password}
            placeholder="Enter your password"
            onChange={e =>
              setPassword(e.target.value)
            }
          />
        </label>

        <button
          style={{ width: '100%' }}
          disabled={!online || busy}
        >
          {busy
            ? 'Please wait...'
            : register
              ? 'Create Account'
              : 'Sign In'}
        </button>

        {message && (
          <p className="feedback" role="alert">
            {message}
          </p>
        )}

        <p>
          {register
            ? 'Already have an account? '
            : "Don't have an account? "}

          <Link to={register ? '/login' : '/register'}>
            {register ? 'Sign In' : 'Register'}
          </Link>
        </p>
      </form>
    </section>
  );
}

function Cart() {
  const { data, error, setData } = useLoad('/cart');

  const { online } = useApp();

  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function updateQuantity(id, quantity) {
    setBusy(true);
    setMessage('');

    try {
      const result = await api('/cart/' + id, {
        method: 'PUT',
        body: { quantity }
      });

      setData(result);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="admin-heading">
        <small>PCFORGE SHOPPING</small>

        <h1>Your Shopping Cart</h1>

        <p>Review your selected hardware components.</p>
      </section>

      {error && <p role="alert">{error}</p>}

      {!data && !error && <p>Loading cart...</p>}

      {data?.items?.length === 0 && (
        <section className="admin-panel">
          <h2>Your cart is empty</h2>

          <Link to="/products">
            Browse Hardware →
          </Link>
        </section>
      )}

      {data?.items?.map(x => (
        <article
          className="inventory-item"
          key={x.product_id}
        >
          <div className="inventory-image">
            <ProductImage p={x.products} />
          </div>

          <div className="inventory-info">
            <h3>{x.products.name}</h3>

            <strong>
              {money(x.products.price)}
            </strong>

            <p>
              Subtotal:{' '}
              {money(
                Number(x.products.price) * x.quantity
              )}
            </p>

            <div className="button-group">
              <button
                disabled={!online || busy}
                onClick={() =>
                  updateQuantity(
                    x.product_id,
                    x.quantity - 1
                  )
                }
              >
                −
              </button>

              <span>{x.quantity}</span>

              <button
                disabled={
                  !online ||
                  busy ||
                  x.quantity >= 100 ||
                  x.quantity >= x.products.stock
                }
                onClick={() =>
                  updateQuantity(
                    x.product_id,
                    x.quantity + 1
                  )
                }
              >
                +
              </button>
            </div>
          </div>

          <button
            className="danger-btn"
            disabled={!online || busy}
            onClick={() =>
              updateQuantity(x.product_id, 0)
            }
          >
            Remove
          </button>
        </article>
      ))}

      {message && (
        <p className="feedback">{message}</p>
      )}

      {data?.items?.length > 0 && (
        <section className="admin-panel">
          <h2>Order Summary</h2>

          <p>Total Amount</p>

          <h1 className="product-price">
            {money(data.total)}
          </h1>

          {!busy && online && (
            <Link
              className="product-view"
              to="/checkout"
            >
              Proceed to Checkout →
            </Link>
          )}
        </section>
      )}
    </>
  );
}

function Checkout() {
  const { data, error } = useLoad('/cart');

  const { online } = useApp();

  const navigate = useNavigate();

  const [form, setForm] = useState({
    customer_name: '',
    phone: '',
    shipping_address: ''
  });

  const [method, setMethod] = useState('cod');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const [key] = useState(() => {
    if (crypto.randomUUID) {
      return crypto.randomUUID();
    }

    const bytes = crypto.getRandomValues(
      new Uint8Array(16)
    );

    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;

    const hex = Array.from(bytes, b =>
      b.toString(16).padStart(2, '0')
    ).join('');

    return [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20)
    ].join('-');
  });

  function change(field, value) {
    setForm(previous => ({
      ...previous,
      [field]: value
    }));
  }

  async function submit(e) {
    e.preventDefault();

    if (busy || !online || !data?.items?.length) {
      return;
    }

    setBusy(true);
    setMessage('');

    try {
      const base =
        import.meta.env.VITE_API_BASE_URL ||
        'http://localhost:3000/api/v1';

      const endpoint =
        method === 'cod'
          ? '/orders'
          : '/payments/' + method;

      const body = {
        customer_name: form.customer_name.trim(),
        phone: form.phone.trim(),
        shipping_address: form.shipping_address.trim()
      };


      const response = await fetch(
        base.replace(/\/$/, '') + endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization:
              'Bearer ' + sessionStorage.getItem('token'),
            'Idempotency-Key': key
          },
          body: JSON.stringify(body)
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error?.message || 'Checkout failed.'
        );
      }

      if (method === 'maya') {
        window.location.assign(result.data.redirectUrl);
        return;
      }


      alert('Demo order placed successfully!');

      navigate('/orders', { replace: true });
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link to="/cart">
        ← Back to Cart
      </Link>

      <section className="admin-heading">
        <small>PCFORGE CHECKOUT</small>

        <h1>Complete Your Order</h1>

        <p>Review your hardware and payment details.</p>
      </section>

      {error && <p role="alert">{error}</p>}

      {!data && !error && (
        <p>Loading checkout...</p>
      )}

      {data?.items?.length === 0 && (
        <section className="admin-panel">
          <h2>Your cart is empty</h2>

          <Link to="/products">
            Continue Shopping →
          </Link>
        </section>
      )}

      {data?.items?.length > 0 && (
        <form onSubmit={submit}>
          <section className="admin-panel">
            <h2>📍 Delivery Information</h2>

            <p className="demo-notice">
              Use fictional delivery information for
              this academic demonstration.
            </p>

            <label>
              Full Name

              <input
                required
                minLength={2}
                maxLength={120}
                value={form.customer_name}
                placeholder="Your Name"
                disabled={busy}
                onChange={e =>
                  change(
                    'customer_name',
                    e.target.value
                  )
                }
              />
            </label>

            <label>
              Contact Number

              <input
                required
                type="tel"
                minLength={7}
                maxLength={30}
                value={form.phone}
                placeholder="09*********"
                disabled={busy}
                onChange={e =>
                  change('phone', e.target.value)
                }
              />
            </label>

            <label>
              Address

              <textarea
                required
                rows={4}
                minLength={10}
                maxLength={500}
                value={form.shipping_address}
                placeholder="You're Address"
                disabled={busy}
                onChange={e =>
                  change(
                    'shipping_address',
                    e.target.value
                  )
                }
              />
            </label>
          </section>

          <section className="admin-panel">
            <h2>💳 Payment Method</h2>

            <button
              type="button"
              disabled={busy}
              aria-pressed={method === 'cod'}
              className={
                'payment-choice ' +
                (method === 'cod'
                  ? 'payment-selected'
                  : '')
              }
              onClick={() => {
                setMethod('cod');
                setMessage('');
              }}
            >
              <span className="payment-icon">
                💵
              </span>

              <span className="payment-details">
                <strong>Cash on Delivery</strong>

                <small>
                  Simulated payment upon delivery
                </small>
              </span>

              <span className="payment-radio">
                {method === 'cod' ? '●' : '○'}
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              aria-pressed={method === 'maya'}
              className={'payment-choice ' + (method === 'maya' ? 'payment-selected' : '')}
              onClick={() => {
                setMethod('maya');
                setMessage('');
              }}
            >
              <span className="payment-details">
                <strong>Maya Sandbox</strong>
                <small>Hosted checkout using test payment details</small>
              </span>
              <span className="payment-radio">{method === 'maya' ? '●' : '○'}</span>
            </button>

          </section>

          <section className="admin-panel">
            <h2>🛒 Order Summary</h2>

            {data.items.map(item => (
              <div
                className="checkout-item"
                key={item.product_id}
              >
                <div className="checkout-image">
                  <ProductImage p={item.products} />
                </div>

                <div>
                  <strong>
                    {item.products.name}
                  </strong>

                  <p>
                    Quantity: {item.quantity}
                  </p>

                  <strong>
                    {money(
                      Number(item.products.price) *
                        item.quantity
                    )}
                  </strong>
                </div>
              </div>
            ))}

            <div className="checkout-total">
              <span>Subtotal</span>

              <strong>{money(data.total)}</strong>
            </div>

            <div className="checkout-total">
              <span>Delivery Fee</span>

              <strong>{money(0)}</strong>
            </div>

            <div className="checkout-total">
              <strong>Total Amount</strong>

              <h2 className="product-price">
                {money(data.total)}
              </h2>
            </div>

            <button
              type="submit"
              className="place-order-btn"
              disabled={!online || busy}
            >
              {busy
                ? 'Processing...'
                : method === 'cod'
                  ? 'Place Order →'
                  : 'Continue to Maya →'}
            </button>

            {message && (
              <p className="feedback" role="alert">
                {message}
              </p>
            )}

          </section>
        </form>
      )}
    </>
  );
}

const orderStatuses = [
  'pending',
  'confirmed',
  'preparing',
  'shipped',
  'delivered'
];

const orderLabels = {
  pending: 'Order Placed',
  confirmed: 'Order Confirmed',
  preparing: 'Preparing Order',
  shipped: 'Out for Delivery',
  delivered: 'Delivered'
};

const orderIcons = {
  pending: '📝',
  confirmed: '✓',
  preparing: '📦',
  shipped: '🚚',
  delivered: '🏠'
};

function OrderTracker({ status }) {
  const current = orderStatuses.indexOf(status);

  if (current === -1) {
    return <p>Order status: {status}</p>;
  }

  return (
    <div className="order-tracker">
      {orderStatuses.map((step, index) => (
        <div
          key={step}
          className={
            'tracker-step ' +
            (index <= current
              ? 'tracker-complete'
              : '')
          }
        >
          <div className="tracker-icon">
            {orderIcons[step]}
          </div>

          <div>
            <strong>{orderLabels[step]}</strong>

            <small>
              {index === current
                ? 'Current Status'
                : index < current
                  ? 'Completed'
                  : 'Waiting'}
            </small>
          </div>
        </div>
      ))}
    </div>
  );
}

function OrderList({ admin = false }) {
  const path = admin ? '/admin/orders' : '/orders';

  const {
    data,
    error,
    setData,
    setError
  } = useLoad(path);

  const { online } = useApp();

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [filter, setFilter] = useState('all');

  const [searchParams] = useSearchParams();
  const returnedOrder = searchParams.get('mayaOrder');

  async function checkPayment(id) {
    setBusy(true);
    setMessage('');
    try {
      const result = await api('/payments/maya/' + id + '/check', { method: 'POST' });
      setData(await api(path));
      setMessage('Maya payment status: ' + result.payment_status);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  const orders = data || [];

  const filtered = orders.filter(
    order =>
      filter === 'all' || order.status === filter
  );

  async function refresh() {
    setBusy(true);
    setMessage('');
    setError('');

    try {
      setData(await api(path));
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(order, status) {
    if (
      !window.confirm(
        'Update order to ' + orderLabels[status] + '?'
      )
    ) {
      return;
    }

    setBusy(true);
    setMessage('');

    try {
      const updated = await api(
        '/admin/orders/' + order.id + '/status',
        {
          method: 'PATCH',
          body: { status }
        }
      );

      setData(previous =>
        previous.map(item =>
          item.id === order.id
            ? { ...item, ...updated }
            : item
        )
      );

      setMessage('Order status updated successfully.');
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="admin-heading">
        <small>
          {admin
            ? 'PCFORGE CONTROL CENTER'
            : 'PCFORGE ACCOUNT'}
        </small>

        <h1>
          {admin ? 'Order Management' : 'My Orders'}
        </h1>

        <p>
          {admin
            ? 'Manage and track customer orders.'
            : 'Track your hardware purchases.'}
        </p>
      </section>

      {admin && (
        <section className="stats-grid">
          <div className="stat-card">
            <span>Total Orders</span>
            <h2>{orders.length}</h2>
          </div>

          <div className="stat-card">
            <span>Pending</span>

            <h2>
              {
                orders.filter(
                  x => x.status === 'pending'
                ).length
              }
            </h2>
          </div>

          <div className="stat-card">
            <span>Delivered</span>

            <h2 className="green">
              {
                orders.filter(
                  x => x.status === 'delivered'
                ).length
              }
            </h2>
          </div>

          <div className="stat-card">
            <span>Total Order Value</span>

            <h2>
              {money(
                orders.reduce(
                  (sum, x) => sum + Number(x.total),
                  0
                )
              )}
            </h2>
          </div>
        </section>
      )}

      <section className="admin-panel">
        <label>
          Filter Orders

          <select
            value={filter}
            onChange={e => setFilter(e.target.value)}
          >
            <option value="all">All Orders</option>

            {orderStatuses.map(status => (
              <option key={status} value={status}>
                {orderLabels[status]}
              </option>
            ))}
          </select>
        </label>

        <button
          className="secondary-btn"
          disabled={!online || busy}
          onClick={refresh}
        >
          {busy ? 'Please wait...' : '↻ Refresh Orders'}
        </button>

        {(message || error) && (
          <p className="feedback" role="status">
            {message || error}
          </p>
        )}
      </section>

      {!data && !error && (
        <p>Loading orders...</p>
      )}

      {data && filtered.length === 0 && (
        <section className="admin-panel">
          <h2>No Orders Found</h2>

          {!admin && (
            <Link to="/products">
              Continue Shopping →
            </Link>
          )}
        </section>
      )}

      {filtered.map(order => {
        const index = orderStatuses.indexOf(
          order.status
        );

        const nextStatus =
          index >= 0
            ? orderStatuses[index + 1]
            : null;

        return (
          <section
            className="admin-panel order-card"
            key={order.id}
          >
            <div className="checkout-total">
              <small>
                ORDER #
                {String(order.id)
                  .slice(0, 8)
                  .toUpperCase()}
              </small>

              <span className="status-active">
                {order.status}
              </span>
            </div>

            <p>
              {new Date(
                order.created_at
              ).toLocaleString('en-PH')}
            </p>

            {admin && (
              <>
                <h2>
                  {order.customer_name || 'Customer'}
                </h2>

                <p>Contact: {order.phone}</p>

                <p>
                  Address: {order.shipping_address}
                </p>
              </>
            )}

            {order.order_items?.map((item, i) => (
              <div
                className="checkout-item"
                key={item.product_id || i}
              >
                <div className="checkout-image">
                  <ProductImage
                    p={
                      item.products || {
                        name: 'Hardware',
                        category: 'Peripherals'
                      }
                    }
                  />
                </div>

                <div>
                  <strong>
                    {item.products?.name || 'Hardware'}
                  </strong>

                  <p>Quantity: {item.quantity}</p>

                  <strong>
                    {money(
                      Number(item.unit_price) *
                        item.quantity
                    )}
                  </strong>
                </div>
              </div>
            ))}

            <div className="checkout-total">
              <span>Total Amount</span>

              <h2 className="product-price">
                {money(order.total)}
              </h2>
            </div>

            <p>
              Payment Method:{' '}
              {order.payment_method === 'cod'
                ? 'Cash on Delivery'
                : order.payment_method === 'demo'
                  ? 'Demo Online Payment'
                  : order.payment_method}
            </p>

            <p>
              Payment Status: {order.payment_status}
            </p>

            {!admin && order.payment_method === 'maya' && order.payment_status === 'pending' && (
              <>
                {returnedOrder === order.id && <p>Check payment to verify your checkout result.</p>}
                <button type="button" disabled={!online || busy} onClick={() => checkPayment(order.id)}>
                  Check payment
                </button>
              </>
            )}

            <h2>Order Tracking</h2>

            <OrderTracker status={order.status} />

            {admin && nextStatus && (
              <button
                className="place-order-btn"
                disabled={!online || busy}
                onClick={() =>
                  updateStatus(order, nextStatus)
                }
              >
                {orderLabels[nextStatus]} →
              </button>
            )}
          </section>
        );
      })}
    </>
  );
}

function Orders() {
  return <OrderList />;
}

function AdminOrders() {
  return <OrderList admin />;
}

function AI() {
  const [prompt, setPrompt] = useState('');
  const [data, setData] = useState([]);
  const [answer, setAnswer] = useState('');
  const [source, setSource] = useState('');
  const [model, setModel] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const { online } = useApp();

  async function submit(e) {
    e.preventDefault();

    if (!prompt.trim() || busy || !online) {
      return;
    }

    setBusy(true);
    setMessage('');
    setAnswer('');
    setSource('');
    setModel('');
    setData([]);

    try {
      const result = await api('/ai/discover', {
        method: 'POST',
        body: {
          prompt: prompt.trim()
        },
        fullResponse: true
      });

      const products = Array.isArray(result.data)
        ? result.data
        : [];

      const meta = result.meta || {};

      setData(products);
      setSource(meta.source || 'unknown');
      setModel(meta.model || '');

      setAnswer(
        meta.answer ||
        meta.message ||
        'No explanation was returned.'
      );

    } catch (e) {
      setMessage(
        e.message || 'Unable to connect to the AI assistant.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="hero shop-hero">
        <img
          src="/images/cpu.jpg"
          alt="Computer Processor"
        />

        <small>PCFORGE INTELLIGENCE</small>

        <h1>AI Hardware Assistant</h1>

        <p>
          Ask hardware questions and discover
          components based on your needs.
        </p>
      </section>

      <section className="admin-panel">
        <form onSubmit={submit}>
          <label>
            What would you like to know?

            <textarea
              required
              rows={5}
              maxLength={500}
              value={prompt}
              disabled={busy}
              placeholder="Ask about graphics cards, processors, gaming builds, or hardware recommendations..."
              onChange={e =>
                setPrompt(e.target.value)
              }
            />
          </label>

          <button
            type="submit"
            disabled={
              !online ||
              busy ||
              !prompt.trim()
            }
            style={{ width: '100%' }}
          >
            {busy
              ? 'AI is thinking...'
              : '✦ Ask AI'}
          </button>
        </form>

        <p style={{
          fontSize: 13,
          opacity: 0.8,
          marginTop: 16
        }}>
          Ask computer hardware questions or get
          recommendations based on available
          products and your budget.
        </p>

        {!online && (
          <p className="feedback">
            Internet or network connection required.
          </p>
        )}

        {busy && (
          <div
            role="status"
            style={{
              marginTop: 16,
              padding: 16,
              borderRadius: 14,
              background: 'rgba(139,92,246,0.12)',
              border: '1px solid rgba(139,92,246,0.3)'
            }}
          >
            <strong>✦ Generating your answer...</strong>

            <p>
              Please wait while the AI analyzes
              your question.
            </p>
          </div>
        )}

        {message && (
          <p className="feedback" role="alert">
            {message}
          </p>
        )}
      </section>

      {answer && (
        <section
          className="admin-panel"
          style={{
            border: '1px solid rgba(139,92,246,0.45)',
            background: 'rgba(139,92,246,0.08)'
          }}
          aria-live="polite"
        >
          <small style={{
            color: '#b794f6',
            fontWeight: 700
          }}>
            {source === 'ollama'
              ? '✦ POWERED BY OLLAMA'
              : source === 'catalog'
                ? 'CATALOG FALLBACK'
                : 'HARDWARE FINDER'}
          </small>

          <h2 style={{ marginTop: 12 }}>
            {source === 'ollama'
              ? 'AI Answer'
              : 'Hardware Recommendations'}
          </h2>

          <div style={{
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            lineHeight: 1.8,
            fontSize: 14
          }}>
            {answer}
          </div>

          {source === 'ollama' && (
            <>
              <p style={{
                color: '#b794f6',
                fontSize: 12,
                marginTop: 18
              }}>
                AI Model: {model || 'Llama 3.2:3b'}
              </p>

              <small>
                AI answers may contain mistakes.
                Verify product specifications before
                selecting components.
              </small>
            </>
          )}

          {source === 'catalog' && (
            <p style={{
              color: '#fbbf24',
              fontSize: 13
            }}>
              Ollama is currently unavailable.
              Showing catalog-based results instead.
            </p>
          )}
        </section>
      )}

      {data.length > 0 && (
        <>
          <h2>Recommended Hardware</h2>

          <section className="grid">
            {data.map(p => (
              <Card key={p.id} p={p} />
            ))}
          </section>
        </>
      )}

      <Link to="/products">
        Use Standard Search →
      </Link>
    </>
  );
}

function Builder() {
  const { data, error } = useLoad('/products');

  const [budget, setBudget] = useState(20000);
  const [selected, setSelected] = useState({});

  const buildCategories = [
    'CPU',
    'Motherboard',
    'RAM',
    'GPU',
    'Storage',
    'PSU',
    'Case'
  ];

  const parts = Object.values(selected)
    .map(id =>
      data?.find(p => String(p.id) === String(id))
    )
    .filter(Boolean);

  const cpu = parts.find(
    p => p.category === 'CPU'
  );

  const board = parts.find(
    p => p.category === 'Motherboard'
  );

  const ram = parts.find(
    p => p.category === 'RAM'
  );

  const total = parts.reduce(
    (sum, p) => sum + Number(p.price),
    0
  );

  const warnings = [];

  if (cpu && board) {
    if (!cpu.specs?.socket || !board.specs?.socket) {
      warnings.push(
        'CPU socket information is incomplete.'
      );
    } else if (
      cpu.specs.socket !== board.specs.socket
    ) {
      warnings.push(
        'CPU and motherboard socket mismatch.'
      );
    }
  }

  if (ram && board) {
    if (!ram.specs?.ram || !board.specs?.ram) {
      warnings.push(
        'RAM compatibility information is incomplete.'
      );
    } else if (
      ram.specs.ram !== board.specs.ram
    ) {
      warnings.push(
        'RAM and motherboard type mismatch.'
      );
    }
  }

  return (
    <>
      <section className="hero shop-hero">
        <img
          src="/images/gaming-pc.jpg"
          alt="Custom Gaming PC"
        />

        <small>PCFORGE CUSTOM BUILDER</small>

        <h1>Build Your Dream PC</h1>

        <p>
          Choose your components and manage your budget.
        </p>
      </section>

      {error && <p>{error}</p>}

      <section className="admin-panel">
        <label>
          Your Budget (PHP)

          <input
            type="number"
            min="0"
            value={budget}
            onChange={e =>
              setBudget(
                Math.max(0, Number(e.target.value))
              )
            }
          />
        </label>

        <div className="form-grid">
          {buildCategories.map(c => {
            const selectedProduct = data?.find(
              p =>
                String(p.id) === String(selected[c])
            );

            return (
              <div
                key={c}
                className="inventory-item"
              >
                <div className="inventory-image">
                  <ProductImage
                    p={
                      selectedProduct || {
                        name: c,
                        category: c
                      }
                    }
                  />
                </div>

                <div className="inventory-info">
                  <label style={{ marginBottom: 0 }}>
                    {c}

                    <select
                      value={selected[c] || ''}
                      onChange={e =>
                        setSelected(previous => ({
                          ...previous,
                          [c]: e.target.value
                        }))
                      }
                    >
                      <option value="">
                        Choose Component
                      </option>

                      {data
                        ?.filter(
                          p =>
                            p.category === c &&
                            p.stock > 0
                        )
                        .map(p => (
                          <option
                            key={p.id}
                            value={p.id}
                          >
                            {p.name} - {money(p.price)}
                          </option>
                        ))}
                    </select>
                  </label>

                  {selectedProduct && (
                    <p>
                      <strong>
                        {money(selectedProduct.price)}
                      </strong>
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <button
          className="secondary-btn"
          onClick={() => setSelected({})}
        >
          Reset Build
        </button>
      </section>

      <section className="stats-grid">
        <div className="stat-card">
          <span>Selected Parts</span>

          <h2>{parts.length}</h2>
        </div>

        <div className="stat-card">
          <span>Estimated Total</span>

          <h2>{money(total)}</h2>
        </div>

        <div className="stat-card">
          <span>Remaining Budget</span>

          <h2
            className={
              total > budget ? 'red' : 'green'
            }
          >
            {money(budget - total)}
          </h2>
        </div>
      </section>

      <section className="admin-panel">
        <h2>Compatibility Preview</h2>

        <p
          className={
            total > budget
              ? 'stock-unavailable'
              : 'stock-available'
          }
        >
          {total > budget
            ? 'Your build is over budget.'
            : 'Your build is within budget.'}
        </p>

        {warnings.map(w => (
          <p
            key={w}
            className="stock-unavailable"
          >
            {w}
          </p>
        ))}

        {warnings.length === 0 && (
          <p>
            No mismatch detected in the available
            socket and RAM checks.
          </p>
        )}

        <p>
          Compatibility preview only. Verify all
          component specifications before purchasing.
        </p>
      </section>

      {parts.length > 0 && (
        <>
          <h2>Your Selected Components</h2>

          <section className="grid">
            {parts.map(p => (
              <Card key={p.id} p={p} />
            ))}
          </section>
        </>
      )}
    </>
  );
}

function Admin() {
  const {
    data,
    error,
    setData
  } = useLoad('/admin/products');

  const { online } = useApp();

  const empty = {
    name: '',
    category: 'CPU',
    price: 0,
    stock: 0,
    description: '',
    image_url: '',
    active: true
  };

  const [form, setForm] = useState(empty);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);

  const products = data || [];

  const activeProducts = products.filter(
    p => p.active
  );

  const inactiveProducts = products.filter(
    p => !p.active
  );

  const totalStock = activeProducts.reduce(
    (sum, p) => sum + Number(p.stock),
    0
  );

  const inventoryValue = activeProducts.reduce(
    (sum, p) =>
      sum + Number(p.price) * Number(p.stock),
    0
  );

  const filtered = products.filter(p => {
    const matchesSearch =
      `${p.name} ${p.category}`
        .toLowerCase()
        .includes(search.toLowerCase());

    const matchesStatus =
      filter === 'all' ||
      (filter === 'active' && p.active) ||
      (filter === 'inactive' && !p.active);

    return matchesSearch && matchesStatus;
  });

  function change(field, value) {
    setForm(previous => ({
      ...previous,
      [field]: value
    }));
  }

  async function refresh() {
    setData(await api('/admin/products'));
  }

  async function saveProduct(e) {
    e.preventDefault();

    setBusy(true);
    setMessage('');

    try {
      const editing = form.id != null;

      const body = {
        name: form.name,
        category: form.category,
        price: Number(form.price),
        stock: Number(form.stock),
        description: form.description,
        image_url: form.image_url,
        active: form.active
      };

      await api(
        '/admin/products' +
          (editing ? '/' + form.id : ''),
        {
          method: editing ? 'PUT' : 'POST',
          body
        }
      );

      setForm({ ...empty });

      setMessage(
        editing
          ? 'Product updated successfully.'
          : 'Product added successfully.'
      );

      await refresh();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  function editProduct(p) {
    setForm({
      ...p,
      price: Number(p.price),
      stock: Number(p.stock),
      description: p.description || '',
      image_url: p.image_url || ''
    });

    setMessage('');

    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  }

  async function toggleProduct(p) {
    setBusy(true);
    setMessage('');

    try {
      if (p.active) {
        await api('/admin/products/' + p.id, {
          method: 'DELETE'
        });
      } else {
        await api('/admin/products/' + p.id, {
          method: 'PUT',
          body: {
            name: p.name,
            category: p.category,
            price: Number(p.price),
            stock: Number(p.stock),
            description: p.description || '',
            image_url: p.image_url || '',
            active: true
          }
        });
      }

      if (form.id === p.id) {
        setForm({ ...empty });
      }

      setMessage(
        p.active
          ? 'Product deactivated successfully.'
          : 'Product reactivated successfully.'
      );

      await refresh();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-dashboard">
      <section className="admin-heading">
        <small>PCFORGE CONTROL CENTER</small>

        <h1>Inventory Management</h1>

        <p>
          Manage computer hardware products
          and monitor stock.
        </p>

        <Link
          className="product-view"
          to="/admin/orders"
        >
          Manage Customer Orders →
        </Link>
      </section>

      <section className="stats-grid">
        <div className="stat-card">
          <span>Total Products</span>

          <h2>{products.length}</h2>
        </div>

        <div className="stat-card">
          <span>Active Products</span>

          <h2 className="green">
            {activeProducts.length}
          </h2>
        </div>

        <div className="stat-card">
          <span>Inactive Products</span>

          <h2 className="red">
            {inactiveProducts.length}
          </h2>
        </div>

        <div className="stat-card">
          <span>Available Stock</span>

          <h2>{totalStock}</h2>
        </div>

        <div className="stat-card">
          <span>Active Inventory Value</span>

          <h2>{money(inventoryValue)}</h2>
        </div>
      </section>

      <section className="admin-panel">
        <h2>
          {form.id != null
            ? 'Edit Product'
            : 'Add New Product'}
        </h2>

        <form onSubmit={saveProduct}>
          <div className="form-grid">
            <label>
              Product Name

              <input
                required
                value={form.name}
                placeholder="Enter product name"
                onChange={e =>
                  change('name', e.target.value)
                }
              />
            </label>

            <label>
              Category

              <select
                value={form.category}
                onChange={e =>
                  change('category', e.target.value)
                }
              >
                {categories.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Price (PHP)

              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={form.price}
                onChange={e =>
                  change(
                    'price',
                    Number(e.target.value)
                  )
                }
              />
            </label>

            <label>
              Stock Quantity

              <input
                required
                type="number"
                min="0"
                step="1"
                value={form.stock}
                onChange={e =>
                  change(
                    'stock',
                    Number(e.target.value)
                  )
                }
              />
            </label>
          </div>

          <label>
            Product Description

            <textarea
              rows="3"
              value={form.description}
              placeholder="Enter product specifications"
              onChange={e =>
                change('description', e.target.value)
              }
            />
          </label>

          <label>
            Product Image URL

            <input
              value={form.image_url}
              placeholder="/images/cpu.jpg"
              onChange={e =>
                change('image_url', e.target.value)
              }
            />
          </label>

          <div className="button-group">
            <button
              type="button"
              className="secondary-btn"
              onClick={() =>
                change(
                  'image_url',
                  hardwareImages[form.category] ||
                    hardwareImages.Peripherals
                )
              }
            >
              Use Category Image
            </button>

            <button
              type="button"
              className="secondary-btn"
              onClick={() =>
                change('image_url', '')
              }
            >
              Reset Image
            </button>
          </div>

          <h3>Image Preview</h3>

          <div className="image-preview">
            <ProductImage p={form} />
          </div>

          <div className="button-group">
            <button disabled={busy || !online}>
              {busy
                ? 'Saving...'
                : form.id != null
                  ? 'Update Product'
                  : 'Add Product'}
            </button>

            {form.id != null && (
              <button
                type="button"
                className="secondary-btn"
                disabled={busy}
                onClick={() => {
                  setForm({ ...empty });
                  setMessage('');
                }}
              >
                Cancel Edit
              </button>
            )}
          </div>
        </form>

        {(error || message) && (
          <p className="feedback" role="status">
            {error || message}
          </p>
        )}
      </section>

      <section className="admin-panel">
        <h2>Product Inventory</h2>

        <div className="form-grid">
          <label>
            Search Products

            <input
              value={search}
              placeholder="Search inventory..."
              onChange={e =>
                setSearch(e.target.value)
              }
            />
          </label>

          <label>
            Product Status

            <select
              value={filter}
              onChange={e =>
                setFilter(e.target.value)
              }
            >
              <option value="all">
                All Products
              </option>

              <option value="active">
                Active
              </option>

              <option value="inactive">
                Inactive
              </option>
            </select>
          </label>
        </div>

        {!data && !error && (
          <p>Loading inventory...</p>
        )}

        <div className="inventory-list">
          {filtered.map(p => (
            <article
              className="inventory-item"
              key={p.id}
            >
              <div className="inventory-image">
                <ProductImage p={p} />
              </div>

              <div className="inventory-info">
                <small>{p.category}</small>

                <h3>{p.name}</h3>

                <strong>{money(p.price)}</strong>

                <p>{p.stock} units in stock</p>

                <span
                  className={
                    p.active
                      ? 'status-active'
                      : 'status-inactive'
                  }
                >
                  {p.active ? 'Active' : 'Inactive'}
                </span>

                {p.stock <= 5 && p.active && (
                  <span className="low-stock">
                    Low Stock
                  </span>
                )}
              </div>

              <div className="inventory-actions">
                <button
                  className="secondary-btn"
                  disabled={busy}
                  onClick={() => editProduct(p)}
                >
                  Edit
                </button>

                <button
                  disabled={busy || !online}
                  className={
                    p.active
                      ? 'danger-btn'
                      : 'success-btn'
                  }
                  onClick={() => toggleProduct(p)}
                >
                  {p.active
                    ? 'Deactivate'
                    : 'Reactivate'}
                </button>
              </div>
            </article>
          ))}

          {data && filtered.length === 0 && (
            <p>No matching products found.</p>
          )}
        </div>
      </section>
    </div>
  );
}

function Guard({ role: required, children }) {
  const { role } = useApp();

  return role === required ? (
    children
  ) : (
    <Navigate
      to={role === 'admin' ? '/admin' : '/login'}
      replace
    />
  );
}

export default function App() {
  const [role, setRole] = useState(
    sessionStorage.getItem('role') || ''
  );

  const [online, setOnline] = useState(
    navigator.onLine
  );

  const navigate = useNavigate();

  useEffect(() => {
    const update = () =>
      setOnline(navigator.onLine);

    window.addEventListener('online', update);
    window.addEventListener('offline', update);

    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  function signOut() {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('role');

    setRole('');
    navigate('/login');
  }

  const navigation =
    role === 'admin'
      ? [
          ['/', 'Home'],
          ['/admin', 'Inventory'],
          ['/admin/orders', 'Orders']
        ]
      : [
          ['/', 'Home'],
          ['/builder', 'Builder'],
          ['/ai-assistant', 'AI'],
          ['/cart', 'Cart'],
          [
            role ? '/orders' : '/login',
            role ? 'Orders' : 'Account'
          ]
        ];

  const icons = {
    Home: '⌂',
    Inventory: '▦',
    Builder: '⚙',
    AI: '✧',
    Cart: '🛒',
    Orders: '▤',
    Account: '◎'
  };

  return (
    <Context.Provider
      value={{ role, setRole, online }}
    >
      <header>
        <Link
          to="/"
          className="pcforge-brand"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '10px',
            textDecoration: 'none'
          }}
        >
          <img
            src="/icons/icon-192.png?v=2"
            alt="PCForge Logo"
            width={36}
            height={36}
            style={{
              objectFit: 'contain',
              borderRadius: '8px',
              flexShrink: 0
            }}
          />

          <span>PCForge</span>
        </Link>

        <div className="button-group">
          {role === 'admin' && (
            <span className="status-active">
              Administrator
            </span>
          )}

          {role ? (
            <button onClick={signOut}>
              Sign Out
            </button>
          ) : (
            <Link to="/login">
              Sign In
            </Link>
          )}
        </div>
      </header>

      {!online && (
        <aside role="status">
          Offline mode — network actions unavailable.
        </aside>
      )}

      <main>
        <Routes>
          <Route
            path="/"
            element={<Catalog />}
          />

          <Route
            path="/products"
            element={<Catalog />}
          />

          <Route
            path="/products/:id"
            element={<Detail />}
          />

          <Route
            path="/login"
            element={<Auth key="login" />}
          />

          <Route
            path="/register"
            element={
              <Auth key="register" register />
            }
          />

          <Route
            path="/cart"
            element={
              <Guard role="customer">
                <Cart />
              </Guard>
            }
          />

          <Route
            path="/checkout"
            element={
              <Guard role="customer">
                <Checkout />
              </Guard>
            }
          />

          <Route
            path="/orders"
            element={
              <Guard role="customer">
                <Orders />
              </Guard>
            }
          />

          <Route
            path="/ai-assistant"
            element={<AI />}
          />

          <Route
            path="/builder"
            element={<Builder />}
          />

          <Route
            path="/admin"
            element={
              <Guard role="admin">
                <Admin />
              </Guard>
            }
          />

          <Route
            path="/admin/orders"
            element={
              <Guard role="admin">
                <AdminOrders />
              </Guard>
            }
          />

          <Route
            path="*"
            element={<h1>Page Not Found</h1>}
          />
        </Routes>
      </main>

      <nav>
        {navigation.map(([to, label]) => (
          <NavLink key={to} to={to} end>
            <span
              className="nav-icon"
              aria-hidden="true"
            >
              {icons[label]}
            </span>

            {label}
          </NavLink>
        ))}
      </nav>
    </Context.Provider>
  );
}