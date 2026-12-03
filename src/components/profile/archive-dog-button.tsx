"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { archiveDog, unarchiveDog } from "@/app/actions/archive-dog";
import { playTap } from "@/lib/sounds";

// Archive or bring back a dog. No confirmation step: nothing is lost and the
// other button undoes it.
export function ArchiveDogButton({
  dogId,
  dogName,
  archived,
}: {
  dogId: string;
  dogName: string;
  archived: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const label = archived ? "Unarchive" : "Archive";

  async function handleClick() {
    setLoading(true);
    setError(null);
    playTap();
    try {
      const result = archived ? await unarchiveDog(dogId) : await archiveDog(dogId);
      if (result.error) {
        setError(result.error);
      } else {
        router.refresh();
      }
    } catch {
      setError(`Failed to ${label.toLowerCase()}. Please try again.`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end">
      <button
        onClick={handleClick}
        disabled={loading}
        aria-label={`${label} ${dogName}`}
        className="text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-50 transition-colors"
      >
        {loading ? "..." : label}
      </button>
      {error && (
        <span role="alert" className="mt-1 max-w-[12rem] text-right text-xs text-red-600 dark:text-red-400">
          {error}
        </span>
      )}
    </span>
  );
}
