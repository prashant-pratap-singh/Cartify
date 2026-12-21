import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useListQuery } from '../hooks/useListQuery';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SearchInput from '../components/SearchInput';
import ConfirmDialog from '../components/ConfirmDialog';
import { EmptyState, ErrorState, Loader, Pagination } from '../components/Feedback';
import { formatDate, formatPrice } from '../utils/format';

const PAGE_SIZE = 20;
const DEFAULTS = { search: '', role: '', verified: '' };

function roleChange(target) {
  return target.role === 'admin'
    ? {
      role: 'user',
      label: 'Remove admin',
      title: `Remove admin access from ${target.name}?`,
      message: 'They will immediately lose access to the admin area and all admin actions.',
      danger: true,
    }
    : {
      role: 'admin',
      label: 'Make admin',
      title: `Make ${target.name} an administrator?`,
      message: 'They will immediately be able to manage products, orders, refunds and other users’ roles.',
    };
}

const AdminUsers = () => {
  const { user: me } = useAuth();
  const toast = useToast();
  const { values, update, queryString } = useListQuery(DEFAULTS);
  const { data, previous, error, loading, reload, setData } = useApi(`/auth/users${queryString({ limit: PAGE_SIZE })}`);
  const result = data || (loading ? previous : null);
  const filtered = Boolean(values.search || values.role || values.verified);
  const [pending, setPending] = useState(null); // { target, change }
  const [busy, setBusy] = useState(false);

  const changeRole = async () => {
    const { target, change } = pending;
    setBusy(true);
    try {
      const updated = await api(`/auth/users/${target._id}/role`, { method: 'PUT', body: { role: change.role } });
      // Keep the order stats, which the role endpoint does not return.
      setData((d) => ({ ...d, users: d.users.map((u) => (u._id === target._id ? { ...u, role: updated.role } : u)) }));
      toast.success(change.role === 'admin' ? `${target.name} is now an admin` : `${target.name} is no longer an admin`);
      // A role filter may no longer match the changed row.
      if (values.role) reload();
    } catch (err) {
      toast.error(err.message);
      reload(); // the server's view wins, e.g. after a concurrent change
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Users</h1>
          {result && <p>{result.total} account{result.total === 1 ? '' : 's'}{filtered ? ' match' : ''}</p>}
        </div>
      </div>

      <div className="admin-toolbar" role="search">
        <SearchInput id="user-search" label="Search" placeholder="Name or email" value={values.search} onSearch={(search) => update({ search })} />
        <div className="field">
          <label htmlFor="user-role">Role</label>
          <select id="user-role" className="select" value={values.role} onChange={(e) => update({ role: e.target.value })}>
            <option value="">All roles</option>
            <option value="admin">Admins</option>
            <option value="user">Customers</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="user-verified">Email</label>
          <select id="user-verified" className="select" value={values.verified} onChange={(e) => update({ verified: e.target.value })}>
            <option value="">Any</option>
            <option value="true">Verified</option>
            <option value="false">Not verified</option>
          </select>
        </div>
        {filtered && <button type="button" className="btn btn-ghost" onClick={() => update({ search: '', role: '', verified: '' })}>Clear</button>}
      </div>

      {error && <ErrorState message={error.message} onRetry={reload} />}
      {!error && !result && <Loader label="Loading users…" />}
      {!error && result && result.users.length === 0 && (
        <EmptyState title={filtered ? 'No matching users' : 'No users yet'} message={filtered ? 'Try another name, email or filter.' : undefined} />
      )}
      {!error && result && result.users.length > 0 && (
        <>
          <div className="table-wrap" aria-busy={loading} style={{ opacity: loading ? 0.6 : 1 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>User</th><th>Email</th><th>Joined</th><th className="num">Orders</th><th className="num">Spent</th><th>Role</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {result.users.map((u) => {
                  const self = u._id === me?._id;
                  const change = roleChange(u);
                  const blocked = self
                    ? 'You cannot change your own role'
                    : change.role === 'admin' && !u.isVerified ? 'Only verified accounts can be made admins' : '';
                  return (
                    <tr key={u._id}>
                      <td>{u.name}{self && <span className="cell-sub">You</span>}</td>
                      <td>
                        {u.email}
                        <span className="cell-sub">{u.isVerified ? 'Verified' : <span className="text-warning">Not verified</span>}</span>
                      </td>
                      <td>{formatDate(u.createdAt)}</td>
                      <td className="num">
                        {u.orderCount > 0
                          ? <Link className="link" to={`/admin/orders?search=${encodeURIComponent(u.email)}`} aria-label={`${u.orderCount} orders by ${u.name}`}>{u.orderCount}</Link>
                          : 0}
                      </td>
                      <td className="num">{formatPrice(u.totalSpent)}</td>
                      <td><span className={`badge ${u.role === 'admin' ? 'badge-info' : ''}`}>{u.role === 'admin' ? 'Admin' : 'Customer'}</span></td>
                      <td className="actions">
                        <button
                          type="button"
                          className={`btn btn-sm ${change.danger ? 'btn-ghost' : 'btn-secondary'}`}
                          disabled={Boolean(blocked)}
                          title={blocked || undefined}
                          aria-label={`${change.label}: ${u.name}`}
                          onClick={() => setPending({ target: u, change })}
                        >
                          {change.label}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-meta">
            <span>Page {result.page} of {result.pages}</span>
            <Pagination page={result.page} pages={result.pages} onChange={(page) => update({ page })} />
          </div>
          <p className="subtle">Spent counts paid orders that were not cancelled or refunded.</p>
        </>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.change.title}
        message={pending?.change.message}
        confirmLabel={pending?.change.label}
        cancelLabel="Go back"
        danger={pending?.change.danger}
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={changeRole}
      />
    </>
  );
};

export default AdminUsers;
