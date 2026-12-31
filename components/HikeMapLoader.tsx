"use client";

import dynamic from "next/dynamic";

const HikeMap = dynamic(() => import("@/components/HikeMap"), {
  ssr: false,
  loading: () => <p className="text-sm text-gray-600">Loading the map…</p>,
});

export default HikeMap;
