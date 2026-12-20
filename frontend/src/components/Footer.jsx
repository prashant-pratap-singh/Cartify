import { Link } from 'react-router-dom';

const Footer = () => (
  <footer className="footer">
    <div className="footer-inner">
      <div>
        <p className="footer-brand">Cartify</p>
        <p className="subtle">Everyday products, delivered across India.</p>
      </div>
      <nav aria-label="Footer" className="footer-links">
        <Link to="/shop">Shop</Link>
        <Link to="/about">About</Link>
        <Link to="/return">Return Policy</Link>
        <Link to="/disclaimer">Disclaimer</Link>
      </nav>
      <p className="subtle">&copy; {new Date().getFullYear()} Cartify. All rights reserved.</p>
    </div>
  </footer>
);

export default Footer;
