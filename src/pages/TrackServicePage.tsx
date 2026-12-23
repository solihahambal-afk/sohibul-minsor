import React, { useState } from 'react';
import { Search, ShieldCheck, Clock3, CheckCircle2, Circle, AlertCircle } from 'lucide-react';
import { trackService } from '../lib/customerApi';

type Result = { trackingRef:string; customerName:string; serviceName:string; status:string; customerVisibleNote?:string; history:Array<{status:string;note?:string;createdAt?:string}> };
export default function TrackServicePage() {
  const [reference,setReference]=useState(''); const [pin,setPin]=useState('');
  const [result,setResult]=useState<Result|null>(null); const [loading,setLoading]=useState(false); const [error,setError]=useState('');
  const submit=async(e:React.FormEvent)=>{e.preventDefault();setLoading(true);setError('');setResult(null);try{setResult(await trackService(reference.trim(),pin.trim()));}catch(err:any){setError(err.message||'We could not verify those details.');}finally{setLoading(false);}};
  return <div className="min-h-[70vh] bg-gray-50 pt-32 pb-20"><div className="max-w-3xl mx-auto px-4">
    <div className="text-center mb-8"><span className="text-gold-600 font-bold uppercase tracking-widest text-sm">Application updates</span><h1 className="text-3xl sm:text-4xl font-serif font-bold text-primary-900 mt-2">Track Your Service</h1><p className="text-gray-600 mt-3">Enter the tracking reference and private PIN provided by our team.</p></div>
    <form onSubmit={submit} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-8 space-y-4">
      <div><label className="block text-sm font-semibold text-gray-700 mb-1">Tracking reference</label><input required value={reference} onChange={e=>setReference(e.target.value.toUpperCase())} placeholder="Your SMC tracking reference" className="w-full rounded-xl border border-gray-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-gold-500"/></div>
      <div><label className="block text-sm font-semibold text-gray-700 mb-1">Private tracking PIN</label><input required inputMode="numeric" minLength={8} maxLength={8} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,8))} placeholder="8-digit PIN" className="w-full rounded-xl border border-gray-200 px-4 py-3 tracking-widest focus:outline-none focus:ring-2 focus:ring-gold-500"/></div>
      <button disabled={loading} className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary-900 text-white py-3 font-bold disabled:opacity-60"><Search size={18}/>{loading?'Checking…':'Check application status'}</button>
      {error&&<p className="text-sm text-red-600 flex items-center gap-2"><AlertCircle size={16}/>{error}</p>}
    </form>
    {result&&<div className="mt-6 bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:justify-between gap-3 border-b border-gray-100 pb-5"><div><p className="text-xs text-gray-500 uppercase tracking-wider">Applicant</p><h2 className="text-xl font-bold text-primary-900">{result.customerName}</h2><p className="text-sm text-gray-600">{result.serviceName}</p></div><div className="sm:text-right"><p className="text-xs text-gray-500 uppercase tracking-wider">Reference</p><strong className="text-primary-900">{result.trackingRef}</strong><p className="text-sm font-semibold text-gold-700 mt-1">{result.status}</p></div></div>
      {result.customerVisibleNote&&<div className="my-5 rounded-xl bg-gold-50 border border-gold-100 p-4"><p className="text-xs font-bold text-gold-800 uppercase mb-1">Latest update</p><p className="text-sm text-gray-700">{result.customerVisibleNote}</p></div>}
      <h3 className="font-bold text-primary-900 mb-4 flex items-center gap-2"><ShieldCheck size={18}/>Progress history</h3>
      <ol className="space-y-4">{result.history.map((item,i)=><li key={i} className="flex gap-3"><div className="mt-0.5 text-gold-600">{i===result.history.length-1?<CheckCircle2 size={20}/>:<Circle size={20}/>}</div><div className="flex-1"><p className="font-semibold text-primary-900">{item.status}</p>{item.note&&<p className="text-sm text-gray-600 mt-1">{item.note}</p>}{item.createdAt&&<p className="text-xs text-gray-400 mt-1 flex items-center gap-1"><Clock3 size={12}/>{new Date(item.createdAt).toLocaleString()}</p>}</div></li>)}</ol>
    </div>}
  </div></div>;
}
