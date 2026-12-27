import React, { useState } from 'react';
import { Search, ShieldCheck, Clock3, CheckCircle2, Circle, AlertCircle, Star, MessageSquare } from 'lucide-react';
import { trackService, submitCustomerReview } from '../lib/customerApi';

type HistoryItem = { status:string; note?:string; createdAt?:string };
type Result = {
  trackingRef:string; customerName:string; serviceName:string; status:string;
  customerVisibleNote?:string; history:HistoryItem[]; canReview?:boolean; reviewSubmitted?:boolean;
};

export default function TrackServicePage() {
  const [reference,setReference]=useState('');
  const [pin,setPin]=useState('');
  const [result,setResult]=useState<Result|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [rating,setRating]=useState(5);
  const [testimonial,setTestimonial]=useState('');
  const [reviewLoading,setReviewLoading]=useState(false);
  const [reviewMessage,setReviewMessage]=useState('');
  const [reviewError,setReviewError]=useState('');

  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();setLoading(true);setError('');setResult(null);setReviewMessage('');setReviewError('');
    try { setResult(await trackService(reference.trim(),pin.trim())); }
    catch(err:any) { setError(err.message||'We could not verify those details.'); }
    finally { setLoading(false); }
  };

  const submitReview=async(e:React.FormEvent)=>{
    e.preventDefault();setReviewLoading(true);setReviewError('');setReviewMessage('');
    try {
      const response=await submitCustomerReview(reference.trim(),pin.trim(),rating,testimonial.trim());
      setReviewMessage(response.message);
      setResult(current=>current?{...current,canReview:false,reviewSubmitted:true}:current);
      setTestimonial('');
    } catch(err:any) { setReviewError(err.message||'Your review could not be submitted.'); }
    finally { setReviewLoading(false); }
  };

  return <div className="min-h-[70vh] bg-gray-50 pt-36 pb-20"><div className="max-w-3xl mx-auto px-4">
    <div className="text-center mb-8"><span className="text-gold-600 font-bold uppercase tracking-widest text-sm">Application updates</span><h1 className="text-3xl sm:text-4xl font-serif font-bold text-primary-900 mt-2">Track Your Service</h1><p className="text-gray-600 mt-3">Enter the tracking reference and private PIN provided by our team.</p></div>
    <form onSubmit={submit} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-8 space-y-4">
      <div><label htmlFor="tracking-ref" className="block text-sm font-semibold text-gray-700 mb-1">Tracking reference</label><input id="tracking-ref" required value={reference} onChange={e=>setReference(e.target.value.toUpperCase())} placeholder="Your SMC tracking reference" className="w-full rounded-xl border border-gray-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-gold-500"/></div>
      <div><label htmlFor="tracking-pin" className="block text-sm font-semibold text-gray-700 mb-1">Private tracking PIN</label><input id="tracking-pin" required inputMode="numeric" minLength={8} maxLength={8} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,8))} placeholder="8-digit PIN" className="w-full rounded-xl border border-gray-200 px-4 py-3 tracking-widest focus:outline-none focus:ring-2 focus:ring-gold-500"/></div>
      <button disabled={loading} className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary-900 text-white py-3 font-bold hover:bg-primary-800 transition-colors disabled:opacity-60"><Search size={18}/>{loading?'Checking…':'Check application status'}</button>
      {error&&<p className="text-sm text-red-600 flex items-center gap-2"><AlertCircle size={16}/>{error}</p>}
    </form>
    {result&&<div className="mt-6 bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:justify-between gap-3 border-b border-gray-100 pb-5"><div><p className="text-xs text-gray-500 uppercase tracking-wider">Applicant</p><h2 className="text-xl font-bold text-primary-900">{result.customerName}</h2><p className="text-sm text-gray-600">{result.serviceName}</p></div><div className="sm:text-right"><p className="text-xs text-gray-500 uppercase tracking-wider">Reference</p><strong className="text-primary-900">{result.trackingRef}</strong><p className="text-sm font-semibold text-gold-600 mt-1">{result.status}</p></div></div>
      {result.customerVisibleNote&&<div className="my-5 rounded-xl bg-amber-50 border border-amber-200 p-4"><p className="text-xs font-bold text-amber-800 uppercase mb-1">Latest update</p><p className="text-sm text-gray-700">{result.customerVisibleNote}</p></div>}
      <h3 className="font-bold text-primary-900 mb-4 flex items-center gap-2"><ShieldCheck size={18}/>Progress history</h3>
      <ol className="space-y-4">{result.history.map((item,i)=><li key={i} className="flex gap-3"><div className="mt-0.5 text-gold-600">{i===result.history.length-1?<CheckCircle2 size={20}/>:<Circle size={20}/>}</div><div className="flex-1"><p className="font-semibold text-primary-900">{item.status}</p>{item.note&&<p className="text-sm text-gray-600 mt-1">{item.note}</p>}{item.createdAt&&<p className="text-xs text-gray-400 mt-1 flex items-center gap-1"><Clock3 size={12}/>{new Date(item.createdAt).toLocaleString()}</p>}</div></li>)}</ol>

      {result.reviewSubmitted&&<div className="mt-8 rounded-xl border border-green-200 bg-green-50 p-4 text-green-800"><p className="font-semibold flex items-center gap-2"><CheckCircle2 size={18}/>Review received</p><p className="text-sm mt-1">You have already submitted feedback for this service. Thank you.</p></div>}
      {result.canReview&&<form onSubmit={submitReview} className="mt-8 border-t border-gray-100 pt-6 space-y-4">
        <div><h3 className="font-bold text-primary-900 flex items-center gap-2"><MessageSquare size={18}/>Share your experience</h3><p className="text-sm text-gray-600 mt-1">Your service is complete. Tell us how we did. Your review will be checked by our team before it appears publicly.</p></div>
        <div><label className="block text-sm font-semibold text-gray-700 mb-2">Your rating</label><div className="flex items-center gap-2">{[1,2,3,4,5].map(value=><button type="button" key={value} onClick={()=>setRating(value)} aria-label={`Rate ${value} out of 5`} className={value<=rating?'text-gold-500':'text-gray-300'}><Star size={28} fill={value<=rating?'currentColor':'none'}/></button>)}<span className="text-sm text-gray-500 ml-2">{rating}/5</span></div></div>
        <div><label htmlFor="review-testimonial" className="block text-sm font-semibold text-gray-700 mb-1">Your testimonial</label><textarea id="review-testimonial" required minLength={10} maxLength={1500} rows={4} value={testimonial} onChange={e=>setTestimonial(e.target.value)} placeholder="Share your experience with Sohibul Minsor Classic..." className="w-full rounded-xl border border-gray-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-gold-500"/><p className="text-xs text-gray-400 text-right">{testimonial.length}/1500</p></div>
        <button disabled={reviewLoading||testimonial.trim().length<10} className="rounded-xl bg-gold-500 px-5 py-3 font-bold text-primary-900 hover:bg-gold-400 transition-colors disabled:opacity-60">{reviewLoading?'Submitting…':'Submit review'}</button>
        {reviewError&&<p className="text-sm text-red-600">{reviewError}</p>}
        {reviewMessage&&<p className="text-sm text-green-700">{reviewMessage}</p>}
      </form>}
    </div>}
  </div></div>;
}
