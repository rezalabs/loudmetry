import type { Metadata, Viewport } from 'next';
import { Overpass } from 'next/font/google';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { ServiceWorkerRegistration } from '@/components/ServiceWorkerRegistration';
import { SHARED_OPEN_GRAPH, SHARED_TWITTER, SITE_URL } from '@/lib/site-metadata';
import { BASE_PATH } from '@/lib/site-paths';
import './globals.css';

// One variable family for everything; its lettering descends from highway
// signage, which suits an engineering chart.
const overpass = Overpass({
  subsets: ['latin'],
  variable: '--nf-body',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Loudmetry | Precision Audio Loudness Meter',
  description:
    'Loudmetry: precision audio loudness analysis implementing ITU-R BS.1770-5. Measure Integrated LUFS, True Peak, and Loudness Range for streaming and broadcast.',
  keywords: [
    'LUFS meter',
    'loudness analyzer',
    'ITU-R BS.1770-5',
    'true peak meter',
    'loudness range',
    'LRA',
    'audio normalization',
    'EBU R128',
    'Loudmetry',
  ],
  authors: [{ name: 'RezaLabs', url: 'https://github.com/rezalabs' }],
  metadataBase: new URL(SITE_URL),
  icons: {
    icon: `${BASE_PATH}/images/icon.svg`,
    apple: `${BASE_PATH}/images/icon-512.png`,
  },
  openGraph: {
    ...SHARED_OPEN_GRAPH,
    url: SITE_URL + '/',
    title: 'Loudmetry | Precision Audio Loudness Meter',
    description:
      'ITU-R BS.1770-5 loudness analysis. Measure Integrated LUFS, True Peak, and LRA entirely in your browser.',
  },
  twitter: {
    ...SHARED_TWITTER,
    title: 'Loudmetry | Precision Audio Loudness Meter',
    description:
      'ITU-R BS.1770-5 loudness analysis. Measure Integrated LUFS, True Peak, and LRA entirely in your browser.',
  },
  manifest: `${BASE_PATH}/manifest.json`,
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Loudmetry',
  },
};

export const viewport: Viewport = {
  themeColor: '#F2F4EF',
  width: 'device-width',
  initialScale: 1,
};

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Loudmetry',
  url: SITE_URL + '/',
  operatingSystem: 'Web',
  applicationCategory: 'MultimediaApplication',
  description: 'Precision audio loudness meter following ITU-R BS.1770-5 specifications.',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  author: { '@type': 'Organization', name: 'RezaLabs', url: 'https://github.com/rezalabs' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={overpass.variable}>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
      </head>
      <body>
        <ServiceWorkerRegistration />
        <div className="app-shell">
          <Header />
          <main className="content-area">{children}</main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
