import { useState } from 'react';
import { api, qs } from '../api.ts';
import { href } from '../router.ts';
import { downloadCsv, Empty, ErrorBox, ExportButton, Loading, PageHead, Pill, useApp, useLoad } from '../ui.tsx';

interface Contact { id: number; number: string; name: string; address: string; city: string; state: string; zip: string; phone: string; email?: string; terms?: string; tax_id?: string; is_1099?: number }

export function Contacts({ kind }: { kind: 'vendors' | 'customers' }) {
  const { store } = useApp();
  const [q, setQ] = useState('');
  const list = useLoad(() => api<Contact[]>(`/stores/${store.id}/${kind}${qs({ q: kind === 'customers' ? q : undefined })}`), [store.id, kind, kind === 'customers' ? q : '']);
  const rows = (list.data ?? []).filter((c) => kind === 'customers' || !q || `${c.number} ${c.name}`.toLowerCase().includes(q.toLowerCase()));
  const vendors = kind === 'vendors';
  const apAccount = vendors ? '300' : '220';
  return (
    <div className="page">
      <PageHead title={vendors ? 'Vendors' : 'Customers'} sub={vendors ? 'Vendor numbers are the control numbers on accounts payable.' : 'Customer numbers are the control numbers on receivables.'}
        actions={list.data && <ExportButton onClick={() => downloadCsv(`${kind}.csv`, vendors ? ['Number', 'Name', 'Address', 'City', 'State', 'ZIP', 'Phone', 'Terms', 'Tax ID', '1099'] : ['Number', 'Name', 'Address', 'City', 'State', 'ZIP', 'Phone', 'Email'],
          rows.map((c) => vendors ? [c.number, c.name, c.address, c.city, c.state, c.zip, c.phone, c.terms ?? '', c.tax_id ?? '', c.is_1099 ? 'Y' : 'N'] : [c.number, c.name, c.address, c.city, c.state, c.zip, c.phone, c.email ?? '']))} />} />
      <div className="toolbar"><input className="search" placeholder={`Find a ${vendors ? 'vendor' : 'customer'}: number, name${vendors ? '' : ', phone'}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" /></div>
      <ErrorBox error={list.error} />
      {!list.data ? <Loading /> : !rows.length ? <Empty title={`No ${kind} yet.`}>{list.data.length ? 'Nothing matches.' : <>They come over with your files in the <a href={href('switch')}>Switch Center</a>.</>}</Empty> : (
        <table className="grid">
          <thead><tr><th>Number</th><th>Name</th><th>Address</th><th>Phone</th>{vendors ? <><th>Terms</th><th>1099</th></> : <th>Email</th>}</tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td><a href={href('gl', { account: apAccount, control: c.number, from: '2000-01-01' })} title="Activity for this control number">{c.number}</a></td>
                <td>{c.name}</td>
                <td className="muted">{[c.address, c.city, c.state, c.zip].filter(Boolean).join(', ')}</td>
                <td>{c.phone}</td>
                {vendors ? <><td>{c.terms}</td><td>{c.is_1099 ? <Pill tone="info">1099</Pill> : ''}</td></> : <td className="muted">{c.email}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
