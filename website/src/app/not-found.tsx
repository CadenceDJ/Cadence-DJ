import Button from "@/components/Button";

export const metadata = {
  title: "Page Not Found",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <section className="flex min-h-[80vh] flex-col items-center justify-center px-6 py-32 text-center">
      <h1 className="gradient-text text-8xl font-extrabold tracking-tight sm:text-9xl">
        404
      </h1>

      <p className="mt-6 text-xl font-medium text-text-2 sm:text-2xl">
        This page doesn&apos;t exist
      </p>

      <div className="mt-10 flex flex-col items-center gap-4 sm:flex-row">
        <Button href="/" variant="primary" size="lg">
          Back to Home
        </Button>
        <Button href="/guides" variant="secondary" size="lg">
          Browse Guides
        </Button>
      </div>
    </section>
  );
}
