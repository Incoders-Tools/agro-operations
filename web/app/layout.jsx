import './style.css';

// Every page renders per request, so each gets the nonce of its Content-Security-Policy (proxy.js), the 404 page too.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cuaderno de campo · Demostración local', robots: { index: false, follow: false } };
export default function Layout({ children }) {
  return <html lang="es"><body>{children}</body></html>;
}
