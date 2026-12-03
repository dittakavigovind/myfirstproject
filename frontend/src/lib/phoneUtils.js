export const COUNTRY_CODES = [
    { code: '+91', iso: 'in', minLength: 10, maxLength: 10 },
    { code: '+1', iso: 'us', minLength: 10, maxLength: 10 },
    { code: '+1', iso: 'ca', minLength: 10, maxLength: 10 },
    { code: '+44', iso: 'gb', minLength: 10, maxLength: 10 },
    { code: '+81', iso: 'jp', minLength: 10, maxLength: 10 },
    { code: '+61', iso: 'au', minLength: 9, maxLength: 9 },
    { code: '+60', iso: 'my', minLength: 9, maxLength: 10 },
    { code: '+971', iso: 'ae', minLength: 9, maxLength: 9 },
    { code: '+65', iso: 'sg', minLength: 8, maxLength: 8 },
];

/**
 * Normalizes a phone number entered manually or via browser/OS autofill:
 * strips an autofilled country dial code (+91 / 91...) and any leading trunk '0'
 * before enforcing the country's maxLength.
 */
export function normalizePhoneInput(rawValue, country) {
    const trimmed = String(rawValue || "").trim();
    const hasPlusPrefix = trimmed.startsWith("+");
    let digits = trimmed.replace(/\D/g, "");
    const dialDigits = country.code.replace(/\D/g, "");

    if (
        dialDigits &&
        digits.startsWith(dialDigits) &&
        (
            (hasPlusPrefix && digits.length > dialDigits.length) ||
            (digits.length > country.maxLength &&
                digits.slice(dialDigits.length).replace(/^0+/, "").length >= country.minLength)
        )
    ) {
        digits = digits.slice(dialDigits.length);
    }

    digits = digits.replace(/^0+/, "");

    return digits.slice(0, country.maxLength);
}
