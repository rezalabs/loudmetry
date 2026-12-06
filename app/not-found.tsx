import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="container not-found">
      <svg className="not-found-paper" viewBox="0 0 480 120" aria-hidden="true">
        <path className="not-found-trace" d="M0 96 H480" pathLength={1} />
      </svg>
      <h1 className="page-title">Page not found</h1>
      <p className="page-lead">
        The page you&apos;re looking for doesn&apos;t exist or has been moved.
      </p>
      <Link href="/" className="button button-primary">
        Go to the analyzer
      </Link>
    </div>
  );
}
