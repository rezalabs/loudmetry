import type { Metadata } from 'next';
import { PrivacySection } from '@/components/PrivacySection';
import { SHARED_OPEN_GRAPH, SHARED_TWITTER } from '@/lib/site-metadata';

const title = 'Privacy Policy | Loudmetry';
const description =
  'Loudmetry privacy policy. All audio processing is local. No audio data leaves your browser.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/privacy' },
  openGraph: {
    ...SHARED_OPEN_GRAPH,
    url: '/privacy',
    title,
    description,
  },
  twitter: {
    ...SHARED_TWITTER,
    title,
    description,
  },
};

export default function PrivacyPage() {
  return <PrivacySection />;
}
