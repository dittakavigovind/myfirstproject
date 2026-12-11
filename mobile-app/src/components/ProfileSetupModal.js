"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import api from '@/lib/api';
import { motion } from 'framer-motion';
import { User, Calendar, Clock, LogOut, ChevronRight, Loader2 } from 'lucide-react';
import LocationSearch from './LocationSearch';
import toast from 'react-hot-toast';

export default function ProfileSetupModal() {
    const { user, setUser, logout } = useAuth();
    const [isOpen, setIsOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const [formData, setFormData] = useState({
        name: '',
        gender: '',
        date: '',
        time: '',
        place: '',
        lat: '',
        lng: '',
        timezone: 5.5
    });

    useEffect(() => {
        if (user) {
            // Astrologers handle their profile setup differently in their profile edit section.
            // This modal is mainly for regular seekers to set up their birth details.
            if (user.role === 'astrologer' || user.isGuest) {
                setIsOpen(false);
                return;
            }

            const needsSetup = !user.name ||
                user.name === 'User' ||
                !user.gender ||
                !user.birthDetails ||
                !user.birthDetails.date ||
                !user.birthDetails.time;

            setIsOpen(needsSetup);
            
            if (needsSetup) {
                let formattedDate = '';
                if (user.birthDetails?.date) {
                    const parsed = new Date(user.birthDetails.date);
                    if (!Number.isNaN(parsed.getTime())) {
                        formattedDate = parsed.toISOString().split('T')[0];
                    }
                }
                setFormData(prev => ({
                    ...prev,
                    name: user.name === 'User' ? '' : (user.name || prev.name || ''),
                    gender: user.gender || prev.gender || '',
                    date: formattedDate || prev.date || '',
                    time: user.birthDetails?.time || prev.time || '',
                    place: user.birthDetails?.place || prev.place || '',
                    lat: user.birthDetails?.lat ?? prev.lat ?? '',
                    lng: user.birthDetails?.lng ?? prev.lng ?? '',
                    timezone: user.birthDetails?.timezone || prev.timezone || 5.5
                }));
            }
        } else {
            setIsOpen(false);
        }
    }, [user]);

    if (!isOpen) return null;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        if (!formData.name.trim()) return setError('Please enter your full name');
        if (!formData.gender) return setError('Please select your gender');
        if (!formData.date) return setError('Please select your date of birth');
        if (!formData.time) return setError('Please enter your time of birth');
        if (!formData.place.trim()) return setError('Please enter your place of birth');
        if (formData.lat === '' || formData.lat === null || formData.lat === undefined ||
            formData.lng === '' || formData.lng === null || formData.lng === undefined) {
            return setError('Please select a valid location from the search suggestions');
        }

        setLoading(true);
        try {
            const updatePayload = {
                name: formData.name.trim(),
                gender: formData.gender,
                birthDetails: {
                    date: formData.date,
                    time: formData.time,
                    place: formData.place,
                    lat: formData.lat,
                    lng: formData.lng,
                    timezone: formData.timezone
                }
            };

            const res = await api.put('/users/profile', updatePayload);
            if (res.data.success) {
                setUser(res.data.user || res.data);
                setIsOpen(false);
                toast.success('Profile completed successfully!');
            } else {
                setError(res.data.message || 'Failed to update profile');
            }
        } catch (err) {
            console.error('Update Profile Error:', err);
            setError(err.response?.data?.message || 'Something went wrong. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[999] flex items-center justify-center px-3.5 py-4">
            <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-md"></div>

            <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 14 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                className="relative bg-[#0b1024] w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-white/10 max-h-[92vh] flex flex-col"
            >
                {/* Header */}
                <div className="bg-gradient-to-br from-electric-violet/20 via-[#0b1024] to-[#050716] relative px-4 py-3.5 text-center border-b border-white/10 shrink-0">
                    <div className="absolute top-0 left-0 w-24 h-24 bg-electric-violet/25 rounded-full blur-2xl -translate-x-1/2 -translate-y-1/2" />
                    
                    <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="relative z-10"
                    >
                        <span className="inline-block py-0.5 px-2.5 rounded-full bg-white/5 border border-white/10 text-solar-gold text-[9px] font-bold tracking-widest uppercase mb-1.5">
                            ✨ Final Step
                        </span>
                        <h2 className="text-base font-extrabold text-white tracking-tight">Complete Your Profile</h2>
                        <p className="text-slate-400 text-[11px] mt-0.5 leading-snug">
                            Enter your birth details for accurate charts & predictions.
                        </p>
                    </motion.div>
                </div>

                <div className="px-4 py-3.5 overflow-y-auto">
                    <form onSubmit={handleSubmit} className="space-y-3">
                        
                        {/* Full Name */}
                        <div className="space-y-1">
                            <label className="block text-[10px] uppercase tracking-wider font-bold text-slate-400 pl-0.5">Full Name</label>
                            <div className="relative">
                                <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3.5 h-3.5 pointer-events-none" />
                                <input
                                    type="text"
                                    placeholder="Enter your full name"
                                    value={formData.name}
                                    onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                                    className="w-full h-9 bg-white/[0.06] border border-white/10 rounded-xl pl-9 pr-3 text-white focus:outline-none focus:ring-2 focus:ring-electric-violet/40 font-medium placeholder:text-slate-500 transition-all text-xs"
                                />
                            </div>
                        </div>

                        {/* Gender */}
                        <div className="space-y-1">
                            <label className="block text-[10px] uppercase tracking-wider font-bold text-slate-400 pl-0.5">Gender</label>
                            <div className="grid grid-cols-3 gap-1 p-1 bg-white/[0.06] rounded-xl border border-white/10">
                                {['male', 'female', 'other'].map(g => (
                                    <button
                                        key={g}
                                        type="button"
                                        onClick={() => setFormData(prev => ({ ...prev, gender: g }))}
                                        className={`h-7 rounded-lg text-xs font-semibold capitalize transition-all ${formData.gender === g
                                            ? 'bg-electric-violet text-white shadow-md shadow-electric-violet/25'
                                            : 'text-slate-400 hover:text-slate-200'
                                            }`}
                                    >
                                        {g}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Birth Date (Full width single line) */}
                        <div className="space-y-1">
                            <label className="block text-[10px] uppercase tracking-wider font-bold text-slate-400 pl-0.5">Birth Date</label>
                            <div className="relative">
                                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3.5 h-3.5 pointer-events-none" />
                                <input
                                    type="date"
                                    value={formData.date}
                                    onChange={(e) => setFormData(prev => ({ ...prev, date: e.target.value }))}
                                    style={{ colorScheme: 'dark' }}
                                    className="w-full h-9 bg-white/[0.06] border border-white/10 rounded-xl pl-9 pr-3 text-white focus:outline-none focus:ring-2 focus:ring-electric-violet/40 font-medium text-xs [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                                />
                            </div>
                        </div>

                        {/* Birth Time (Full width single line) */}
                        <div className="space-y-1">
                            <label className="block text-[10px] uppercase tracking-wider font-bold text-slate-400 pl-0.5">Birth Time</label>
                            <div className="relative">
                                <Clock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3.5 h-3.5 pointer-events-none" />
                                <input
                                    type="time"
                                    value={formData.time}
                                    onChange={(e) => setFormData(prev => ({ ...prev, time: e.target.value }))}
                                    style={{ colorScheme: 'dark' }}
                                    className="w-full h-9 bg-white/[0.06] border border-white/10 rounded-xl pl-9 pr-3 text-white focus:outline-none focus:ring-2 focus:ring-electric-violet/40 font-medium text-xs [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                                />
                            </div>
                        </div>

                        {/* Birth Place (Full width single line with small font) */}
                        <div className="space-y-1">
                            <label className="block text-[10px] uppercase tracking-wider font-bold text-slate-400 pl-0.5">Birth Place</label>
                            <LocationSearch
                                variant="compact"
                                showLeftIcon={true}
                                defaultValue={formData.place}
                                inputClassName="!h-9 !py-1.5 !text-xs !font-medium !rounded-xl !bg-white/[0.06] truncate"
                                onLocationSelect={(loc) => setFormData(prev => ({
                                    ...prev,
                                    place: loc.formattedAddress || '',
                                    lat: loc.lat ?? '',
                                    lng: loc.lng ?? '',
                                    timezone: loc.timezone || 5.5
                                }))}
                                placeholder="Search birth city..."
                            />
                        </div>

                        {error && (
                            <div className="bg-red-500/10 border-l-2 border-red-500 text-red-300 px-3 py-2 rounded-r-lg text-[11px] font-semibold flex items-center gap-1.5">
                                <span>⚠️</span>
                                <span>{error}</span>
                            </div>
                        )}

                        <motion.button
                            whileTap={{ scale: 0.98 }}
                            type="submit"
                            disabled={loading}
                            className={`w-full h-10 rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 whitespace-nowrap mt-1 ${loading
                                ? 'bg-slate-800 text-slate-500'
                                : 'bg-gradient-to-r from-electric-violet to-cosmic-indigo text-white shadow-lg shadow-electric-violet/20 hover:from-electric-violet/90 hover:to-cosmic-indigo/90'
                                }`}
                        >
                            {loading ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <>Save Profile & Continue <ChevronRight size={15} /></>
                            )}
                        </motion.button>
                        
                        <button
                            type="button"
                            onClick={logout}
                            className="w-full text-[11px] text-slate-400 font-semibold hover:text-white transition-colors flex items-center justify-center gap-1 pt-0.5"
                        >
                            <LogOut size={12} /> Log Out instead
                        </button>
                    </form>
                </div>
            </motion.div>
        </div>
    );
}
