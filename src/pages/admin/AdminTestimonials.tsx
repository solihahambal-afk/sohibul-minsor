import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Star,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  Clock3,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ImageUpload from '../../components/ImageUpload';
import { apiClient } from '../../lib/apiClient';
import { adminRequest } from '../../lib/customerApi';

interface Testimonial {
  id: string;
  author: string;
  role: string | null;
  content: string;
  rating: string;
  avatarUrl: string | null;
  isPublished: boolean;
  createdAt?: string;
  created_at?: string;
  sourceReviewId?: string;
}

interface CustomerReview {
  id: string;
  author: string;
  serviceName: string;
  rating: number;
  testimonial: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  trackingRef: string;
  submittedAt?: string;
}

export default function AdminTestimonials() {
  const [activeTab, setActiveTab] = useState<'testimonials' | 'reviews'>('testimonials');
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editingItem, setEditingItem] = useState<Testimonial | null>(null);
  const [items, setItems] = useState<Testimonial[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [formData, setFormData] = useState<Partial<Testimonial>>({
    rating: '5',
    isPublished: true,
  });

  // Submitted customer reviews moderation state
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewFilter, setReviewFilter] = useState<'Pending' | 'Approved' | 'Rejected' | 'All'>('Pending');
  const [busyReviewId, setBusyReviewId] = useState<string | null>(null);

  useEffect(() => {
    setIsLoading(true);
    const unsubscribe = apiClient
      .from('testimonials')
      .select('*')
      .subscribe(({ data, error }) => {
        setIsLoading(false);
        if (error) {
          console.error('Error fetching testimonials:', error);
        } else if (data) {
          setItems(
            [...data].sort(
              (a, b) =>
                new Date(b.created_at || b.createdAt || 0).getTime() -
                new Date(a.created_at || a.createdAt || 0).getTime()
            )
          );
        }
      });
    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const loadReviews = async () => {
    setReviewsLoading(true);
    try {
      const response = await adminRequest<{ reviews: CustomerReview[] }>('/api/admin/customer-reviews');
      setReviews(response.reviews || []);
    } catch (error: any) {
      console.error('Error fetching customer reviews:', error);
    } finally {
      setReviewsLoading(false);
    }
  };

  useEffect(() => {
    loadReviews();
  }, []);

  const moderateReview = async (review: CustomerReview, status: 'Approved' | 'Rejected') => {
    setBusyReviewId(review.id);
    try {
      await adminRequest(`/api/admin/customer-reviews/${encodeURIComponent(review.id)}`, 'PATCH', { status });
      toast.success(status === 'Approved' ? 'Review approved and published to testimonials.' : 'Review rejected.');
      await loadReviews();
    } catch (error: any) {
      toast.error(error.message || 'Could not update review.');
    } finally {
      setBusyReviewId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await apiClient.from('testimonials').delete().eq('id', id);
      if (error) throw error;
      toast.success('Testimonial deleted successfully');
    } catch (err: any) {
      toast.error('Failed to delete testimonial');
    }
  };

  const handleTogglePublish = async (id: string, currentStatus: boolean) => {
    try {
      const { error } = await apiClient
        .from('testimonials')
        .update({ isPublished: !currentStatus })
        .eq('id', id);
      if (error) throw error;
      toast.success(currentStatus ? 'Testimonial unpublished' : 'Testimonial published');
    } catch (err: any) {
      toast.error('Failed to update status');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.author || !formData.content) {
      toast.error('Please fill all required fields');
      return;
    }

    try {
      const dataToSave = {
        author: formData.author,
        role: formData.role || null,
        content: formData.content,
        rating: formData.rating || '5',
        avatarUrl: formData.avatarUrl || null,
        isPublished: formData.isPublished ?? true,
      };

      if (editingItem) {
        const { error } = await apiClient.from('testimonials').update(dataToSave).eq('id', editingItem.id);
        if (error) throw error;
        toast.success('Testimonial updated successfully');
      } else {
        const { error } = await apiClient.from('testimonials').insert([dataToSave]);
        if (error) throw error;
        toast.success('Testimonial added successfully');
      }

      setView('list');
      setEditingItem(null);
      setFormData({ rating: '5', isPublished: true });
    } catch (err: any) {
      toast.error('Failed to save testimonial');
      console.error(err);
    }
  };

  const filteredItems = items.filter(
    (item) =>
      (item.author || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.content || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const reviewCounts = useMemo(
    () => ({
      Pending: reviews.filter((r) => r.status === 'Pending').length,
      Approved: reviews.filter((r) => r.status === 'Approved').length,
      Rejected: reviews.filter((r) => r.status === 'Rejected').length,
    }),
    [reviews]
  );

  const filteredReviews = useMemo(
    () =>
      reviews.filter(
        (review) =>
          (reviewFilter === 'All' || review.status === reviewFilter) &&
          [review.author, review.serviceName, review.trackingRef, review.testimonial]
            .join(' ')
            .toLowerCase()
            .includes(reviewSearch.toLowerCase())
      ),
    [reviews, reviewFilter, reviewSearch]
  );

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-primary-900 dark:text-white font-serif mb-1">
            Testimonials & Reviews
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            Manage published testimonials and approve customer reviews submitted via tracking.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {activeTab === 'reviews' ? (
            <button
              onClick={loadReviews}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              <RefreshCw size={16} />
              Refresh
            </button>
          ) : view === 'list' ? (
            <button
              onClick={() => {
                setEditingItem(null);
                setFormData({ rating: '5', isPublished: true });
                setView('form');
              }}
              className="flex items-center px-5 py-2.5 bg-gold-500 text-white rounded-xl hover:bg-gold-600 transition-colors shadow-lg hover:shadow-xl font-medium"
            >
              <Plus size={20} className="mr-2" />
              Add Testimonial
            </button>
          ) : (
            <button
              onClick={() => setView('list')}
              className="px-5 py-2.5 border-2 border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-gray-600 dark:text-gray-300"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* Unified Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setActiveTab('testimonials')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
            activeTab === 'testimonials'
              ? 'bg-primary-900 text-white'
              : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
          }`}
        >
          Published & Draft Testimonials ({items.length})
        </button>
        <button
          onClick={() => {
            setActiveTab('reviews');
            setView('list');
          }}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors inline-flex items-center gap-2 ${
            activeTab === 'reviews'
              ? 'bg-primary-900 text-white'
              : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
          }`}
        >
          Customer Review Queue
          {reviewCounts.Pending > 0 && (
            <span className="inline-flex items-center justify-center px-2 py-0.5 text-xs font-bold rounded-full bg-gold-500 text-primary-900">
              {reviewCounts.Pending}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'reviews' ? (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            {(['Pending', 'Approved', 'Rejected'] as const).map((status) => (
              <button
                key={status}
                onClick={() => setReviewFilter(status)}
                className={`text-left rounded-2xl border p-4 transition-colors ${
                  reviewFilter === status
                    ? 'border-gold-500 bg-amber-50 dark:bg-amber-900/20'
                    : 'border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800'
                }`}
              >
                <p className="text-sm text-gray-500 dark:text-gray-400">{status}</p>
                <p className="text-2xl font-bold text-primary-900 dark:text-white">{reviewCounts[status]}</p>
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <div className="flex gap-2 flex-wrap">
                {(['Pending', 'Approved', 'Rejected', 'All'] as const).map((status) => (
                  <button
                    key={status}
                    onClick={() => setReviewFilter(status)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      reviewFilter === status
                        ? 'bg-primary-900 text-white'
                        : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-200'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:max-w-sm">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={reviewSearch}
                  onChange={(e) => setReviewSearch(e.target.value)}
                  placeholder="Search submitted reviews..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-sm text-primary-900 dark:text-white"
                />
              </div>
            </div>

            {reviewsLoading ? (
              <div className="p-10 text-center text-gray-500">Loading customer reviews…</div>
            ) : filteredReviews.length === 0 ? (
              <div className="p-10 text-center text-gray-500">No customer reviews in this view.</div>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-700">
                {filteredReviews.map((review) => (
                  <article key={review.id} className="p-5 sm:p-6 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div>
                        <h2 className="font-bold text-primary-900 dark:text-white">
                          {review.author || 'Verified customer'}
                        </h2>
                        <p className="text-xs text-gray-500">
                          {review.serviceName} · {review.trackingRef}
                        </p>
                        <p className="text-xs text-gray-400 mt-1">
                          {review.submittedAt ? new Date(review.submittedAt).toLocaleString() : 'Date unavailable'}
                        </p>
                      </div>
                      <span
                        className={`self-start rounded-full px-3 py-1 text-xs font-semibold ${
                          review.status === 'Approved'
                            ? 'bg-green-100 text-green-700'
                            : review.status === 'Rejected'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {review.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-gold-500">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          size={16}
                          fill={n <= Number(review.rating) ? 'currentColor' : 'none'}
                          className={n <= Number(review.rating) ? '' : 'text-gray-300'}
                        />
                      ))}
                    </div>
                    <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200 whitespace-pre-wrap">
                      {review.testimonial}
                    </p>
                    {review.status === 'Pending' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          disabled={busyReviewId === review.id}
                          onClick={() => moderateReview(review, 'Approved')}
                          className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          <CheckCircle2 size={16} />
                          {busyReviewId === review.id ? 'Saving…' : 'Approve & publish'}
                        </button>
                        <button
                          disabled={busyReviewId === review.id}
                          onClick={() => moderateReview(review, 'Rejected')}
                          className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 disabled:opacity-50"
                        >
                          <XCircle size={16} />
                          Reject
                        </button>
                      </div>
                    )}
                    {review.status === 'Approved' && (
                      <p className="text-xs text-green-700 flex items-center gap-1">
                        <ShieldCheck size={14} />
                        Published in website testimonials
                      </p>
                    )}
                    {review.status === 'Rejected' && (
                      <p className="text-xs text-gray-500 flex items-center gap-1">
                        <Clock3 size={14} />
                        Not published
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : view === 'list' ? (
        <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
          <div className="p-6 border-b border-gray-100 dark:border-gray-700">
            <div className="relative max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
              <input
                type="text"
                placeholder="Search testimonials..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-gold-500 text-primary-900 dark:text-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-gray-50 dark:bg-gray-900/50">
                <tr>
                  <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-400">Author</th>
                  <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-400">Content</th>
                  <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-400">Rating</th>
                  <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-400">Status</th>
                  <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-400 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-gray-500">
                      <div className="flex justify-center items-center">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gold-500"></div>
                      </div>
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-gray-500">
                      No testimonials found
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => (
                    <motion.tr
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      key={item.id}
                      className="hover:bg-gray-50 dark:hover:bg-gray-900/50 transition-colors"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center">
                          {item.avatarUrl ? (
                            <img src={item.avatarUrl} alt={item.author} className="w-10 h-10 rounded-full object-cover mr-3" />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center mr-3">
                              <span className="text-primary-700 dark:text-primary-300 font-medium text-sm">
                                {(item.author || 'C').charAt(0)}
                              </span>
                            </div>
                          )}
                          <div>
                            <div className="font-medium text-primary-900 dark:text-white">{item.author}</div>
                            {item.role && <div className="text-sm text-gray-500">{item.role}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-sm text-gray-600 dark:text-gray-400 line-clamp-2 max-w-md">
                          {item.content}
                        </p>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center text-gold-500">
                          <Star size={16} className="fill-current mr-1" />
                          <span className="text-sm font-medium">{item.rating}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-medium ${
                            item.isPublished
                              ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                              : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
                          }`}
                        >
                          {item.isPublished ? 'Published' : 'Draft'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end space-x-2">
                          <button
                            onClick={() => handleTogglePublish(item.id, item.isPublished)}
                            className="p-2 text-gray-400 hover:text-primary-600 bg-gray-50 dark:bg-gray-800 hover:bg-primary-50 dark:hover:bg-primary-900/30 rounded-lg transition-colors"
                            title={item.isPublished ? 'Unpublish' : 'Publish'}
                          >
                            {item.isPublished ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                          <button
                            onClick={() => {
                              setEditingItem(item);
                              setFormData({
                                author: item.author,
                                role: item.role,
                                content: item.content,
                                rating: item.rating,
                                avatarUrl: item.avatarUrl,
                                isPublished: item.isPublished,
                              });
                              setView('form');
                            }}
                            className="p-2 text-gray-400 hover:text-gold-600 bg-gray-50 dark:bg-gray-800 hover:bg-gold-50 dark:hover:bg-gold-900/30 rounded-lg transition-colors"
                          >
                            <Edit2 size={18} />
                          </button>
                          <button
                            onClick={() => handleDelete(item.id)}
                            className="p-2 text-gray-400 hover:text-red-600 bg-gray-50 dark:bg-gray-800 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white dark:bg-gray-800 rounded-3xl p-8 shadow-sm border border-gray-100 dark:border-gray-700"
        >
          <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Author Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.author || ''}
                  onChange={(e) => setFormData({ ...formData, author: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-gold-500 text-primary-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Role / Designation
                </label>
                <input
                  type="text"
                  value={formData.role || ''}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  placeholder="e.g. Hajj Pilgrim 2023"
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-gold-500 text-primary-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Avatar Image
                </label>
                <ImageUpload
                  value={formData.avatarUrl || ''}
                  onChange={(url) => setFormData({ ...formData, avatarUrl: url })}
                  folder="avatars"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Rating</label>
                <select
                  value={formData.rating || '5'}
                  onChange={(e) => setFormData({ ...formData, rating: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-gold-500 text-primary-900 dark:text-white"
                >
                  <option value="5">5 Stars</option>
                  <option value="4">4 Stars</option>
                  <option value="3">3 Stars</option>
                  <option value="2">2 Stars</option>
                  <option value="1">1 Star</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Testimonial Content *
              </label>
              <textarea
                required
                rows={4}
                value={formData.content || ''}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-gold-500 text-primary-900 dark:text-white resize-none"
              ></textarea>
            </div>

            <div className="flex items-center">
              <input
                type="checkbox"
                id="isPublished"
                checked={formData.isPublished !== false}
                onChange={(e) => setFormData({ ...formData, isPublished: e.target.checked })}
                className="w-4 h-4 text-gold-500 bg-gray-100 border-gray-300 rounded focus:ring-gold-500 dark:focus:ring-gold-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600"
              />
              <label htmlFor="isPublished" className="ml-2 text-sm font-medium text-gray-900 dark:text-gray-300">
                Publish immediately
              </label>
            </div>

            <div className="flex justify-end pt-6 border-t border-gray-100 dark:border-gray-700">
              <button
                type="submit"
                className="px-8 py-3 bg-gold-500 text-white font-medium rounded-xl hover:bg-gold-600 transition-colors shadow-lg shadow-gold-500/30"
              >
                {editingItem ? 'Update Testimonial' : 'Save Testimonial'}
              </button>
            </div>
          </form>
        </motion.div>
      )}
    </div>
  );
}
