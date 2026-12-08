/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  experimental: {
    serverComponentsExternalPackages: ['mssql', 'tedious', 'iconv-lite', 'sql.js'],
    outputFileTracingIncludes: {
      '/api/v1/connector/release': ['./src/lib/connector/release-artifact/**/*'],
      '/api/v1/operacoes/health': ['./src/lib/connector/release-artifact/manifest.json'],
      '/api/v1/operacoes/connectors': ['./src/lib/connector/release-artifact/manifest.json'],
      '/api/mapa-registral/sicar-base/importar': ['./node_modules/sql.js/dist/sql-wasm.wasm'],
    },
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  // TODO(seguranca): Resolver warnings de lint e remover ignoreDuringBuilds
  eslint: {
    ignoreDuringBuilds: true,
  },
  // Reativação da checagem estrita de tipos no build
  typescript: {
    ignoreBuildErrors: false,
  },
  async headers() {
    const isDev = process.env.NODE_ENV !== 'production';
    const cspScriptSrc = isDev
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval';"
      : "script-src 'self' 'unsafe-inline';";

    let supabaseOrigin = '';
    try {
      if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
        supabaseOrigin = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin;
      }
    } catch {
      supabaseOrigin = '';
    }
    const supabaseHttpSources = ['https://*.supabase.co', supabaseOrigin].filter(Boolean).join(' ');

    // Servidor de arquivos do FIORIX Connector (rede interna) — inclui HTTP/HTTPS local quando disponível
    const documentalFileOrigins = (
      process.env.DOCUMENTAL_FILE_SERVER_CSP_ORIGINS ||
      'http://localhost:8765 http://127.0.0.1:8765 https://localhost:8765 https://127.0.0.1:8765 http://*:8765 https://*:8765'
    )
      .split(/[\s,]+/)
      .filter(Boolean)
      .join(' ');

    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(self), geolocation=()',
          },
          {
            key: 'Content-Security-Policy',
            value: `default-src 'self'; ${cspScriptSrc} style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://*.googleapis.com https://*.gstatic.com https://*.googleusercontent.com ${supabaseHttpSources}; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' blob: data: https://*.googleapis.com https://api.openai.com ${supabaseHttpSources} wss://*.supabase.co ${documentalFileOrigins}; worker-src 'self' blob:; child-src 'self' blob: data:; frame-src 'self' blob: data: https://*.supabase.co; frame-ancestors 'self'; form-action 'self'; object-src 'self' blob: data:; base-uri 'self';`,
          },
        ],
      },
      {
        // Impede cache de respostas de API com dados sensíveis (holerites, BI, colaboradores)
        source: '/api/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate',
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/respostas-google',
        destination: '/avaliacoes',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
