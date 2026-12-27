import React, { useEffect, useState } from 'react';
import { Search, UserPlus, ClipboardList, RefreshCw, Copy, CheckCircle2, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminRequest } from '../../lib/customerApi';

const STATUSES = ['Received', 'Under Review', 'Processing', 'Awaiting Documents', 'Approved', 'Successful', 'Rejected', 'Cancelled'];
type Customer = { id: string; customerCode: string; name: string; email?: string; phone: string };
type Application = { id: string; trackingRef: string; customerId: string; customerName: string; serviceName: string; status: string; customerVisibleNote?: string };

export default function AdminCustomers() {
  const [tab, setTab] = useState<'applications' | 'customers'>('applications');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [customerForm, setCustomerForm] = useState({ name: '', phone: '', email: '' });
  const [applicationForm, setApplicationForm] = useState({ customerId: '', serviceName: '' });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [credentials, setCredentials] = useState<{ trackingRef: string; trackingPin: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [c, a] = await Promise.all([
        adminRequest<{customers: Customer[]}>('/api/admin/customers'),
        adminRequest<{applications: Application[]}>('/api/admin/applications'),
      ]);
      setCustomers(c.customers || []); setApplications(a.applications || []);
      setApplicationForm(v => ({...v, customerId: v.customerId || c.customers?.[0]?.id || ''}));
    } catch (e: any) { toast.error(e.message || 'Could not load customer records.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const saveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminRequest('/api/admin/customers', 'POST', customerForm);
      setCustomerForm({name:'',phone:'',email:''}); toast.success('Customer registered.'); await load(); setTab('customers');
    } catch (e: any) { toast.error(e.message || 'Could not save customer.'); }
  };
  const createApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const result = await adminRequest<{trackingRef:string;trackingPin:string}>('/api/admin/applications', 'POST', applicationForm);
      setCredentials(result); setApplicationForm(v => ({...v,serviceName:''}));
      toast.success('Service application created.'); await load(); setTab('applications');
    } catch (e: any) { toast.error(e.message || 'Could not create application.'); }
  };
  const updateStatus = async (item: Application, status: string) => {
    try {
      await adminRequest(`/api/admin/applications/${encodeURIComponent(item.id)}`, 'PATCH', {
        status, customerVisibleNote: notes[item.id] || `Your application status has been updated to ${status}.`,
      });
      toast.success('Application status updated.'); await load();
    } catch (e: any) { toast.error(e.message || 'Could not update application.'); }
  };
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); toast.success('Copied.'); }
    catch { toast.error('Please select and copy the value manually.'); }
  };
  const visibleCustomers = customers.filter(x => [x.name,x.customerCode,x.phone,x.email].join(' ').toLowerCase().includes(search.toLowerCase()));
  const visibleApplications = applications.filter(x => [x.customerName,x.trackingRef,x.serviceName,x.status].join(' ').toLowerCase().includes(search.toLowerCase()));

  return <div className="space-y-6 pb-12">
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div><h1 className="text-3xl font-bold text-primary-900 dark:text-white">Customer Management</h1><p className="text-gray-500 dark:text-gray-400 mt-1">Register customers and keep every service application up to date.</p></div>
      <button onClick={load} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200"><RefreshCw size={16}/> Refresh</button>
    </div>
    <div className="flex gap-2">
      <button onClick={()=>setTab('applications')} className={`px-4 py-2 rounded-xl font-semibold ${tab==='applications'?'bg-primary-900 text-white':'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'}`}><ClipboardList className="inline mr-2" size={17}/>Applications</button>
      <button onClick={()=>setTab('customers')} className={`px-4 py-2 rounded-xl font-semibold ${tab==='customers'?'bg-primary-900 text-white':'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'}`}><Users className="inline mr-2" size={17}/>Customers</button>
    </div>
    {credentials && <div className="rounded-2xl border border-green-200 bg-green-50 dark:bg-green-900/20 dark:border-green-800 p-5 space-y-2">
      <div className="flex items-center gap-2 font-bold text-green-800 dark:text-green-300"><CheckCircle2 size={19}/> Application created</div>
      <p className="text-sm text-green-800 dark:text-green-200">Share both details privately. The PIN is displayed only once.</p>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="bg-white/80 dark:bg-gray-900/50 rounded-xl p-3"><span className="block text-xs text-gray-500">Tracking reference</span><strong>{credentials.trackingRef}</strong><button onClick={()=>copy(credentials.trackingRef)} className="ml-2 text-gold-700"><Copy size={14} className="inline"/> Copy</button></div>
        <div className="bg-white/80 dark:bg-gray-900/50 rounded-xl p-3"><span className="block text-xs text-gray-500">Private PIN</span><strong className="tracking-widest">{credentials.trackingPin}</strong><button onClick={()=>copy(credentials.trackingPin)} className="ml-2 text-gold-700"><Copy size={14} className="inline"/> Copy</button></div>
      </div><button onClick={()=>setCredentials(null)} className="text-sm underline text-green-800 dark:text-green-200">Close</button>
    </div>}
    <div className="grid lg:grid-cols-3 gap-5">
      <form onSubmit={saveCustomer} className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-2xl p-5 space-y-3">
        <h2 className="font-bold text-primary-900 dark:text-white flex items-center gap-2"><UserPlus size={18}/> Register customer</h2>
        <input required value={customerForm.name} onChange={e=>setCustomerForm({...customerForm,name:e.target.value})} placeholder="Full name" className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-sm text-primary-900 dark:text-white"/>
        <input required value={customerForm.phone} onChange={e=>setCustomerForm({...customerForm,phone:e.target.value})} placeholder="Phone number" className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-sm text-primary-900 dark:text-white"/>
        <input type="email" value={customerForm.email} onChange={e=>setCustomerForm({...customerForm,email:e.target.value})} placeholder="Email (optional)" className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-sm text-primary-900 dark:text-white"/>
        <button className="w-full bg-gold-500 text-primary-900 font-bold rounded-xl py-2.5">Save customer</button>
      </form>
      <form onSubmit={createApplication} className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-2xl p-5 space-y-3 lg:col-span-2">
        <h2 className="font-bold text-primary-900 dark:text-white flex items-center gap-2"><ClipboardList size={18}/> Open a service application</h2>
        <select required value={applicationForm.customerId} onChange={e=>setApplicationForm({...applicationForm,customerId:e.target.value})} className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-3 py-2.5 text-sm text-primary-900 dark:text-white"><option value="">Select customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name} — {c.customerCode}</option>)}</select>
        <input required value={applicationForm.serviceName} onChange={e=>setApplicationForm({...applicationForm,serviceName:e.target.value})} placeholder="Service (e.g. Umrah, visa processing, flight booking)" className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-sm text-primary-900 dark:text-white"/>
        <button disabled={!customers.length} className="bg-primary-900 text-white font-bold rounded-xl px-5 py-2.5 disabled:opacity-50">Create tracking reference</button>
        {!customers.length && <p className="text-xs text-amber-700">Register a customer first.</p>}
      </form>
    </div>
    <div className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between"><h2 className="font-bold text-primary-900 dark:text-white">{tab==='applications'?'Service applications':'Customer records'}</h2><div className="relative w-full sm:max-w-sm"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search records..." className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-sm text-primary-900 dark:text-white"/></div></div>
      {loading?<div className="p-10 text-center text-gray-500">Loading records…</div>:tab==='customers'?
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-gray-50 dark:bg-gray-900 text-gray-500"><tr><th className="text-left p-4">Customer</th><th className="text-left p-4">Customer ID</th><th className="text-left p-4">Phone</th><th className="text-left p-4">Email</th></tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gray-700">{visibleCustomers.map(c=><tr key={c.id}><td className="p-4 font-semibold text-primary-900 dark:text-white">{c.name}</td><td className="p-4">{c.customerCode}</td><td className="p-4">{c.phone}</td><td className="p-4">{c.email||'—'}</td></tr>)}{!visibleCustomers.length&&<tr><td colSpan={4} className="p-8 text-center text-gray-500">No customer records yet.</td></tr>}</tbody></table></div>:
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-gray-50 dark:bg-gray-900 text-gray-500"><tr><th className="text-left p-4">Customer / Reference</th><th className="text-left p-4">Service</th><th className="text-left p-4">Status</th><th className="text-left p-4 min-w-56">Customer update</th></tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gray-700">{visibleApplications.map(a=><tr key={a.id} className="align-top"><td className="p-4"><strong className="block text-primary-900 dark:text-white">{a.customerName}</strong><span className="text-xs text-gray-500">{a.trackingRef}</span></td><td className="p-4">{a.serviceName}</td><td className="p-4"><select value={a.status} onChange={e=>updateStatus(a,e.target.value)} className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1 text-xs text-primary-900 dark:text-white">{STATUSES.map(s=><option key={s}>{s}</option>)}</select></td><td className="p-4"><input value={notes[a.id]??a.customerVisibleNote??''} onChange={e=>setNotes({...notes,[a.id]:e.target.value})} placeholder="Note shown to customer" className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1.5 text-xs text-primary-900 dark:text-white"/><button type="button" onClick={()=>updateStatus(a,a.status)} className="mt-2 rounded-lg bg-gold-500 px-3 py-1.5 text-xs font-semibold text-primary-900">Save customer update</button><p className="text-[11px] text-gray-400 mt-1">Changing status also saves this note.</p></td></tr>)}{!visibleApplications.length&&<tr><td colSpan={4} className="p-8 text-center text-gray-500">No applications yet.</td></tr>}</tbody></table></div>}
    </div>
  </div>;
}
