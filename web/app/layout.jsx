import './style.css';

// Every page renders per request, so each gets the nonce of its Content-Security-Policy (proxy.js), the 404 page too.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cuaderno de campo · Demostración local', robots: { index: false, follow: false } };
// round-polish S14: the browser and iOS chrome take the colour of the brand mark's background (icon.svg, apple-icon.png).
export const viewport = { themeColor: '#183a3d' };
export default function Layout({ children }) {
  return <html lang="es"><body>{children}</body></html>;
}
