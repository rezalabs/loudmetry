import type { Metadata } from 'next';
import { FaqSection } from '@/components/FaqSection';
import { SHARED_OPEN_GRAPH, SHARED_TWITTER } from '@/lib/site-metadata';

const title = 'Field Guide to Loudness | Loudmetry';
const description =
  'Loudmetry: technical documentation on LUFS, True Peak, LRA, and loudness standards for streaming and broadcast.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/faq' },
  openGraph: {
    ...SHARED_OPEN_GRAPH,
    url: '/faq',
    title,
    description,
  },
  twitter: {
    ...SHARED_TWITTER,
    title,
    description,
  },
};

export default function FaqPage() {
  return <FaqSection />;
}
