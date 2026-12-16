// lib/firebase-admin.ts
import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getAuth, Auth } from 'firebase-admin/auth';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { getStorage, Storage } from 'firebase-admin/storage';

/** Error propio: su mensaje solo trae NOMBRES de variables (nunca valores), así que es seguro registrarlo. */
class ConfigFaltanteError extends Error {}

let adminApp: App;
let adminAuth: Auth;
let adminDb: Firestore;
let adminStorage: Storage;

try {
  // Inicializar solo si no existe
  if (!getApps().length) {
    console.log('🔵 [firebase-admin] Inicializando Firebase Admin...');
    
    // Validar que las variables de entorno existan
    const requiredEnvVars = [
      'FIREBASE_PROJECT_ID',
      'FIREBASE_CLIENT_EMAIL',
      'FIREBASE_PRIVATE_KEY',
    ];
    
    const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
    
    if (missingVars.length > 0) {
      throw new ConfigFaltanteError(
        `❌ Faltan variables de entorno: ${missingVars.join(', ')}\n` +
        'Asegúrate de que el archivo .env.local tiene las credenciales de Firebase Admin.'
      );
    }
    
    // C4C-FA (H-V60): aquí se imprimían el ID del proyecto, el correo de la cuenta de servicio y el largo de la llave. Ningún
    // identificador de la credencial se imprime, tampoco en desarrollo (prueba estática: lib/seguridad/firebaseAdminSinSecretos.test.ts).
    console.log('🔵 [firebase-admin] Variables de entorno encontradas');
    
    const serviceAccount = {
      type: process.env.FIREBASE_TYPE || 'service_account',
      project_id: process.env.FIREBASE_PROJECT_ID,
      private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
      private_key: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      client_id: process.env.FIREBASE_CLIENT_ID,
      auth_uri: process.env.FIREBASE_AUTH_URI || 'https://accounts.google.com/o/oauth2/auth',
      token_uri: process.env.FIREBASE_TOKEN_URI || 'https://oauth2.googleapis.com/token',
      auth_provider_x509_cert_url: process.env.FIREBASE_AUTH_PROVIDER_X509_CERT_URL || 'https://www.googleapis.com/oauth2/v1/certs',
      client_x509_cert_url: process.env.FIREBASE_CLIENT_X509_CERT_URL,
    };

    adminApp = initializeApp({
      credential: cert(serviceAccount as any),
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    });

    console.log('✅ [firebase-admin] Firebase Admin inicializado correctamente');
  } else {
    adminApp = getApps()[0];
    console.log('✅ [firebase-admin] Usando instancia existente de Firebase Admin');
  }

  adminAuth = getAuth(adminApp);
  adminDb = getFirestore(adminApp);
  adminStorage = getStorage(adminApp);

  console.log('✅ [firebase-admin] Auth, Firestore y Storage inicializados');
} catch (error) {
  // C4C-FA (H-V60): el mensaje de un error de `cert()` puede citar material de la credencial (p. ej. «Failed to parse private
  // key: » + el texto del analizador de la llave), así que no se imprime ni se vuelve a lanzar el error original. Solo el nombre
  // de la clase, el código estándar de firebase-admin (`app/invalid-credential`) y un texto fijo; las variables que faltan sí se
  // dicen (es nuestro propio error y solo nombra variables).
  if (error instanceof ConfigFaltanteError) {
    console.error('❌ [firebase-admin] No se pudo inicializar Firebase Admin:', error.message);
    throw error;
  }
  const nombre = error instanceof Error ? error.name : typeof error;
  const codigoBruto = (error as { code?: unknown } | null)?.code;
  const codigo = typeof codigoBruto === 'string' && /^[a-z-]+\/[a-z-]+$/.test(codigoBruto) ? codigoBruto : undefined;
  const resumen = `${nombre}${codigo ? ` (${codigo})` : ''}`;
  console.error(`❌ [firebase-admin] No se pudo inicializar Firebase Admin: ${resumen}. Revisa las credenciales (sin imprimirlas).`);
  throw new Error(`[firebase-admin] No se pudo inicializar Firebase Admin: ${resumen}.`);
}

export { adminApp, adminAuth, adminDb, adminStorage };