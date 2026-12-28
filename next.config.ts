import type { NextConfig } from "next";

/** Archivos del hijo aislado de PDF que hay que incluir en cada función que lo lanza (registrar y, desde 1a-1c-3b, el chat). */
const HIJO_PDF_TRACING: string[] = [
  "./lib/moddulo/documentos/pdf/hijoPdf.mjs",
  "./lib/moddulo/documentos/pdf/nucleoPdf.mjs",
  "./lib/moddulo/documentos/pdf/protocoloPdf.mjs",
  "./node_modules/pdf-parse/**/*",
  "./node_modules/pdfjs-dist/**/*",
  "./node_modules/@napi-rs/canvas/**/*",
  "./node_modules/@napi-rs/canvas-*/**/*",
];

const nextConfig: NextConfig = {
  // pdf-parse v2 + pdfjs-dist: empaquetados por Next pierden el worker de pdfjs y TODO PDF sale ilegible (H-V149).
  serverExternalPackages: ["pdf-parse", "pdfjs-dist"],
  // El hijo aislado de PDF (H-V161, 1a-1c-2) es un script que la ruta LANZA con `node`, no algo que importe: el rastreo automático de Vercel no lo ve, y sin sus archivos la
  // función desplegada no puede leer ningún PDF (el padre ya no carga pdf.js). Se listan el script y todo lo que carga. La llave es el patrón de la ruta con `*` en lugar de
  // `[projectId]`: en un glob los corchetes son una CLASE de caracteres, no texto (medido en el `.nft.json` tras `next build`: ver la guía y H-V173+). Desde 1a-1c-3b el chat usa la misma lista (`HIJO_PDF_TRACING`). `@napi-rs/canvas*` trae el binario nativo de la plataforma que se haya instalado (Linux en Vercel, Mac en local).
  outputFileTracingIncludes: {
    "/api/moddulo/projects/*/documentos/registrar": HIJO_PDF_TRACING,
    // 1a-1c-3b: el chat lee los PDF por el MISMO hijo aislado, así que necesita la misma lista (la llave lleva `*`: en un glob los corchetes son una clase de caracteres).
    "/api/moddulo/chat/*": HIJO_PDF_TRACING,
    // RUTA TEMPORAL (vista-previa-diag, se elimina en el corte que registre las mediciones): mide el lector aislado en una vista previa; necesita lo mismo que el chat para poder lanzarlo.
    "/api/diagnostico-vista-previa/pdf": HIJO_PDF_TRACING,
  },
  // Imágenes permitidas
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "plus.unsplash.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        port: "",
        pathname: "/**",
      },
    ],
  },

  // Redirect 301 — renombrado de URL
  async redirects() {
    return [
      {
        source: '/condiciones-asesorias-gratuitas',
        destination: '/condiciones-sesiones-diagnostico-gratuitas',
        permanent: true,
      },
    ];
  },

  // Headers de seguridad, SEO y caché
  async headers() {
    const isProduction = process.env.NEXT_PUBLIC_ENVIRONMENT === 'production';

    return [
      {
        // Caché de larga duración para assets estáticos de /public/
        source: '/:path(icons|images)/:file*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // Headers globales para todas las rutas
        source: '/:path*',
        headers: [
          // Control de indexación
          {
            key: 'X-Robots-Tag',
            value: isProduction ? 'index, follow' : 'noindex, nofollow',
          },
          // Seguridad
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
        ],
      },
      {
        // Permitir iframe de Shiny Apps SOLO en /sefix
        source: '/sefix',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-src 'self' https://*.shinyapps.io https://kj6hbt-ra0l-s0nchez.shinyapps.io;",
          },
        ],
      },
      {
        // Dictado de voz del chat de Fontana (Web Speech API): necesita el
        // micrófono. Solo esta ruta lo habilita; el resto del sitio mantiene
        // el `microphone=()` global de arriba. Va DESPUÉS del bloque global
        // para que gane esta entrada (Next.js: última coincidencia con la
        // misma `key` prevalece).
        source: '/centinela/fontana',
        headers: [
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(self), geolocation=()',
          },
        ],
      },
    ];
  },

  // TypeScript estricto
  typescript: {
    ignoreBuildErrors: false,
    // `next build` (Next >= 16.3) corre `tsc --project <este archivo>` sobre
    // todo el proyecto, pruebas incluidas. Vercel no sube functions/
    // (.vercelignore) y dos pruebas de lib/geo importan desde ahí. Este
    // tsconfig extiende el principal y solo excluye las pruebas del build;
    // `tsc --noEmit` y vitest siguen usando tsconfig.json y revisan todo.
    tsconfigPath: "tsconfig.build.json",
  },
  
  // Optimizaciones
  compress: true,
  poweredByHeader: false,
};

export default nextConfig;

