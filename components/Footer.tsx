import Link from 'next/link';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <p>
          Loudmetry by{' '}
          <a href="https://github.com/rezalabs" target="_blank" rel="noopener noreferrer">
            RezaLabs
          </a>
        </p>
        <nav className="footer-links" aria-label="Footer">
          <Link href="/privacy">Privacy</Link>
          <a href="https://github.com/rezalabs/loudmetry" target="_blank" rel="noopener noreferrer">
            Source
          </a>
          <a href="https://www.itu.int/rec/R-REC-BS.1770" target="_blank" rel="noopener noreferrer">
            ITU-R BS.1770
          </a>
        </nav>
      </div>
    </footer>
  );
}
