const nextConfig = {
  reactStrictMode: true,
  async headers() {
    // Let the Android WebView reuse ordinary static assets, never private data.
    const privatePaths = ['/api/admin/:path*', '/api/teacher/:path*', '/api/parent/:path*', '/api/student/:path*',
      '/api/auth/:path*', '/admin/:path*', '/teacher/:path*', '/parent/:path*', '/student/:path*'];
    return privatePaths.map(source => ({
      source,
      headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
    }));
  },
  images: {
    qualities: [60, 75],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
  // Photos importées du personnel (data/staff-photos) : incluses dans le
  // déploiement serverless pour que /api/staff-cards/photo/[filename]
  // puisse encore les lire (les nouvelles photos, elles, partent dans
  // Cloudflare R2 quand les variables R2_* sont configurées).
  outputFileTracingIncludes: {
    '/api/staff-cards/photo/**': ['./data/staff-photos/**/*'],
    // Modèle officiel du bulletin (HTML autonome, copié tel quel).
    '/api/bulletins/**': ['./data/bulletins/**/*'],
  },
};

export default nextConfig;
