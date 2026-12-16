import { notFound, redirect } from 'next/navigation';
import { demoEnabled, rootDestination } from './deployment.mjs';
import Notebook from './preview.jsx';

export const dynamic = 'force-dynamic';
// S8: wherever the demo notebook is off (staging), / opens the backoffice login.
export default function Page() {
  const destination = rootDestination(process.env);
  if (destination) redirect(destination);
  if (!demoEnabled(process.env)) notFound();
  return <Notebook />;
}
