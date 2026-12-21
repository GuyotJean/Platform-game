// Uses local relative /api paths in local development,
// and your deployed backend URL when hosted on Cloudflare Pages / Vercel.
(function () {
    const host = window.location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '';
    // Replace with your live Render/Koyeb backend URL after deploying it (no trailing slash)
    window.API_BASE_URL = isLocal ? '' : 'https://YOUR-BACKEND-URL.onrender.com';
})();
