"use client";

import { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Check, Plus, X, Search, Loader2 } from 'lucide-react';

/**
 * Multi-select dropdown with search and inline "Add New" option support.
 */
export default function MultiSelectAddDropdown({
    label,
    required = false,
    options = [],
    selected = [],
    onChange,
    onAddOption,
    placeholder = 'Select options...',
    addPlaceholder = 'Add new item...',
    emptyMessage = 'No matching options found',
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [newItemText, setNewItemText] = useState('');
    const [adding, setAdding] = useState(false);

    const containerRef = useRef(null);
    const searchInputRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (containerRef.current && !containerRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (isOpen && searchInputRef.current) {
            searchInputRef.current.focus();
        }
        if (!isOpen) {
            setSearchQuery('');
        }
    }, [isOpen]);

    // Combine provided options with any currently selected values (case-insensitive dedup)
    const allOptions = useMemo(() => {
        const map = new Map();
        for (const opt of [...options, ...selected]) {
            const trimmed = typeof opt === 'string' ? opt.trim() : '';
            if (!trimmed) continue;
            const key = trimmed.toLowerCase();
            if (!map.has(key)) {
                map.set(key, trimmed);
            }
        }
        return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
    }, [options, selected]);

    const filteredOptions = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return allOptions;
        return allOptions.filter((opt) => opt.toLowerCase().includes(q));
    }, [allOptions, searchQuery]);

    const isSelected = (option) => {
        const target = option.toLowerCase();
        return selected.some((item) => item.trim().toLowerCase() === target);
    };

    const toggleOption = (option) => {
        const target = option.toLowerCase();
        if (isSelected(option)) {
            onChange(selected.filter((item) => item.trim().toLowerCase() !== target));
        } else {
            onChange([...selected, option]);
        }
    };

    const removeOption = (option) => {
        const target = option.toLowerCase();
        onChange(selected.filter((item) => item.trim().toLowerCase() !== target));
    };

    const trimmedSearch = searchQuery.trim();
    const searchExists = trimmedSearch
        ? allOptions.some((opt) => opt.toLowerCase() === trimmedSearch.toLowerCase())
        : true;

    const handleAddNew = async (rawValue) => {
        const value = (rawValue || '').trim();
        if (!value || adding) return;

        // If it already exists case-insensitively, just select the existing canonical option
        const existing = allOptions.find((opt) => opt.toLowerCase() === value.toLowerCase());
        if (existing) {
            if (!isSelected(existing)) {
                onChange([...selected, existing]);
            }
            setNewItemText('');
            setSearchQuery('');
            return;
        }

        setAdding(true);
        try {
            let finalValue = value;
            if (onAddOption) {
                const persisted = await onAddOption(value);
                if (typeof persisted === 'string' && persisted.trim()) {
                    finalValue = persisted.trim();
                }
            }
            if (!isSelected(finalValue)) {
                onChange([...selected, finalValue]);
            }
            setNewItemText('');
            setSearchQuery('');
        } finally {
            setAdding(false);
        }
    };

    return (
        <div className="w-full relative" ref={containerRef}>
            {label && (
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wide">
                    {label} {required && <span className="text-red-500">*</span>}
                </label>
            )}

            {/* Trigger Field */}
            <div
                role="button"
                tabIndex={0}
                onClick={() => setIsOpen((prev) => !prev)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setIsOpen((prev) => !prev);
                    }
                }}
                className={`w-full min-h-[46px] border ${
                    isOpen
                        ? 'border-blue-300 ring-2 ring-blue-500/20 bg-white'
                        : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                } px-3 py-2 rounded-xl text-sm text-slate-700 transition-all shadow-sm cursor-pointer flex items-center justify-between gap-2`}
            >
                <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                    {selected.length === 0 ? (
                        <span className="text-slate-400 px-1">{placeholder}</span>
                    ) : (
                        selected.map((item) => (
                            <span
                                key={item}
                                className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-semibold px-2.5 py-1 rounded-lg"
                            >
                                <span>{item}</span>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        removeOption(item);
                                    }}
                                    className="text-indigo-400 hover:text-indigo-700 transition-colors"
                                    aria-label={`Remove ${item}`}
                                >
                                    <X size={12} />
                                </button>
                            </span>
                        ))
                    )}
                </div>

                <ChevronDown
                    size={16}
                    className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-blue-500' : ''
                    }`}
                />
            </div>

            {/* Dropdown Menu */}
            {isOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
                    {/* Search Bar */}
                    <div className="p-2 border-b border-slate-100 bg-slate-50/60">
                        <div className="relative">
                            <Search
                                size={14}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            />
                            <input
                                ref={searchInputRef}
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                        e.preventDefault();
                                        setIsOpen(false);
                                    } else if (e.key === 'Enter') {
                                        e.preventDefault();
                                        if (trimmedSearch && !searchExists) {
                                            handleAddNew(trimmedSearch);
                                        } else if (filteredOptions.length === 1) {
                                            toggleOption(filteredOptions[0]);
                                        }
                                    }
                                }}
                                placeholder="Search..."
                                className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-500/15"
                            />
                        </div>
                    </div>

                    {/* Options List */}
                    <div className="max-h-52 overflow-y-auto p-1.5 space-y-0.5">
                        {trimmedSearch && !searchExists && (
                            <button
                                type="button"
                                disabled={adding}
                                onClick={() => handleAddNew(trimmedSearch)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-bold text-indigo-600 bg-indigo-50/70 hover:bg-indigo-100/80 rounded-lg transition-colors"
                            >
                                {adding ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                                <span>Add &quot;{trimmedSearch}&quot;</span>
                            </button>
                        )}

                        {filteredOptions.length > 0 ? (
                            filteredOptions.map((option) => {
                                const checked = isSelected(option);
                                return (
                                    <button
                                        key={option}
                                        type="button"
                                        onClick={() => toggleOption(option)}
                                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-left transition-colors ${
                                            checked
                                                ? 'bg-indigo-50/70 text-indigo-700 font-semibold'
                                                : 'text-slate-700 hover:bg-slate-50'
                                        }`}
                                    >
                                        <span>{option}</span>
                                        <span
                                            className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                                                checked
                                                    ? 'bg-indigo-600 border-indigo-600 text-white'
                                                    : 'border-slate-300 bg-white'
                                            }`}
                                        >
                                            {checked && <Check size={11} strokeWidth={3} />}
                                        </span>
                                    </button>
                                );
                            })
                        ) : (
                            !(trimmedSearch && !searchExists) && (
                                <p className="text-xs text-slate-400 text-center py-4">{emptyMessage}</p>
                            )
                        )}
                    </div>

                    {/* Add New Footer */}
                    <div className="p-2 border-t border-slate-100 bg-slate-50 flex items-center gap-2">
                        <input
                            type="text"
                            value={newItemText}
                            onChange={(e) => setNewItemText(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddNew(newItemText);
                                } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setIsOpen(false);
                                }
                            }}
                            placeholder={addPlaceholder}
                            className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-500/15"
                        />
                        <button
                            type="button"
                            disabled={!newItemText.trim() || adding}
                            onClick={() => handleAddNew(newItemText)}
                            className="bg-astro-navy text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 shrink-0"
                        >
                            {adding ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                            <span>Add New</span>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
