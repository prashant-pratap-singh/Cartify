import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { EmptyState, ErrorState, Loader, Pagination, StatusBadge } from '../components/Feedback';
import { formatDate, formatPrice, shortId } from '../utils/format';
import '../styles/cart.css';

const Orders = () => {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const { data, error, loading, reload } = useApi(`/orders/myorders?page=${page}&limit=10`);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>My orders</h1>
          {data && <p>{data.total} order{data.total === 1 ? '' : 's'}</p>}
        </div>
      </div>

      {loading && <Loader label="Loading your orders…" />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data && data.orders.length === 0 && (
        <EmptyState title="No orders yet" message="When you place an order it will show up here." actionLabel="Start shopping" actionTo="/shop" />
      )}
      {data && data.orders.length > 0 && (
        <>
          <ul className="order-list" role="list">
            {data.orders.map((o) => {
              const count = o.items.reduce((n, i) => n + i.qty, 0);
              return (
                <li key={o._id}>
                  <Link to={`/orders/${o._id}`} className="order-row" aria-label={`Order ${shortId(o._id)}, ${o.status}, ${formatPrice(o.totalAmount)}`}>
                    <div>
                      <strong className="mono">#{shortId(o._id)}</strong>
                      <div className="order-row-meta">
                        <span>Placed {formatDate(o.createdAt)}</span>
                        <span>{count} item{count === 1 ? '' : 's'}</span>
                      </div>
                      <div className="order-row-thumbs" aria-hidden="true">
                        {o.items.slice(0, 5).map((i) => i.imageUrl && <img key={i.productId} src={i.imageUrl} alt="" />)}
                      </div>
                    </div>
                    <div className="order-row-side">
                      <StatusBadge status={o.status} />
                      <strong>{formatPrice(o.totalAmount)}</strong>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pagination page={data.page} pages={data.pages} onChange={(n) => setParams(n > 1 ? { page: String(n) } : {})} />
        </>
      )}
    </>
  );
};

export default Orders;
