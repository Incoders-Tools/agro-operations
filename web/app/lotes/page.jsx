import { notFound } from 'next/navigation';
import { backofficeEnabled } from '../deployment.mjs';
import { brandTitle } from '../backoffice/brand.mjs';
import BackofficeShell from '../backoffice/shell.jsx';

// S8: the field address of the plot search. The same backoffice, gated the same way, starting on "Buscar lote".
export const dynamic = 'force-dynamic';
export const metadata = { title: brandTitle('Buscar lote'), robots: { index: false, follow: false } };
export default function Page() {
  if (!backofficeEnabled(process.env)) notFound();
  return <BackofficeShell entry="lotes" />;
}
