export function PrivacySection() {
  return (
    <article className="container document">
      <h1 className="page-title">Privacy Policy</h1>
      <p className="page-lead">
        At{' '}
        <a href="https://github.com/rezalabs" target="_blank" rel="noopener noreferrer">
          RezaLabs
        </a>
        , we believe your data belongs to you. Our Loudmetry loudness meter is designed with a{' '}
        <strong>privacy-first architecture</strong>.
      </p>

      <h2>Data processing</h2>
      <p>
        All audio analysis is performed locally in your browser using the Web Audio API.{' '}
        <strong>No audio files are ever uploaded, transmitted, or stored on our servers.</strong>{' '}
        The processing happens entirely within your device&apos;s memory and is cleared once the tab
        is closed.
      </p>

      <h2>Analytics and tracking</h2>
      <p>
        This application does not use cookies, third-party trackers, or analytics scripts. We do not
        collect information about your files, your location, or your identity.
      </p>

      <h2>Hosting</h2>
      <p>
        Loudmetry is delivered as static files by GitHub Pages. As with any website, GitHub records
        standard request data, including the visitor&apos;s IP address, when it serves those files.
        That logging belongs to the host, and the application neither collects nor receives it.
      </p>

      <h2>Offline usage</h2>
      <p>
        Once loaded, the application can function entirely without an internet connection. Our
        Service Worker caches the necessary assets (HTML, CSS, JS) to enable professional audio
        metering in isolated studio environments.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about this policy can be sent to{' '}
        <a href="mailto:security@rezalabs.com">security@rezalabs.com</a>.
      </p>
    </article>
  );
}
