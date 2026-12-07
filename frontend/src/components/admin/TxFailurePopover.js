"use client";

import { useState, useRef, useEffect } from 'react';
import { Info } from 'lucide-react';
import { getTxFailureSummary } from '../../lib/txFailureUtils';

export default function TxFailurePopover({ tx, theme = 'dark', trigger }) {
    const summary = getTxFailureSummary(tx);
    const [open, setOpen] = useState(false);
    const [pinned, setPinned] = useState(false);
    const [coords, setCoords] = useState({ top: 0, left: 0 });
    const triggerRef = useRef(null);
    const popoverRef = useRef(null);

    const updatePosition = () => {
        if (!triggerRef.current || typeof window === 'undefined') return;
        const rect = triggerRef.current.getBoundingClientRect();
        const popWidth = 296;
        const popHeight = 220;
        const margin = 12;

        let left = rect.right - popWidth;
        if (left < margin) left = Math.min(rect.left, window.innerWidth - popWidth - margin);
        if (left < margin) left = margin;

        const spaceBelow = window.innerHeight - rect.bottom;
        const top = spaceBelow >= popHeight + 16
            ? rect.bottom + 8
            : Math.max(margin, rect.top - popHeight - 8);

        setCoords({ top, left });
    };

    useEffect(() => {
        if (!pinned) return;
        const handleOutside = (e) => {
            if (
                triggerRef.current &&
                !triggerRef.current.contains(e.target) &&
                popoverRef.current &&
                !popoverRef.current.contains(e.target)
            ) {
                setPinned(false);
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, [pinned]);

    if (!summary) {
        return trigger;
    }

    const isDark = theme === 'dark';
    const dotClass =
        summary.tone === 'amber'
            ? 'bg-amber-400'
            : summary.tone === 'slate'
                ? 'bg-slate-400'
                : 'bg-red-400';

    const pillBorder =
        summary.tone === 'amber'
            ? (isDark ? 'border-amber-500/30 bg-amber-500/10 text-amber-300' : 'border-amber-200 bg-amber-50 text-amber-800')
            : summary.tone === 'slate'
                ? (isDark ? 'border-slate-700 bg-slate-800 text-slate-300' : 'border-slate-200 bg-slate-100 text-slate-700')
                : (isDark ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-red-200 bg-red-50 text-red-700');

    return (
        <div
            ref={triggerRef}
            className="inline-flex items-center"
            onMouseEnter={() => {
                updatePosition();
                setOpen(true);
            }}
            onMouseLeave={() => {
                if (!pinned) setOpen(false);
            }}
        >
            <button
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    updatePosition();
                    setPinned((prev) => {
                        const next = !prev;
                        setOpen(next);
                        return next;
                    });
                }}
                className="inline-flex items-center gap-1 cursor-help focus:outline-none"
                aria-label="View transaction failure details"
            >
                {trigger}
                <Info
                    size={12}
                    className={
                        summary.tone === 'amber'
                            ? 'text-amber-400 shrink-0'
                            : summary.tone === 'slate'
                                ? 'text-slate-400 shrink-0'
                                : 'text-red-400 shrink-0'
                    }
                />
            </button>

            {open && (
                <div
                    ref={popoverRef}
                    style={{ top: `${coords.top}px`, left: `${coords.left}px`, width: '296px' }}
                    className={`fixed z-[120] rounded-xl border p-3.5 text-left shadow-2xl transition-opacity ${
                        isDark
                            ? 'bg-slate-950 border-slate-700 text-slate-200 shadow-black/70'
                            : 'bg-white border-slate-200 text-slate-800 shadow-slate-900/15'
                    }`}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                            <span className="text-xs font-bold leading-tight">{summary.headline}</span>
                        </div>
                        {summary.attemptCount != null && (
                            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${pillBorder}`}>
                                {summary.attemptCount} {summary.attemptCount === 1 ? 'attempt' : 'attempts'}
                            </span>
                        )}
                    </div>

                    <p className={`text-[11px] leading-relaxed mb-2.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {summary.message}
                    </p>

                    {(summary.source || summary.step || summary.reason || summary.code) && (
                        <div className={`rounded-lg border p-2 space-y-1 text-[11px] font-mono ${
                            isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-slate-50 border-slate-200'
                        }`}>
                            {summary.source && (
                                <div className="flex justify-between gap-2">
                                    <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>Source:</span>
                                    <span className="font-semibold truncate">{summary.source}</span>
                                </div>
                            )}
                            {summary.step && (
                                <div className="flex justify-between gap-2">
                                    <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>Step:</span>
                                    <span className="font-semibold truncate">{summary.step}</span>
                                </div>
                            )}
                            {summary.reason && (
                                <div className="flex justify-between gap-2">
                                    <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>Reason:</span>
                                    <span className={`font-semibold truncate ${
                                        summary.tone === 'amber'
                                            ? (isDark ? 'text-amber-300' : 'text-amber-700')
                                            : (isDark ? 'text-red-300' : 'text-red-700')
                                    }`}>{summary.reason}</span>
                                </div>
                            )}
                            {summary.code && (
                                <div className="flex justify-between gap-2">
                                    <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>Code:</span>
                                    <span className="truncate">{summary.code}</span>
                                </div>
                            )}
                        </div>
                    )}

                    {summary.needsSync && (
                        <div className={`mt-2 text-[10px] font-medium ${isDark ? 'text-indigo-300' : 'text-indigo-600'}`}>
                            Tip: Click &quot;Check&quot; below to sync live Razorpay failure details.
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
