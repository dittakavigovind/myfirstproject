"use client";

import { useEffect, useState } from 'react';
import API from '../../../lib/api';
import { useAuth } from '../../../context/AuthContext';
import { useRouter } from 'next/navigation';
import { Trash2, Edit, Plus, X, Upload, Calendar, Repeat } from 'lucide-react';

const DAYS_OF_WEEK = [
    { value: 1, label: 'Monday', short: 'Mon' },
    { value: 2, label: 'Tuesday', short: 'Tue' },
    { value: 3, label: 'Wednesday', short: 'Wed' },
    { value: 4, label: 'Thursday', short: 'Thu' },
    { value: 5, label: 'Friday', short: 'Fri' },
    { value: 6, label: 'Saturday', short: 'Sat' },
    { value: 0, label: 'Sunday', short: 'Sun' }
];

const formatDateLabel = (dateVal) => {
    if (!dateVal) return '';
    return new Date(dateVal).toLocaleDateString('en-IN', {
        timeZone: 'UTC',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });
};

export default function AdminDailyBlessings() {
    const { user } = useAuth();
    const router = useRouter();
    const [blessings, setBlessings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [view, setView] = useState('list'); // 'list' | 'form'
    
    const [formData, setFormData] = useState({
        _id: null,
        title: "Today's Divine Blessing",
        greeting: "Good Morning 🙏",
        deityName: "",
        message: "",
        mantra: "",
        language: "English",
        imageUrl: "",
        shareImageUrl: "",
        scheduleType: "dateRange",
        daysOfWeek: [],
        startDate: "",
        endDate: "",
        priority: 0,
        isSpecialOccasion: false,
        occasion: "",
        status: "Draft"
    });

    useEffect(() => {
        if (user && ['admin', 'manager'].includes(user.role)) {
            fetchBlessings();
        } else if (user && !['admin', 'manager'].includes(user.role)) {
            router.push('/');
        }
    }, [user]);

    const fetchBlessings = async () => {
        try {
            const res = await API.get('/daily-blessing');
            setBlessings(res.data.data);
            setError(null);
        } catch (err) {
            console.error(err);
            setError(err.response?.data?.message || 'Failed to fetch blessings');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id) => {
        if (!confirm('Are you sure you want to delete this blessing?')) return;
        try {
            await API.delete(`/daily-blessing/${id}`);
            alert('Blessing Deleted');
            fetchBlessings();
        } catch (err) {
            alert('Failed to delete blessing');
        }
    };

    const handleEdit = (blessing) => {
        const scheduleType = blessing.scheduleType === 'dayWise' ? 'dayWise' : 'dateRange';
        setFormData({
            _id: blessing._id,
            title: blessing.title || "Today's Divine Blessing",
            greeting: blessing.greeting || "Good Morning 🙏",
            deityName: blessing.deityName || "",
            message: blessing.message || "",
            mantra: blessing.mantra || "",
            language: blessing.language || "English",
            imageUrl: blessing.imageUrl || "",
            shareImageUrl: blessing.shareImageUrl || "",
            scheduleType,
            daysOfWeek: scheduleType === 'dayWise' && Array.isArray(blessing.daysOfWeek) ? blessing.daysOfWeek : [],
            startDate: scheduleType === 'dateRange' && blessing.startDate ? new Date(blessing.startDate).toISOString().split('T')[0] : '',
            endDate: scheduleType === 'dateRange' && blessing.endDate ? new Date(blessing.endDate).toISOString().split('T')[0] : '',
            priority: blessing.priority ?? 0,
            isSpecialOccasion: Boolean(blessing.isSpecialOccasion),
            occasion: blessing.occasion || "",
            status: blessing.status || "Draft"
        });
        setView('form');
    };

    const handleCreateNew = () => {
        const todayStr = new Date().toISOString().split('T')[0];
        setFormData({
            _id: null,
            title: "Today's Divine Blessing",
            greeting: "Good Morning 🙏",
            deityName: "",
            message: "",
            mantra: "",
            language: "English",
            imageUrl: "",
            shareImageUrl: "",
            scheduleType: "dateRange",
            daysOfWeek: [],
            startDate: todayStr,
            endDate: todayStr,
            priority: 0,
            isSpecialOccasion: false,
            occasion: "",
            status: "Draft"
        });
        setView('form');
    };

    const selectScheduleType = (type) => {
        setFormData(prev => {
            if (type === 'dayWise') {
                return {
                    ...prev,
                    scheduleType: 'dayWise',
                    startDate: '',
                    endDate: ''
                };
            }
            const todayStr = new Date().toISOString().split('T')[0];
            return {
                ...prev,
                scheduleType: 'dateRange',
                daysOfWeek: [],
                startDate: prev.startDate || todayStr,
                endDate: prev.endDate || todayStr
            };
        });
    };

    const toggleDayOfWeek = (dayValue) => {
        setFormData(prev => {
            const currentDays = prev.scheduleType === 'dayWise' ? (prev.daysOfWeek || []) : [];
            const exists = currentDays.includes(dayValue);
            const nextDays = exists
                ? currentDays.filter(d => d !== dayValue)
                : [...currentDays, dayValue];
            return {
                ...prev,
                scheduleType: 'dayWise',
                daysOfWeek: nextDays,
                startDate: '',
                endDate: ''
            };
        });
    };

    const handleDateInputChange = (field, value) => {
        setFormData(prev => ({
            ...prev,
            scheduleType: 'dateRange',
            daysOfWeek: [],
            [field]: value
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (formData.scheduleType === 'dayWise') {
            if (!formData.daysOfWeek || formData.daysOfWeek.length === 0) {
                alert('Please select at least one day (Monday to Sunday) for Day Wise schedule.');
                return;
            }
        } else {
            if (!formData.startDate || !formData.endDate) {
                alert('Please select both Start Date and End Date.');
                return;
            }
            if (formData.startDate > formData.endDate) {
                alert('Start Date must be on or before End Date.');
                return;
            }
        }

        const payload = {
            title: formData.title,
            greeting: formData.greeting,
            deityName: formData.deityName,
            message: formData.message,
            mantra: formData.mantra,
            language: formData.language,
            imageUrl: formData.imageUrl,
            shareImageUrl: formData.shareImageUrl,
            priority: formData.priority ?? 0,
            isSpecialOccasion: Boolean(formData.isSpecialOccasion),
            occasion: formData.isSpecialOccasion ? formData.occasion : '',
            status: formData.status,
            scheduleType: formData.scheduleType,
            daysOfWeek: formData.scheduleType === 'dayWise' ? formData.daysOfWeek : [],
            startDate: formData.scheduleType === 'dateRange' ? formData.startDate : null,
            endDate: formData.scheduleType === 'dateRange' ? formData.endDate : null
        };

        try {
            if (formData._id) {
                await API.put(`/daily-blessing/${formData._id}`, payload);
                alert('Blessing updated successfully');
            } else {
                await API.post('/daily-blessing', payload);
                alert('Blessing created successfully');
            }
            setView('list');
            fetchBlessings();
        } catch (err) {
            console.error(err);
            alert(err.response?.data?.message || 'Failed to save blessing');
        }
    };

    const uploadImage = async (e, field) => {
        const file = e.target.files[0];
        if (!file) return;
        
        const fd = new FormData();
        fd.append('file', file);
        
        try {
            const res = await API.post('/upload', fd, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setFormData(prev => ({
                ...prev,
                [field]: res.data.filePath,
                // Automatically set share image same as main if not set
                ...(field === 'imageUrl' && !prev.shareImageUrl ? { shareImageUrl: res.data.filePath } : {})
            }));
        } catch (err) {
            console.error(err);
            alert('Image upload failed');
        }
    };

    if (!user || !['admin', 'manager'].includes(user.role)) return null;

    return (
        <div className="w-full max-w-7xl mx-auto space-y-8 p-8">
            <div className="flex justify-between items-center bg-white p-4 rounded-xl shadow-sm border border-slate-100">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Daily Divine Blessings</h1>
                    <p className="text-sm text-slate-500">Manage daily blessings and shareable images</p>
                </div>
                {view === 'list' ? (
                    <button onClick={handleCreateNew} className="bg-astro-navy text-white px-5 py-2.5 rounded-xl font-medium shadow-sm hover:shadow-md hover:bg-slate-800 transition flex items-center gap-2">
                        <Plus size={18} /> Create Blessing
                    </button>
                ) : (
                    <button onClick={() => setView('list')} className="bg-slate-200 text-slate-700 px-5 py-2.5 rounded-xl font-medium shadow-sm hover:bg-slate-300 transition flex items-center gap-2">
                        <X size={18} /> Cancel
                    </button>
                )}
            </div>

            {view === 'list' && (
                <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                    {error && <div className="p-4 bg-red-50 text-red-700 text-center border-b border-red-100">{error}</div>}

                    <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-xs border-b border-slate-100">
                            <tr>
                                <th className="p-4">Image</th>
                                <th className="p-4">Deity</th>
                                <th className="p-4">Status</th>
                                <th className="p-4">Schedule</th>
                                <th className="p-4">Occasion</th>
                                <th className="p-4">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {blessings.map(b => {
                                const isDayWise = b.scheduleType === 'dayWise';
                                const selectedDays = isDayWise
                                    ? DAYS_OF_WEEK.filter(d => (b.daysOfWeek || []).includes(d.value))
                                    : [];

                                return (
                                <tr key={b._id} className="hover:bg-slate-50/80 transition duration-200">
                                    <td className="p-4">
                                        <img src={b.imageUrl} alt={b.deityName} className="w-12 h-12 rounded object-cover border" />
                                    </td>
                                    <td className="p-4 font-medium text-slate-800">{b.deityName}</td>
                                    <td className="p-4">
                                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${b.status === 'Published' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-yellow-50 text-yellow-700 border-yellow-200'}`}>
                                            {b.status}
                                        </span>
                                    </td>
                                    <td className="p-4 text-slate-600">
                                        {isDayWise ? (
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                    <Repeat size={12} /> Day Wise
                                                </span>
                                                <span className="text-xs font-medium text-slate-700">
                                                    {selectedDays.length > 0 ? selectedDays.map(d => d.short).join(', ') : 'No days selected'}
                                                </span>
                                            </div>
                                        ) : (
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                                    <Calendar size={12} /> Date Range
                                                </span>
                                                <span className="text-xs text-slate-600">
                                                    {formatDateLabel(b.startDate)} - {formatDateLabel(b.endDate)}
                                                </span>
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-4 text-slate-500">
                                        {b.isSpecialOccasion ? <span className="text-orange-500 font-semibold">{b.occasion || 'Special'}</span> : 'Standard'}
                                    </td>
                                    <td className="p-4">
                                        <div className="flex gap-2 text-slate-400">
                                            <button onClick={() => handleEdit(b)} className="hover:text-blue-600 transition"><Edit size={18} /></button>
                                            <button onClick={() => handleDelete(b._id)} className="hover:text-red-600 transition"><Trash2 size={18} /></button>
                                        </div>
                                    </td>
                                </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {view === 'form' && (
                <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-sm border border-slate-100 p-6 space-y-6">
                    <div className="grid grid-cols-2 gap-6">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Title</label>
                            <input required type="text" value={formData.title} onChange={e => setFormData({...formData, title: e.target.value})} className="w-full border-slate-200 rounded-lg p-2.5 bg-slate-50" />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Greeting</label>
                            <input required type="text" value={formData.greeting} onChange={e => setFormData({...formData, greeting: e.target.value})} className="w-full border-slate-200 rounded-lg p-2.5 bg-slate-50" />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Deity Name</label>
                            <input required type="text" value={formData.deityName} onChange={e => setFormData({...formData, deityName: e.target.value})} className="w-full border-slate-200 rounded-lg p-2.5 bg-slate-50" />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Mantra</label>
                            <input type="text" value={formData.mantra} onChange={e => setFormData({...formData, mantra: e.target.value})} className="w-full border-slate-200 rounded-lg p-2.5 bg-slate-50" />
                        </div>
                        <div className="col-span-2">
                            <label className="block text-sm font-medium text-slate-700 mb-1">Blessing Message</label>
                            <textarea required rows="3" value={formData.message} onChange={e => setFormData({...formData, message: e.target.value})} className="w-full border-slate-200 rounded-lg p-2.5 bg-slate-50"></textarea>
                        </div>
                        
                        <div className="col-span-2 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="block text-sm font-medium text-slate-700">Schedule Condition (Only One Condition Applies)</label>
                                <span className="text-xs text-slate-500">Choose either Day Wise (Monday–Sunday) or Start &amp; End Date</span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {/* Condition 1: Day Wise */}
                                <div
                                    onClick={() => selectScheduleType('dayWise')}
                                    className={`rounded-xl border p-4 transition cursor-pointer ${
                                        formData.scheduleType === 'dayWise'
                                            ? 'border-astro-navy bg-slate-50/80 ring-1 ring-astro-navy/20'
                                            : 'border-slate-200 bg-slate-50/40 opacity-70 hover:opacity-100'
                                    }`}
                                >
                                    <div className="flex items-center justify-between mb-3">
                                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-sm text-slate-800">
                                            <input
                                                type="radio"
                                                name="scheduleType"
                                                checked={formData.scheduleType === 'dayWise'}
                                                onChange={() => selectScheduleType('dayWise')}
                                                className="text-astro-navy focus:ring-astro-navy"
                                            />
                                            <Repeat size={15} />
                                            Day Wise (Monday – Sunday)
                                        </label>
                                        {formData.scheduleType === 'dayWise' && (
                                            <span className="text-[11px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-astro-navy text-white">
                                                Active
                                            </span>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" onClick={(e) => e.stopPropagation()}>
                                        {DAYS_OF_WEEK.map((day) => {
                                            const isChecked = formData.scheduleType === 'dayWise' && (formData.daysOfWeek || []).includes(day.value);
                                            return (
                                                <label
                                                    key={day.value}
                                                    className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs font-medium cursor-pointer transition ${
                                                        isChecked
                                                            ? 'bg-white border-astro-navy text-slate-900 shadow-xs'
                                                            : 'bg-white/70 border-slate-200 text-slate-600 hover:border-slate-300'
                                                    }`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={isChecked}
                                                        onChange={() => toggleDayOfWeek(day.value)}
                                                        className="rounded text-astro-navy focus:ring-astro-navy"
                                                    />
                                                    <span>{day.label}</span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Condition 2: Date Range */}
                                <div
                                    onClick={() => selectScheduleType('dateRange')}
                                    className={`rounded-xl border p-4 transition cursor-pointer ${
                                        formData.scheduleType === 'dateRange'
                                            ? 'border-astro-navy bg-slate-50/80 ring-1 ring-astro-navy/20'
                                            : 'border-slate-200 bg-slate-50/40 opacity-70 hover:opacity-100'
                                    }`}
                                >
                                    <div className="flex items-center justify-between mb-3">
                                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-sm text-slate-800">
                                            <input
                                                type="radio"
                                                name="scheduleType"
                                                checked={formData.scheduleType === 'dateRange'}
                                                onChange={() => selectScheduleType('dateRange')}
                                                className="text-astro-navy focus:ring-astro-navy"
                                            />
                                            <Calendar size={15} />
                                            Date Range (Start – End Date)
                                        </label>
                                        {formData.scheduleType === 'dateRange' && (
                                            <span className="text-[11px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-astro-navy text-white">
                                                Active
                                            </span>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" onClick={(e) => e.stopPropagation()}>
                                        <div>
                                            <label className="block text-xs font-medium text-slate-600 mb-1">Start Date</label>
                                            <input
                                                type="date"
                                                required={formData.scheduleType === 'dateRange'}
                                                value={formData.scheduleType === 'dateRange' ? formData.startDate : ''}
                                                onFocus={() => {
                                                    if (formData.scheduleType !== 'dateRange') selectScheduleType('dateRange');
                                                }}
                                                onChange={(e) => handleDateInputChange('startDate', e.target.value)}
                                                className="w-full border border-slate-200 rounded-lg p-2.5 bg-white text-sm"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-slate-600 mb-1">End Date</label>
                                            <input
                                                type="date"
                                                required={formData.scheduleType === 'dateRange'}
                                                value={formData.scheduleType === 'dateRange' ? formData.endDate : ''}
                                                onFocus={() => {
                                                    if (formData.scheduleType !== 'dateRange') selectScheduleType('dateRange');
                                                }}
                                                onChange={(e) => handleDateInputChange('endDate', e.target.value)}
                                                className="w-full border border-slate-200 rounded-lg p-2.5 bg-white text-sm"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                            <select value={formData.status} onChange={e => setFormData({...formData, status: e.target.value})} className="w-full border-slate-200 rounded-lg p-2.5 bg-slate-50">
                                <option value="Draft">Draft</option>
                                <option value="Scheduled">Scheduled</option>
                                <option value="Published">Published</option>
                            </select>
                        </div>
                        
                        <div className="flex gap-4 items-center">
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input type="checkbox" checked={formData.isSpecialOccasion} onChange={e => setFormData({...formData, isSpecialOccasion: e.target.checked})} className="rounded text-astro-navy focus:ring-astro-navy" />
                                <span className="text-sm font-medium text-slate-700">Special Occasion?</span>
                            </label>
                            {formData.isSpecialOccasion && (
                                <input type="text" placeholder="Occasion Name" value={formData.occasion} onChange={e => setFormData({...formData, occasion: e.target.value})} className="border-slate-200 rounded-lg p-2 bg-slate-50" />
                            )}
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">God/Goddess Image (1080x1080)</label>
                            <input type="file" onChange={(e) => uploadImage(e, 'imageUrl')} accept="image/*" className="w-full" />
                            {formData.imageUrl && <img src={formData.imageUrl} className="mt-2 h-24 rounded border" alt="Preview" />}
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Share Image (1080x1350)</label>
                            <input type="file" onChange={(e) => uploadImage(e, 'shareImageUrl')} accept="image/*" className="w-full" />
                            {formData.shareImageUrl && <img src={formData.shareImageUrl} className="mt-2 h-24 rounded border" alt="Preview" />}
                        </div>
                    </div>
                    <div className="flex justify-end border-t pt-4">
                        <button type="submit" className="bg-astro-navy text-white px-6 py-2.5 rounded-xl font-bold shadow hover:bg-slate-800 transition">
                            Save Blessing
                        </button>
                    </div>
                </form>
            )}
        </div>
    );
}
