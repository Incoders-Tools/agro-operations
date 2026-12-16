import { notFound } from 'next/navigation';
import { backofficeEnabled } from '../deployment.mjs';
import { brandTitle } from './brand.mjs';
import BackofficeShell from './shell.jsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: brandTitle(), robots: { index: false, follow: false } };
export default function Page() {
  if (!backofficeEnabled(process.env)) notFound();
  return <BackofficeShell entry="backoffice" />;
}
