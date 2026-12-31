"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type RequestRow = {
  id: string;
  createdAt: string;
  email: string;
  name: string;
  arrival: string;
  departure: string;
  hikeIds: string;
  partySize: string;
  note: string;
};

export default function HikeRequestsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [error, setError] = useState("");
  const isAdmin = session?.user?.role === "admin";

  useEffect(() => {
    if (status === "unauthenticated") router.push("/api/auth/signin");
  }, [status, router]);

  useEffect(() => {
    if (!isAdmin) return;
    fetch("/api/hike-requests")
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "Could not load requests");
        setRequests(Array.isArray(body.requests) ? body.requests : []);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load requests"));
  }, [isAdmin]);

  if (status === "loading") return <div className="p-8">Loading...</div>;
  if (!isAdmin) return <div className="p-8">Access Denied</div>;

  return (
    <main className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-5xl mx-auto space-y-4">
        <Link href="/admin" className="text-sm text-blue-700 underline">Back to admin</Link>
        <h1 className="text-3xl font-extrabold">Hike requests</h1>
        {error && <p role="alert">{error}</p>}
        {requests.length === 0 ? <p>No hike requests yet.</p> : (
          <ul className="space-y-3">
            {requests.map((request) => (
              <li key={request.id} className="bg-white border border-gray-200 rounded-xl p-4 text-sm">
                <p className="font-semibold">{request.name} · {request.email}</p>
                <p>{request.arrival} to {request.departure} · party of {request.partySize}</p>
                <p>Hikes: {request.hikeIds || "none"}</p>
                <p>{request.note}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
