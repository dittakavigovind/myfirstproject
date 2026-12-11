"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useBirthDetails } from "@/context/BirthDetailsContext";
import api from "@/lib/api";
import { ChevronLeft, Camera, Save, Loader2, Image as ImageIcon, Calendar, Clock, MapPin } from "lucide-react";
import CosmicLoader from "@/components/CosmicLoader";
import LocationSearch from "@/components/LocationSearch";
import toast from "react-hot-toast";
import { getImageUrl } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

function toDateInputValue(rawDate) {
    if (!rawDate) return "";
    const str = String(rawDate).trim();
    const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymdMatch) return `${ymdMatch[1]}-${ymdMatch[2]}-${ymdMatch[3]}`;
    const d = new Date(str);
    if (isNaN(d.getTime())) return "";
    return d.toISOString().split("T")[0];
}

function toTimeInputValue(rawTime) {
    if (!rawTime) return "";
    const str = String(rawTime).trim();
    if (str.includes("T")) {
        const d = new Date(str);
        if (!isNaN(d.getTime())) {
            const hh = String(d.getHours()).padStart(2, "0");
            const mm = String(d.getMinutes()).padStart(2, "0");
            return `${hh}:${mm}`;
        }
    }
    const ampmMatch = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)$/i);
    if (ampmMatch) {
        let hours = parseInt(ampmMatch[1], 10);
        const mins = ampmMatch[2];
        const meridian = ampmMatch[3].toLowerCase();
        if (meridian === "pm" && hours < 12) hours += 12;
        if (meridian === "am" && hours === 12) hours = 0;
        return `${String(hours).padStart(2, "0")}:${mins}`;
    }
    const hmMatch = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (hmMatch) {
        return `${String(parseInt(hmMatch[1], 10)).padStart(2, "0")}:${hmMatch[2]}`;
    }
    return "";
}

