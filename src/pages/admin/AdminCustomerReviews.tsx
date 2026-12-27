import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, RefreshCw, Search, ShieldCheck, Star, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminRequest } from '../../lib/customerApi';

type Review = {
  id:string; author:string; serviceName:string; rating:number; testimonial:string;
  status:'Pending'|'Approved'|'Rejected'; trackingRef:string; submittedAt?:string;
};

export default function AdminCustomerReviews() {
  const [reviews,setReviews]=useState<Review[]>([]);
  const [loading,setLoading]=useState(true);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('Pending');
  const [busy,setBusy]=useState<string|null>(null);

  const load=async()=>{
    setLoading(true);
    try {
      const response=await adminRequest<{reviews:Review[]}>('/api/admin/customer-reviews');
      setReviews(response.reviews||[]);
    } catch(error:any) { toast.error(error.message||'Could not load customer reviews.'); }
    finally { setLoading(false); }
  };
  useEffect(()=>{load();},[]);

  const moderate=async(review:Review,status:'Approved'|'Rejected')=>{
    setBusy(review.id);
    try {
      await adminRequest(`/api/admin/customer-reviews/${encodeURIComponent(review.id)}`,'PATCH',{status});
      toast.success(status==='Approved'?'Review approved and published.':'Review rejected.');
      await load();
    } catch(error:any) { toast.error(error.message||'Could not update review.'); }
    finally { setBusy(null); }
  };

  const filtered=useMemo(()=>reviews.filter(review=>
    (filter==='All'||review.status===filter) &&
    [review.author,review.serviceName,review.trackingRef,review.testimonial].join(' ').toLowerCase().includes(search.toLowerCase())
  ),[reviews,filter,search]);

  const counts={Pending:reviews.filter(r=>r.status==='Pending').length,Approved:reviews.filter(r=>r.status==='Approved').length,Rejected:reviews.filter(r=>r.status==='Rejected').length};

  return <div className="space-y-6 pb-12">
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div><h1 className="text-3xl font-bold text-primary-900 dark:text-white">Customer Reviews</h1><p className="text-gray-500 dark:text-gray-400 mt-1">Review customer feedback before it appears on the public website.</p></div>
      <button onClick={load} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200"><RefreshCw size={16}/>Refresh</button>
    </div>
    <div className="grid sm:grid-cols-3 gap-3">
      {(['Pending','Approved','Rejected'] as const).map(status=><button key={status} onClick={()=>setFilter(status)} className={`text-left rounded-2xl border p-4 ${filter===status?'border-gold-400 bg-gold-50 dark:bg-gold-900/20':'border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800'}`}><p className="text-sm text-gray-500 dark:text-gray-400">{status}</p><p className="text-2xl font-bold text-primary-900 dark:text-white">{counts[status]}</p></button>)}
    </div>
    <div className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex gap-2 flex-wrap">{['Pending','Approved','Rejected','All'].map(status=><button key={status} onClick={()=>setFilter(status)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${filter===status?'bg-primary-900 text-white':'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-200'}`}>{status}</button>)}</div>
        <div className="relative w-full sm:max-w-sm"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search reviews..." className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-sm text-primary-900 dark:text-white"/></div>
      </div>
      {loading?<div className="p-10 text-center text-gray-500">Loading customer reviews…</div>:filtered.length===0?<div className="p-10 text-center text-gray-500">No reviews in this view.</div>:
        <div className="divide-y divide-gray-100 dark:divide-gray-700">{filtered.map(review=><article key={review.id} className="p-5 sm:p-6 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
            <div><h2 className="font-bold text-primary-900 dark:text-white">{review.author||'Verified customer'}</h2><p className="text-xs text-gray-500">{review.serviceName} · {review.trackingRef}</p><p className="text-xs text-gray-400 mt-1">{review.submittedAt?new Date(review.submittedAt).toLocaleString():'Date unavailable'}</p></div>
            <span className={`self-start rounded-full px-3 py-1 text-xs font-semibold ${review.status==='Approved'?'bg-green-100 text-green-700':review.status==='Rejected'?'bg-red-100 text-red-700':'bg-amber-100 text-amber-700'}`}>{review.status}</span>
          </div>
          <div className="flex items-center gap-1 text-gold-500">{[1,2,3,4,5].map(n=><Star key={n} size={16} fill={n<=Number(review.rating)?'currentColor':'none'} className={n<=Number(review.rating)?'':'text-gray-300'}/>)}</div>
          <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200 whitespace-pre-wrap">{review.testimonial}</p>
          {review.status==='Pending'&&<div className="flex flex-wrap gap-2 pt-1">
            <button disabled={busy===review.id} onClick={()=>moderate(review,'Approved')} className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><CheckCircle2 size={16}/>{busy===review.id?'Saving…':'Approve & publish'}</button>
            <button disabled={busy===review.id} onClick={()=>moderate(review,'Rejected')} className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 disabled:opacity-50"><XCircle size={16}/>Reject</button>
          </div>}
          {review.status==='Approved'&&<p className="text-xs text-green-700 flex items-center gap-1"><ShieldCheck size={14}/>Published in website testimonials</p>}
          {review.status==='Rejected'&&<p className="text-xs text-gray-500 flex items-center gap-1"><Clock3 size={14}/>Not published</p>}
        </article>)}</div>}
    </div>
  </div>;
}
