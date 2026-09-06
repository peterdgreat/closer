export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6">
      <h1 className="text-3xl font-extrabold text-ink-900">Page not found</h1>
      <p className="mt-3 text-lg text-ink-700">Go back to Closer and try again.</p>
      <a href="/home" className="btn-primary mt-8">
        Home
      </a>
    </main>
  );
}