export default function EditProfile() {
    const router = useRouter();
    const { user, setUser, checkUser } = useAuth();
    const { setBirthDetails } = useBirthDetails();
    
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [showPhotoOptions, setShowPhotoOptions] = useState(false);
    const hasInitializedRef = useRef(false);
    
    const cameraInputRef = useRef(null);
    const galleryInputRef = useRef(null);

    const [formData, setFormData] = useState({
        displayName: "",
        bio: "",
        profileImage: "",
        gender: "",
        birthDate: "",
        birthTime: "",
        birthPlace: "",
        lat: "",
        lng: "",
        timezone: 5.5
    });

    useEffect(() => {
        if (user && !hasInitializedRef.current) {
            hasInitializedRef.current = true;
            const bd = user.birthDetails || {};
            setFormData({
                displayName: user.displayName || (user.name === "User" ? "" : user.name) || "",
                bio: user.bio || "",
                profileImage: user.profileImage || "",
                gender: (user.gender || "").toLowerCase(),
                birthDate: toDateInputValue(bd.date || bd.dob),
                birthTime: toTimeInputValue(bd.time || bd.tob),
                birthPlace: bd.place || bd.pob || "",
                lat: bd.lat ?? "",
                lng: bd.lng ?? "",
                timezone: bd.timezone || 5.5
            });
            setLoading(false);
        }
    }, [user]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleImageClick = () => {
        setShowPhotoOptions(true);
    };

    const handleImageUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            setUploading(true);
            const uploadData = new FormData();
            uploadData.append('file', file);
            const { data } = await api.post('/upload', uploadData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            
            if (data.success || data.filePath) {
                const path = data.filePath || data.url; 
                setFormData(prev => ({ ...prev, profileImage: path }));
                toast.success("Photo uploaded. Tap Save Changes to update.");
            } else {
                toast.error("Image upload failed");
            }
        } catch (error) {
            console.error("Upload error", error);
            toast.error("Failed to upload image. Please try again.");
        } finally {
            setUploading(false);
            e.target.value = '';
        }
    };

    const handleSave = async (e) => {
        e.preventDefault();
        const isAstrologer = user?.role === 'astrologer';
        const trimmedName = formData.displayName.trim();

        if (!trimmedName) {
            toast.error("Please enter your name");
            return;
        }

        if (!isAstrologer) {
            const hasAnyBirthField = Boolean(formData.birthDate || formData.birthTime || formData.birthPlace.trim());
            if (hasAnyBirthField) {
                if (!formData.birthDate) {
                    toast.error("Please select your date of birth");
                    return;
                }
                if (!formData.birthTime) {
                    toast.error("Please enter your time of birth");
                    return;
                }
                if (!formData.birthPlace.trim() || formData.lat === "" || formData.lng === "") {
                    toast.error("Please select your birth city from the suggestions");
                    return;
                }
            }
        }

        try {
            setSaving(true);
            const payload = isAstrologer
                ? {
                    displayName: trimmedName,
                    bio: formData.bio,
                    profileImage: formData.profileImage
                }
                : {
                    name: trimmedName,
                    displayName: trimmedName,
                    profileImage: formData.profileImage,
                    ...(formData.gender ? { gender: formData.gender } : {}),
                    ...(formData.birthDate && formData.birthTime && formData.birthPlace.trim()
                        ? {
                            birthDetails: {
                                date: formData.birthDate,
                                time: formData.birthTime,
                                place: formData.birthPlace.trim(),
                                lat: Number(formData.lat),
                                lng: Number(formData.lng),
                                timezone: formData.timezone || 5.5
                            }
                        }
                        : {})
                };

            const { data } = await api.put('/users/profile', payload);
            if (data.success) {
                if (data.user && setUser) {
                    setUser((prev) => ({
                        ...(prev || {}),
                        ...data.user,
                        unreadNotifications: prev?.unreadNotifications
                    }));
                } else if (checkUser) {
                    await checkUser();
                }

                if (!isAstrologer && formData.birthDate && formData.birthTime && formData.birthPlace.trim() && setBirthDetails) {
                    await setBirthDetails({
                        name: trimmedName,
                        gender: formData.gender || user?.gender || 'male',
                        date: formData.birthDate,
                        time: formData.birthTime,
                        place: formData.birthPlace.trim(),
                        lat: Number(formData.lat),
                        lng: Number(formData.lng),
                        timezone: formData.timezone || 5.5
                    });
                }

                toast.success("Profile updated successfully!");
                router.back();
            } else {
                toast.error(data.message || "Failed to update profile");
            }
        } catch (error) {
            console.error("Save error", error);
            toast.error(error?.response?.data?.message || "An error occurred while saving profile.");
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <CosmicLoader />;

    const isAstrologer = user?.role === 'astrologer';
    const isAdmin = user?.role === 'admin';
    const isNameLocked = isAstrologer && !isAdmin;

    return (
        <div className="pb-8">
            {/* Header */}
            <div className="flex items-center pt-1 pb-3 relative">
                <button 
                    type="button"
                    onClick={() => router.back()}
                    className="w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center border border-white/10 active:scale-90 transition-all z-10 text-white/80 hover:text-white"
                    aria-label="Back"
                >
                    <ChevronLeft size={18} />
                </button>
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none pb-2">
                    <h1 className="text-base font-black text-white tracking-tight">Edit Profile</h1>
                </div>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
                
                {/* Photo Upload Section */}
                <div className="p-4 rounded-[24px] bg-white/[0.04] backdrop-blur-2xl border border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.3)] flex flex-col items-center justify-center gap-2.5">
                    <div className="relative group">
                        <div className="w-20 h-20 rounded-[22px] p-0.5 bg-gradient-to-tr from-electric-violet via-fuchsia-500 to-solar-gold shadow-xl shadow-electric-violet/25">
                            <div className="w-full h-full rounded-[20px] overflow-hidden bg-[#0c102a] border border-white/10 relative">
                                {formData.profileImage ? (
                                    <img 
                                        src={getImageUrl(formData.profileImage, formData.gender || user?.gender)} 
                                        alt="Profile" 
                                        className={`w-full h-full object-cover transition-opacity ${uploading ? 'opacity-50' : 'opacity-100'}`}
                                        onError={(e) => {
                                            e.target.onerror = null;
                                            e.target.src = getImageUrl(null, formData.gender || user?.gender);
                                        }}
                                    />
                                ) : (
                                    <img src={getImageUrl(null, formData.gender || user?.gender)} alt="Profile" className="w-full h-full object-cover p-1 opacity-90" />
                                )}
                                
                                {uploading && (
                                    <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm">
                                        <Loader2 size={22} className="text-white animate-spin" />
                                    </div>
                                )}
                            </div>
                        </div>
                        
                        <button 
                            type="button"
                            onClick={handleImageClick}
                            disabled={uploading}
                            className="absolute -bottom-1 -right-1 w-8 h-8 bg-electric-violet rounded-full flex items-center justify-center border-2 border-[#050716] shadow-lg active:scale-90 transition-all disabled:opacity-50"
                            aria-label="Upload photo"
                        >
                            <Camera size={13} className="text-white" />
                        </button>
                        
                        {/* Hidden inputs for both methods */}
                        <input 
                            type="file"
                            ref={cameraInputRef}
                            onChange={handleImageUpload}
                            accept="image/*"
                            capture="user"
                            className="hidden"
                        />
                        <input 
                            type="file"
                            ref={galleryInputRef}
                            onChange={handleImageUpload}
                            accept="image/*"
                            className="hidden"
                        />
                    </div>
                    <p className="text-[11px] text-slate-400 font-medium">Tap camera icon to update photo</p>
                </div>

                {/* Form Fields */}
                <div className="space-y-3.5">
                    <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">
                            {isAstrologer ? "Display Name" : "Full Name"}
                        </label>
                        <input 
                            type="text"
                            name="displayName"
                            value={formData.displayName}
                            onChange={handleChange}
                            disabled={isNameLocked}
                            className={`w-full h-12 bg-white/[0.04] backdrop-blur-xl border border-white/10 rounded-2xl px-4 text-sm font-bold focus:outline-none focus:border-electric-violet focus:ring-1 focus:ring-electric-violet/50 transition-all ${isNameLocked ? 'text-slate-400 opacity-60 cursor-not-allowed' : 'text-white'}`}
                            placeholder="Enter your name"
                            required
                        />
                        {isNameLocked && <p className="text-[10px] text-slate-500 mt-1 ml-1 font-medium">Display name cannot be changed.</p>}
                    </div>

                    {isAstrologer && (
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Bio / About Me</label>
                            <textarea 
                                name="bio"
                                value={formData.bio}
                                onChange={handleChange}
                                rows={4}
                                className="w-full bg-white/[0.04] backdrop-blur-xl border border-white/10 rounded-2xl p-3.5 text-sm text-white font-medium focus:outline-none focus:border-electric-violet focus:ring-1 focus:ring-electric-violet/50 transition-all resize-none leading-relaxed"
                                placeholder="Tell users about your experience and expertise..."
                            />
                        </div>
                    )}

                    {!isAstrologer && (
                        <>
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1 block">Gender</label>
                                <div className="grid grid-cols-3 gap-1.5 p-1 bg-white/[0.04] backdrop-blur-xl rounded-2xl border border-white/10">
                                    {['male', 'female', 'other'].map((g) => (
                                        <button
                                            key={g}
                                            type="button"
                                            onClick={() => setFormData((prev) => ({ ...prev, gender: g }))}
                                            className={`h-10 rounded-xl text-xs font-bold capitalize transition-all ${
                                                formData.gender === g
                                                    ? 'bg-electric-violet text-white shadow-md shadow-electric-violet/25'
                                                    : 'text-slate-400 hover:text-slate-200'
                                            }`}
                                        >
                                            {g}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="space-y-2.5">
                                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1 block">Birth Details</label>

                                <div className="p-3.5 rounded-[22px] bg-white/[0.04] backdrop-blur-2xl border border-white/10 space-y-3">
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1 block">Date of Birth</label>
                                            <div className="relative">
                                                <Calendar size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-400 pointer-events-none" />
                                                <input
                                                    type="date"
                                                    name="birthDate"
                                                    value={formData.birthDate}
                                                    onChange={handleChange}
                                                    style={{ colorScheme: 'dark' }}
                                                    className="w-full h-11 bg-white/[0.05] border border-white/10 rounded-xl pl-9 pr-2.5 text-xs font-bold text-white focus:outline-none focus:border-electric-violet focus:ring-1 focus:ring-electric-violet/50 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1 block">Time of Birth</label>
                                            <div className="relative">
                                                <Clock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-purple-400 pointer-events-none" />
                                                <input
                                                    type="time"
                                                    name="birthTime"
                                                    value={formData.birthTime}
                                                    onChange={handleChange}
                                                    style={{ colorScheme: 'dark' }}
                                                    className="w-full h-11 bg-white/[0.05] border border-white/10 rounded-xl pl-9 pr-2.5 text-xs font-bold text-white focus:outline-none focus:border-electric-violet focus:ring-1 focus:ring-electric-violet/50 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1 flex items-center gap-1.5">
                                            <MapPin size={12} className="text-emerald-400" /> Place of Birth
                                        </label>
                                        <LocationSearch
                                            variant="compact"
                                            showLeftIcon={true}
                                            defaultValue={formData.birthPlace}
                                            inputClassName="!h-11 !text-xs !font-bold !rounded-xl !bg-white/[0.05]"
                                            onInputChange={(val) => setFormData(prev => ({
                                                ...prev,
                                                birthPlace: val,
                                                lat: "",
                                                lng: ""
                                            }))}
                                            onLocationSelect={(loc) => setFormData(prev => ({
                                                ...prev,
                                                birthPlace: loc.formattedAddress || '',
                                                lat: loc.lat ?? '',
                                                lng: loc.lng ?? '',
                                                timezone: loc.timezone || 5.5
                                            }))}
                                            placeholder="Search birth city..."
                                        />
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </div>

                {/* Save Button */}
                <div className="pt-1">
                    <button 
                        type="submit"
                        disabled={saving}
                        className="w-full h-12 rounded-2xl bg-gradient-to-r from-solar-gold to-amber-500 text-black flex items-center justify-center active:scale-95 transition-all disabled:opacity-50 shadow-lg shadow-solar-gold/20 font-black text-xs uppercase tracking-widest"
                    >
                        {saving ? (
                            <Loader2 size={22} className="animate-spin text-black" />
                        ) : (
                            <div className="flex items-center gap-2">
                                <Save size={16} />
                                <span>Save Changes</span>
                            </div>
                        )}
                    </button>
                </div>
            </form>

            {/* Photo Selection Bottom Sheet */}
            <AnimatePresence>
                {showPhotoOptions && (
                    <div className="fixed inset-0 z-[100] flex items-end justify-center px-4 pb-8">
                        <motion.div 
                            initial={{ opacity: 0 }} 
                            animate={{ opacity: 1 }} 
                            exit={{ opacity: 0 }} 
                            onClick={() => setShowPhotoOptions(false)}
                            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
                        />
                        <motion.div 
                            initial={{ y: "100%" }} 
                            animate={{ y: 0 }} 
                            exit={{ y: "100%" }} 
                            className="relative w-full max-w-sm glass-panel p-6 rounded-3xl border-white/10 z-10"
                        >
                            <h3 className="text-lg font-bold text-white mb-4 text-center">Update Profile Photo</h3>
                            <div className="space-y-3">
                                <button 
                                    type="button" 
                                    onClick={() => { setShowPhotoOptions(false); cameraInputRef.current?.click(); }}
                                    className="w-full py-4 rounded-2xl bg-electric-violet text-white font-bold flex items-center justify-center gap-3 active:scale-95 transition-all"
                                >
                                    <Camera size={20} /> Take a Selfie
                                </button>
                                <button 
                                    type="button" 
                                    onClick={() => { setShowPhotoOptions(false); galleryInputRef.current?.click(); }}
                                    className="w-full py-4 rounded-2xl bg-white/10 text-white font-bold flex items-center justify-center gap-3 active:scale-95 transition-all border border-white/5"
                                >
                                    <ImageIcon size={20} /> Choose from Gallery
                                </button>
                                <button 
                                    type="button" 
                                    onClick={() => setShowPhotoOptions(false)}
                                    className="w-full py-3 rounded-2xl text-slate-400 font-bold flex items-center justify-center gap-3 active:scale-95 transition-all mt-2"
                                >
                                    Cancel
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
