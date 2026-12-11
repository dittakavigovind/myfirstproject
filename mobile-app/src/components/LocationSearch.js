"use client";

import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Search, Loader2 } from 'lucide-react';
import api from '../lib/api';

export default function LocationSearch({ onLocationSelect, onInputChange, placeholder = "Search City...", darkMode = true, showIcon = true, showLeftIcon = false, defaultValue = "", restrictCountry = null, variant = "default", inputClassName = "" }) {
    const [query, setQuery] = useState(defaultValue);
    const [suggestions, setSuggestions] = useState([]);
    const [searching, setSearching] = useState(false);
    const [loadingSuggestions, setLoadingSuggestions] = useState(false);
    const [error, setError] = useState('');
    const [showDropdown, setShowDropdown] = useState(false);
    const [mounted, setMounted] = useState(false);
    const [dropdownStyle, setDropdownStyle] = useState(null);
    const wrapperRef = useRef(null);
    const dropdownRef = useRef(null);

    useEffect(() => {
        setMounted(true);
    }, []);

    const updateDropdownPosition = useCallback(() => {
        if (!wrapperRef.current) return;
        const rect = wrapperRef.current.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const horizontalMargin = 12;

        const minWidth = Math.min(260, vw - horizontalMargin * 2);
        const width = Math.min(Math.max(rect.width, minWidth), vw - horizontalMargin * 2);

        let left = rect.left;
        if (left + width > vw - horizontalMargin) {
            left = Math.max(horizontalMargin, vw - horizontalMargin - width);
        }
        if (left < horizontalMargin) {
            left = horizontalMargin;
        }

        const gap = variant === "underline" ? 10 : 6;
        const spaceBelow = vh - rect.bottom - gap - 12;
        const spaceAbove = rect.top - gap - 12;
        const openUpward = spaceBelow < 150 && spaceAbove > spaceBelow;
        const maxHeight = openUpward
            ? Math.min(240, Math.max(110, spaceAbove))
            : Math.min(240, Math.max(110, spaceBelow));

        setDropdownStyle({
            position: 'fixed',
            left: `${left}px`,
            width: `${width}px`,
            maxHeight: `${maxHeight}px`,
            ...(openUpward
                ? { bottom: `${vh - rect.top + gap}px`, top: 'auto' }
                : { top: `${rect.bottom + gap}px`, bottom: 'auto' }),
        });
    }, [variant]);

    useEffect(() => {
        if (!showDropdown || suggestions.length === 0) return;
        updateDropdownPosition();

        let rafId = null;
        const handleReposition = () => {
            if (rafId !== null) return;
            rafId = requestAnimationFrame(() => {
                rafId = null;
                updateDropdownPosition();
            });
        };
        window.addEventListener('resize', handleReposition);
        window.addEventListener('scroll', handleReposition, true);
        return () => {
            if (rafId !== null) cancelAnimationFrame(rafId);
            window.removeEventListener('resize', handleReposition);
            window.removeEventListener('scroll', handleReposition, true);
        };
    }, [showDropdown, suggestions.length, updateDropdownPosition]);

    useEffect(() => {
        // Close dropdown when clicking/tapping outside both input wrapper and portaled list
        function handleClickOutside(event) {
            const inWrapper = wrapperRef.current && wrapperRef.current.contains(event.target);
            const inDropdown = dropdownRef.current && dropdownRef.current.contains(event.target);
            if (!inWrapper && !inDropdown) {
                setShowDropdown(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("touchstart", handleClickOutside, { passive: true });
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("touchstart", handleClickOutside);
        };
    }, []);

    // Sync query when defaultValue changes
    useEffect(() => {
        setQuery(defaultValue || "");
    }, [defaultValue]);

    // Debounce timer ref
    const debounceTimer = useRef(null);

    const fetchSuggestions = async (input) => {
        const trimmed = input ? input.trim() : '';
        if (trimmed.length < 2) {
            setSuggestions([]);
            setShowDropdown(false);
            setLoadingSuggestions(false);
            return;
        }

        setLoadingSuggestions(true);
        try {
            const url = restrictCountry
                ? `/astro/search-locations?query=${encodeURIComponent(trimmed)}&country=${restrictCountry}`
                : `/astro/search-locations?query=${encodeURIComponent(trimmed)}`;
            const res = await api.get(url);
            if (res.data.success && Array.isArray(res.data.data)) {
                setSuggestions(res.data.data);
                setShowDropdown(res.data.data.length > 0);
            } else {
                setSuggestions([]);
                setShowDropdown(false);
            }
        } catch (err) {
            console.error(err);
            setSuggestions([]);
            setShowDropdown(false);
        } finally {
            setLoadingSuggestions(false);
        }
    };

    const handleInputChange = (e) => {
        const val = e.target.value;
        setQuery(val);
        setError('');
        if (onInputChange) onInputChange(val);

        if (debounceTimer.current) clearTimeout(debounceTimer.current);

        if (!val || val.trim().length === 0) {
            setSuggestions([]);
            setShowDropdown(false);
            setLoadingSuggestions(false);
            if (onLocationSelect) {
                onLocationSelect({
                    formattedAddress: '',
                    lat: null,
                    lng: null,
                    timezone: '',
                    city: '',
                    state: '',
                    country: 'India',
                    pincode: ''
                });
            }
            return;
        }

        if (val.trim().length < 2) {
            setSuggestions([]);
            setShowDropdown(false);
            setLoadingSuggestions(false);
            return;
        }

        setLoadingSuggestions(true);
        debounceTimer.current = setTimeout(() => {
            fetchSuggestions(val);
        }, 250);
    };

    const handleSelectLocation = async (placeName, placeId = null) => {
        // Don't setQuery yet if we are restricting, wait for geocode success
        if (!restrictCountry) {
            setQuery(placeName);
        }
        setShowDropdown(false);
        setSearching(true);
        setError('');

        try {
            const payload = {
                place: placeName,
                place_id: placeId,
                country: restrictCountry
            };
            let res;
            try {
                res = await api.post('/astro/geocode', payload, {
                    timeout: 20000,
                    silent: true,
                    headers: { 'X-Silent-Error': 'true' }
                });
            } catch (firstErr) {
                const isTransient = firstErr?.code === 'ECONNABORTED' || firstErr?.code === 'ERR_NETWORK' || firstErr?.message === 'Network Error';
                if (!isTransient) throw firstErr;
                res = await api.post('/astro/geocode', payload, { timeout: 20000 });
            }
            if (res.data.success) {
                const { lat, lng, timezone, formattedAddress, city, state, country, pincode } = res.data.data;
                // Extra safety: Check country on frontend too
                if (restrictCountry === 'IN' && country && country.toLowerCase() !== 'india' && !formattedAddress.toLowerCase().includes('india')) {
                    setError("Delivery only to India");
                    setQuery(''); // Reset query on failure
                    setSearching(false);
                    return;
                }

                setQuery(formattedAddress || placeName); // Success! Use formatted address if available
                onLocationSelect({
                    formattedAddress,
                    lat,
                    lng,
                    timezone,
                    city,
                    state,
                    country,
                    pincode
                });
            } else {
                setError(res.data.message || 'Location not found');
            }
        } catch (error) {
            console.warn("Geocode error details:", error.response ? error.response.data : error.message);
            const backendMsg = error.response?.data?.message || "";
            if (backendMsg.includes("Delivery only to India") || backendMsg.includes("India")) {
                setError("Delivery only to India");
            } else {
                setError("Location not found - please select from suggestions");
            }
        } finally {
            setSearching(false);
        }
    };

    const handleManualSearch = (e) => {
        if (e) e.preventDefault();
        if (suggestions && suggestions.length > 0) {
            handleSelectLocation(suggestions[0].description, suggestions[0].place_id);
        } else {
            handleSelectLocation(query);
        }
    };

    // Adjusted for mobile app's dark theme by default
    const inputBaseHeader = variant === "underline" 
        ? `w-full ${showIcon ? 'pr-8' : 'pr-0'} py-1 bg-transparent text-white placeholder:text-white/20 focus:outline-none transition-colors text-[13px]`
        : variant === "compact"
        ? `w-full ${showIcon ? 'pr-9' : 'pr-3'} h-[40px] py-2 bg-white/[0.05] border border-white/10 rounded-xl focus:ring-2 focus:ring-electric-violet/20 text-white text-xs font-bold placeholder-slate-500 focus:outline-none transition-all duration-300`
        : darkMode
        ? `w-full ${showIcon ? 'pr-12' : 'pr-3'} py-3.5 bg-white/5 border border-white/10 rounded-2xl focus:ring-2 focus:ring-electric-violet/20 text-white placeholder-slate-500 focus:outline-none transition-all duration-300 backdrop-blur-sm`
        : `w-full ${showIcon ? 'pr-12' : 'pr-3'} py-3.5 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-solar-gold/10 focus:bg-white focus:border-solar-gold outline-none transition-all font-bold text-[#0E1A2B] placeholder-slate-400 shadow-sm`;

    const leftPad = showLeftIcon
        ? (variant === 'underline' ? 'pl-8' : variant === 'compact' ? 'pl-9' : 'pl-11')
        : (variant === 'underline' ? 'pl-0' : variant === 'compact' ? 'pl-3' : 'pl-4');
    const inputClasses = `${inputBaseHeader} ${leftPad} ${inputClassName}`.trim();

    const dropdownClasses = darkMode
        ? "fixed z-[9999] bg-[#0b1024] border border-white/15 rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.92)] overflow-y-auto overflow-x-hidden p-1.5 divide-y divide-white/[0.06]"
        : "fixed z-[9999] bg-white border border-slate-200 rounded-2xl shadow-2xl shadow-solar-gold/10 overflow-y-auto overflow-x-hidden p-1.5 divide-y divide-slate-100";

    const itemClasses = darkMode
        ? "px-3.5 py-2.5 hover:bg-white/10 active:bg-white/15 cursor-pointer text-xs font-semibold text-slate-200 hover:text-white transition-colors rounded-xl flex items-center gap-2.5"
        : "px-3.5 py-2.5 hover:bg-solar-gold/5 cursor-pointer text-xs text-slate-700 font-bold transition-all rounded-xl hover:text-solar-gold flex items-center gap-2.5";

    const buttonClasses = darkMode
        ? "absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-electric-violet transition-colors"
        : "absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-solar-gold transition-all active:scale-90";

    return (
        <div className="relative h-full w-full flex items-center" ref={wrapperRef}>
            <div className="relative w-full h-full group">
                {showLeftIcon && (
                    <div className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${darkMode ? 'text-slate-400 group-focus-within:text-electric-violet' : 'text-slate-400 group-focus-within:text-solar-gold'} transition-colors pointer-events-none z-10`}>
                        <MapPin size={17} />
                    </div>
                )}
                <input
                    type="text"
                    value={query}
                    onChange={handleInputChange}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            handleManualSearch();
                        }
                    }}
                    onFocus={(e) => e.target.select()}
                    placeholder={placeholder}
                    className={`${inputClasses} min-w-0 ${variant === 'compact' ? '' : 'font-medium'}`}
                />
                {showIcon && (
                    <button
                        type="button"
                        onClick={() => handleManualSearch()}
                        disabled={searching || loadingSuggestions}
                        className={buttonClasses}
                    >
                        {searching || loadingSuggestions ? (
                            <Loader2 size={variant === 'compact' ? 15 : 17} className="animate-spin text-purple-400" />
                        ) : (
                            <Search size={variant === 'compact' ? 15 : 17} />
                        )}
                    </button>
                )}
            </div>

            {mounted && showDropdown && suggestions.length > 0 && dropdownStyle && createPortal(
                <ul
                    ref={dropdownRef}
                    style={dropdownStyle}
                    className={dropdownClasses}
                >
                    {suggestions.map((place) => (
                        <li
                            key={place.place_id || place.description}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleSelectLocation(place.description, place.place_id)}
                            className={itemClasses}
                        >
                            <MapPin size={14} className="text-solar-gold shrink-0 opacity-80" />
                            <span className="truncate">{place.description}</span>
                        </li>
                    ))}
                </ul>,
                document.body
            )}

            {error && (
                <p className="absolute top-full mt-1 text-red-500 text-[10px] ml-1 font-bold">
                    {error}
                </p>
            )}
        </div>
    );
}
