export const metadata = {
    title: "Way2Astro Admin Ops",
    description: "Mobile Operations Command Center for Way2Astro Admins",
    appleWebApp: {
        capable: true,
        statusBarStyle: "black-translucent",
        title: "W2A Admin",
    },
};

export default function AdminMobileLayout({ children }) {
    return children;
}
