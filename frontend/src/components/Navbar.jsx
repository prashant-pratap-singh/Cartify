import { useContext, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { AuthContext } from '../context/AuthContext';
import { selectCartCount } from '../redux/cartSlice';
import { CartIcon, CloseIcon, HeartIcon, MenuIcon, SearchIcon, UserIcon } from './Icons';
import '../styles/navbar.css';

function SearchBox({ id, onDone }) {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const q = term.trim();
    navigate(q ? `/shop?search=${encodeURIComponent(q)}` : '/shop');
    onDone?.();
  };

  return (
    <form role="search" onSubmit={submit} className="navbar-search">
      <label htmlFor={id} className="sr-only">Search products</label>
      <SearchIcon width={18} height={18} />
      <input
        id={id}
        type="search"
        className="input"
        placeholder="Search products"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
      />
    </form>
  );
}

const Navbar = () => {
  const { user, logout } = useContext(AuthContext);
  const cartCount = useSelector(selectCartCount);
  const navigate = useNavigate();
  const location = useLocation();
  // The mobile menu remembers the route it was opened on, so it closes
  // itself as soon as the user navigates anywhere.
  const routeKey = location.pathname + location.search;
  const [openOn, setOpenOn] = useState(null);
  const open = openOn === routeKey;
  const setOpen = (next) => setOpenOn(next ? routeKey : null);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navClass = ({ isActive }) => `nav-link${isActive ? ' active' : ''}`;

  return (
    <header className="navbar">
      <nav className="navbar-inner" aria-label="Main">
        <Link to="/" className="navbar-brand">
          <img src="/CartifyLogo.png" alt="" />
          <span>Cartify</span>
        </Link>

        <SearchBox id="nav-search" />

        <button
          type="button"
          className="icon-btn navbar-toggle"
          aria-expanded={open}
          aria-controls="nav-links"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen(!open)}
        >
          {open ? <CloseIcon /> : <MenuIcon />}
        </button>

        <ul id="nav-links" className={`navbar-links${open ? ' open' : ''}`}>
          <li className="mobile-search">
            <SearchBox id="nav-search-mobile" onDone={() => setOpen(false)} />
          </li>
          <li><NavLink to="/shop" className={navClass}>Shop</NavLink></li>
          {user && (
            <li>
              <NavLink to="/wishlist" className={navClass}>
                <HeartIcon width={18} height={18} /> Wishlist
              </NavLink>
            </li>
          )}
          <li>
            <NavLink to="/cart" className={navClass} aria-label={`Cart, ${cartCount} item${cartCount === 1 ? '' : 's'}`}>
              <CartIcon width={18} height={18} /> Cart
              {cartCount > 0 && <span className="nav-count" aria-hidden="true">{cartCount}</span>}
            </NavLink>
          </li>
          {user ? (
            <>
              <li><NavLink to="/orders" className={navClass}>Orders</NavLink></li>
              {user.role === 'admin' && <li><NavLink to="/admin" className={navClass}>Admin</NavLink></li>}
              <li>
                <NavLink to="/profile" className={navClass}>
                  <UserIcon width={18} height={18} /> {user.name.split(' ')[0]}
                </NavLink>
              </li>
              <li><button type="button" className="nav-link" onClick={handleLogout}>Log out</button></li>
            </>
          ) : (
            <>
              <li><NavLink to="/login" className={navClass}>Log in</NavLink></li>
              <li><Link to="/register" className="btn btn-sm">Sign up</Link></li>
            </>
          )}
        </ul>
      </nav>
    </header>
  );
};

export default Navbar;
