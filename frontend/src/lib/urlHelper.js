
/**
 * Resolves a potentially relative image path into a full URL.
 * Checks if the path is already absolute, otherwise prepends the backend base URL.
 */
// Build-time environment variables
const envApiUrl = process.env.NEXT_PUBLIC_API_URL; // e.g., 'http://192.168.29.133:5000/api'

// Fallback logic for local development if not set in .env
// Fallback logic for development vs production
const fallbackServer = process.env.NODE_ENV === 'production'
    ? "https://api.way2astro.com"
    : (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:5000` : "http://localhost:5000");

let computedApiBase = envApiUrl || `${fallbackServer}/api`;
let computedServerBase = computedApiBase.replace(/\/api$/, '');

export const SERVER_BASE = computedServerBase;
export const API_BASE = computedApiBase;

export const resolveImageUrl = (path) => {
    if (!path) return null;

    const trimmed = String(path).trim();
    if (!trimmed) return null;

    // Treat placeholder default-avatar.png values as unset so UI shows initial-letter fallback
    const lower = trimmed.toLowerCase().split('?')[0];
    if (lower === 'default-avatar.png' || lower.endsWith('/default-avatar.png')) {
        return null;
    }

    // Handle absolute URLs
    if (trimmed.startsWith('http') || trimmed.startsWith('data:')) {
        let transformed = trimmed;

        // 1. Fix localhost leftovers and convert to current SERVER_BASE
        if (transformed.includes('localhost:5000')) {
            transformed = transformed.replace('http://localhost:5000', SERVER_BASE);
        }

        // 2. Fix Mixed Content and ensure /api/uploads prefix for the live API
        if (transformed.includes('api.way2astro.com')) {
            // Force HTTPS
            transformed = transformed.replace('http://api.way2astro.com', 'https://api.way2astro.com');

            // Ensure /api/uploads/ instead of /uploads/ for reliable proxying
            if (transformed.includes('/uploads/') && !transformed.includes('/api/uploads/')) {
                transformed = transformed.replace('/uploads/', '/api/uploads/');
            }
            return transformed;
        }

        return transformed;
    }

    // Ensure path starts with a slash if it's relative
    const relativePath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;

    // If it's an upload from the backend, prepend SERVER_BASE and ensure /api prefix
    if (relativePath.startsWith('/uploads/')) {
        return `${SERVER_BASE}/api${relativePath}`;
    }

    // Otherwise, assume it's a frontend asset (relative to public folder)
    return relativePath;
};
