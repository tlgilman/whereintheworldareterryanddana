"use client";

export default function HikesError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="min-h-screen bg-gray-50 text-gray-800">
      <div className="max-w-5xl mx-auto px-4 py-8 space-y-4">
        <h1 className="text-3xl font-extrabold text-gray-900">Hikes</h1>
        <p className="text-gray-700">The hikes page could not be shown. Try again in a moment.</p>
        <button
          type="button"
          onClick={() => reset()}
          className="bg-blue-600 text-white font-semibold px-4 py-2 rounded-xl text-sm"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
