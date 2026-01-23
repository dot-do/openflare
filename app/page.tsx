import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8">
      <div className="max-w-3xl text-center">
        <h1 className="text-5xl font-bold mb-6">OpenFlare</h1>
        <p className="text-xl text-muted-foreground mb-8">
          Run Cloudflare Workers and Durable Objects on any infrastructure.
          One codebase. Any platform. Zero vendor lock-in.
        </p>
        <div className="flex gap-4 justify-center">
          <Link
            href="/docs"
            className="inline-flex items-center justify-center rounded-md bg-primary px-6 py-3 text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
          >
            Get Started
          </Link>
          <a
            href="https://github.com/dot-do/openflare"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-md border border-input px-6 py-3 font-medium hover:bg-accent transition-colors"
          >
            GitHub
          </a>
        </div>
      </div>
    </main>
  );
}
