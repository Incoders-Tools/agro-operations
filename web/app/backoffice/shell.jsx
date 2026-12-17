import { themeBootScript, themeRootId } from './theme.mjs';
import { BlockingOverlay } from './blocking-overlay.jsx';
import Backoffice from './workspace.jsx';
import './brand.css';
import './help.css';
import './style.css';
import './orders.css';
import './business.css';
import './field-notebook.css';
import './dashboard.css';

// The backoffice root of every entry page (/backoffice, /lotes, /cuaderno); `entry` picks the section a session starts on (S8).
// S2: the inline script marks the root with the cached theme before the first paint; the client changes data-theme after
// hydration, so the root does not compare it with the server render. round-polish S13: the blocking loader sits beside
// the app, inside the themed root, so the app can turn inert under it.
export default function BackofficeShell({ entry }) {
  return <div id={themeRootId} className="bo-root" suppressHydrationWarning>
    <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
    <Backoffice entry={entry} />
    <BlockingOverlay />
  </div>;
}
