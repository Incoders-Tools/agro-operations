import { robotsRules } from './deployment.mjs';

// robots.txt (railway-staging S1): the pages already carry noindex; this keeps crawlers off every path.
export default function robots() {
  return robotsRules();
}
