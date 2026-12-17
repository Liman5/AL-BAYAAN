const nextConfig = {
  reactStrictMode: true,
  images: {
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
