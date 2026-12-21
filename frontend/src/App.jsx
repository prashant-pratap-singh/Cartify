import { BrowserRouter as Router, Routes, Route, Navigate, useParams } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import { RequireAdmin, RequireAuth } from './components/RouteGuards';
import Home from './pages/Home';
import Shop from './pages/Shop';
import ProductDetail from './pages/ProductDetail';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import Login from './pages/Login';
import Register from './pages/Register';
import VerifyEmail from './pages/VerifyEmail';
import Profile from './pages/Profile';
import OrderSuccess from './pages/OrderSuccess';
import About from './pages/About';
import Disclaimer from './pages/Disclaimer';
import ReturnPolicy from './pages/ReturnPolicy';
import NotFound from './pages/NotFound';
import Wishlist from './pages/Wishlist';
import Orders from './pages/Orders';
import OrderDetail from './pages/OrderDetail';
import AdminLayout from './admin/AdminLayout';
import AdminDashboard from './admin/AdminDashboard';
import AddProduct from './admin/AddProduct';
import AdminProducts from './admin/AdminProducts';
import EditProduct from './admin/EditProduct';
import AdminOrders from './admin/AdminOrders';
import AdminOrderDetail from './admin/AdminOrderDetail';
import AdminUsers from './admin/AdminUsers';

// Remount per product so local state (quantity, review form) resets.
const ProductPage = () => <ProductDetail key={useParams().id} />;

const LegacyEditRedirect = () => <Navigate to={`/admin/products/${useParams().id}/edit`} replace />;

const authed = (el) => <RequireAuth>{el}</RequireAuth>;
const admin = (el) => <RequireAdmin>{el}</RequireAdmin>;

function App() {
  return (
    <Router>
      <a href="#main" className="sr-only">Skip to content</a>
      <Navbar />
      <main id="main" className="main-content">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/product/:id" element={<ProductPage />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={authed(<Checkout />)} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/profile" element={authed(<Profile />)} />
          <Route path="/wishlist" element={authed(<Wishlist />)} />
          <Route path="/ordersuccess" element={authed(<OrderSuccess />)} />
          <Route path="/orders" element={authed(<Orders />)} />
          <Route path="/orders/:id" element={authed(<OrderDetail />)} />
          <Route path="/about" element={<About />} />
          <Route path="/disclaimer" element={<Disclaimer />} />
          <Route path="/return" element={<ReturnPolicy />} />
          <Route path="/admin" element={admin(<AdminLayout />)}>
            <Route index element={<AdminDashboard />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="products/new" element={<AddProduct />} />
            <Route path="products/:id/edit" element={<EditProduct />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="orders/:id" element={<AdminOrderDetail />} />
            <Route path="users" element={<AdminUsers />} />
            {/* Old URLs keep working. */}
            <Route path="add-product" element={<Navigate to="/admin/products/new" replace />} />
            <Route path="edit-product/:id" element={<LegacyEditRedirect />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </Router>
  );
}

export default App;
