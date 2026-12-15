import { notFound } from 'next/navigation';
import { demoEnabled } from './deployment.mjs';
import Notebook from './preview.jsx';

export const dynamic = 'force-dynamic';
export default function Page() {
  if (!demoEnabled(process.env)) notFound();
  return <Notebook />;
}
