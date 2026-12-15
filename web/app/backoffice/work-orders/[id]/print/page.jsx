import { notFound } from 'next/navigation';
import { backofficeEnabled } from '../../../../deployment.mjs';
import { brandTitle } from '../../../brand.mjs';
import WorkOrderPrint from '../../../print.jsx';
import '../../../brand.css';
import '../../../help.css';
import '../../../print.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: brandTitle('Orden de trabajo'), robots: { index: false, follow: false } };
// Gated like the backoffice page (deployment.mjs backofficeEnabled).
export default async function Page({ params }) {
  if (!backofficeEnabled(process.env)) notFound();
  const { id } = await params;
  return <WorkOrderPrint id={id} />;
}
