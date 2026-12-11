"use client";

import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Slices an array for the requested page and returns pagination metadata.
 */
export function paginateItems(items, currentPage, pageSize) {
    const safeList = Array.isArray(items) ? items : [];
    const safeSize = Math.max(1, Number(pageSize) || 50);
    const totalItems = safeList.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
    const safePage = Math.min(Math.max(1, Number(currentPage) || 1), totalPages);
    const startIndex = (safePage - 1) * safeSize;
    const paginatedItems = safeList.slice(startIndex, startIndex + safeSize);

    return {
        paginatedItems,
        currentPage: safePage,
        pageSize: safeSize,
        totalItems,
        totalPages,
        startItem: totalItems === 0 ? 0 : startIndex + 1,
        endItem: Math.min(startIndex + safeSize, totalItems),
    };
}

function getPageNumbers(currentPage, totalPages) {
    if (totalPages <= 7) {
        return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const pages = [1];
    if (currentPage > 3) pages.push('...');

    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    for (let i = start; i <= end; i += 1) {
        pages.push(i);
    }

    if (currentPage < totalPages - 2) pages.push('...');
    pages.push(totalPages);

    return pages;
}

/**
 * Reusable pagination bar for admin tables.
 */
export default function TablePagination({
    currentPage,
    totalPages,
    totalItems,
    startItem,
    endItem,
    pageSize,
    onPageChange,
    onPageSizeChange,
    pageSizeOptions = [25, 50, 100, 200],
    itemLabel = 'items',
    position = 'bottom',
}) {
    if (totalItems === 0) return null;

    const pages = getPageNumbers(currentPage, totalPages);
    const borderClass = position === 'top' ? 'border-b border-slate-100 bg-white' : 'border-t border-slate-100 bg-slate-50/50';

    return (
        <div className={`px-4 py-3 ${borderClass} flex flex-wrap items-center justify-between gap-4 text-sm`}>
            <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-slate-500">
                <span>
                    Showing <span className="font-semibold text-slate-700">{startItem}</span>–
                    <span className="font-semibold text-slate-700">{endItem}</span> of{' '}
                    <span className="font-semibold text-slate-700">{totalItems}</span> {itemLabel}
                </span>

                {onPageSizeChange && (
                    <label className="flex items-center gap-2">
                        <span className="text-slate-500">Rows:</span>
                        <select
                            value={pageSize}
                            onChange={(e) => onPageSizeChange(Number(e.target.value))}
                            className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 cursor-pointer"
                            aria-label="Rows per page"
                        >
                            {pageSizeOptions.map((size) => (
                                <option key={size} value={size}>
                                    {size}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
            </div>

            {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => onPageChange(currentPage - 1)}
                        disabled={currentPage <= 1}
                        className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition ${
                            currentPage <= 1
                                ? 'opacity-40 cursor-not-allowed text-slate-400 bg-slate-50 border-slate-200'
                                : 'text-slate-700 bg-white hover:bg-slate-100 border-slate-200 shadow-sm'
                        }`}
                        aria-label="Previous page"
                    >
                        <ChevronLeft size={16} />
                        <span className="hidden sm:inline">Prev</span>
                    </button>

                    {pages.map((p, idx) =>
                        p === '...' ? (
                            <span
                                key={`ellipsis-${idx}`}
                                className="px-2 text-slate-400 font-semibold select-none"
                            >
                                …
                            </span>
                        ) : (
                            <button
                                key={p}
                                type="button"
                                onClick={() => onPageChange(p)}
                                className={`min-w-[34px] h-8 px-2 rounded-lg text-xs sm:text-sm font-semibold transition ${
                                    p === currentPage
                                        ? 'bg-indigo-600 text-white shadow-sm'
                                        : 'text-slate-700 bg-white hover:bg-slate-100 border border-slate-200'
                                }`}
                                aria-label={`Page ${p}`}
                                aria-current={p === currentPage ? 'page' : undefined}
                            >
                                {p}
                            </button>
                        )
                    )}

                    <button
                        type="button"
                        onClick={() => onPageChange(currentPage + 1)}
                        disabled={currentPage >= totalPages}
                        className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition ${
                            currentPage >= totalPages
                                ? 'opacity-40 cursor-not-allowed text-slate-400 bg-slate-50 border-slate-200'
                                : 'text-slate-700 bg-white hover:bg-slate-100 border-slate-200 shadow-sm'
                        }`}
                        aria-label="Next page"
                    >
                        <span className="hidden sm:inline">Next</span>
                        <ChevronRight size={16} />
                    </button>
                </div>
            )}
        </div>
    );
}
