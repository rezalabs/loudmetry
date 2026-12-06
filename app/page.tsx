import type { Metadata } from 'next';
import { AnalyzerSection } from '@/components/AnalyzerSection';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

export default function HomePage() {
  return <AnalyzerSection />;
}
