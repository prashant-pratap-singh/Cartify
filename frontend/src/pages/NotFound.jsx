import { Link } from 'react-router-dom';

const NotFound = () => (
  <div className="empty-state">
    <h3>Page not found</h3>
    <p>The page you're looking for doesn't exist or has moved.</p>
    <div className="row" style={{ justifyContent: 'center' }}>
      <Link to="/" className="btn">Go home</Link>
      <Link to="/shop" className="btn btn-ghost">Browse products</Link>
    </div>
  </div>
);

export default NotFound;
