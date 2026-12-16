import { notFound } from 'next/navigation';
import { backofficeEnabled } from '../deployment.mjs';
import { brandTitle } from '../backoffice/brand.mjs';
import BackofficeShell from '../backoffice/shell.jsx';

// field-notebook S1, S4: the address of the plot notebook, /cuaderno (and /cuaderno?lote=<plotId>). The same backoffice,
// gated the same way, with its login; after it the notebook shows on its own full page (notebook-look S2).
export const dynamic = 'force-dynamic';
export const metadata = { title: brandTitle('Cuaderno de campo'), robots: { index: false, follow: false } };
export default function Page() {
  if (!backofficeEnabled(process.env)) notFound();
  return <BackofficeShell entry="cuaderno" />;
}
