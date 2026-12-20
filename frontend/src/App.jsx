import { BrowserRouter as Router, Routes, Route, useParams } from 'react-router-dom';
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
import AdminDashboard from './admin/AdminDashboard';
import AddProduct from './admin/AddProduct';
import AdminProducts from './admin/AdminProducts';
import EditProduct from './admin/EditProduct';
import AdminOrders from './admin/AdminOrders';
import AdminUsers from './admin/AdminUsers';

// Remount per product so local state (quantity, review form) resets.
const ProductPage = () => <ProductDetail key={useParams().id} />;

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
          <Route path="/admin" element={admin(<AdminDashboard />)} />
          <Route path="/admin/add-product" element={admin(<AddProduct />)} />
          <Route path="/admin/products" element={admin(<AdminProducts />)} />
          <Route path="/admin/edit-product/:id" element={admin(<EditProduct />)} />
          <Route path="/admin/orders" element={admin(<AdminOrders />)} />
          <Route path="/admin/users" element={admin(<AdminUsers />)} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </Router>
  );
}

export default App;
