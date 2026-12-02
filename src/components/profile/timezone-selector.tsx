"use client";

import { useState } from "react";
import { updateTimezone } from "@/app/actions/update-profile";
import { useRouter } from "next/navigation";
import { playSuccess } from "@/lib/sounds";

const commonTimezones = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Asia/Tokyo",
  "Asia/Shanghai",
  "Asia/Kolkata",
  "Australia/Sydney",
  "UTC",
];

const SAVE_FAILED = "Failed to update. Please try again.";

export function TimezoneSelector({ currentTimezone }: { currentTimezone: string }) {
  const [editing, setEditing] = useState(false);
  const [timezone, setTimezone] = useState(currentTimezone);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  // A stored zone outside the short list (eg America/Phoenix) must still be an
  // option. Without it the select has no match for its value, the browser
  // shows the first entry instead, and Save silently re-saves the old zone.
  const options = commonTimezones.includes(currentTimezone)
    ? commonTimezones
    : [currentTimezone, ...commonTimezones];

  if (!editing) {
    return (
      <button
        onClick={() => setEditing(true)}
        className="text-xs text-primary-600 hover:text-primary-700 font-medium transition-colors"
      >
        Change
      </button>
    );
  }

  async function handleSave() {
    setLoading(true);
    setError(null);
    try {
      const result = await updateTimezone(timezone);
      if (result.success) {
        playSuccess();
        setEditing(false);
        router.refresh();
      } else {
        setError(result.error ?? SAVE_FAILED);
      }
    } catch {
      // The call itself can reject (network drop, a deploy that changed the
      // action id). Without this the button stayed disabled on "..." forever.
      setError(SAVE_FAILED);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-2">
      <div className="flex items-center gap-2">
        <select
          aria-label="Timezone"
          value={timezone}
          onChange={(event) => setTimezone(event.target.value)}
          className="flex-1 rounded-lg border border-gray-200 dark:border-dark-border bg-gray-50 dark:bg-dark-muted px-2 py-1.5 text-xs text-gray-900 dark:text-gray-100 focus:border-primary-500 focus:outline-none"
        >
          {options.map((tz) => (
            <option key={tz} value={tz}>
              {tz.replace(/_/g, " ")}
            </option>
          ))}
        </select>
        <button
          onClick={handleSave}
          disabled={loading}
          className="rounded-lg bg-success-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-success-700 disabled:opacity-50 transition-colors"
        >
          {loading ? "..." : "Save"}
        </button>
        <button
          onClick={() => {
            setEditing(false);
            setTimezone(currentTimezone);
            setError(null);
          }}
          className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
        >
          Cancel
        </button>
      </div>
      {error && (
        <p className="mt-1.5 rounded bg-red-50 dark:bg-red-950/30 px-2 py-1 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
