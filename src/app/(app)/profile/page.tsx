import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { UserIcon, CheckIcon } from "@/components/icons";
import { SettingsPanel } from "@/components/profile/settings-panel";
import { SignOutButton } from "@/components/profile/sign-out-button";
import { EditDogForm } from "@/components/profile/edit-dog-form";
import { DeleteDogButton } from "@/components/profile/delete-dog-button";
import { ActivateDogButton } from "@/components/profile/activate-dog-button";
import { TimezoneSelector } from "@/components/profile/timezone-selector";
import { ArchiveDogButton } from "@/components/profile/archive-dog-button";
import { isArchived, liveDogs, resolveActiveDog } from "@/lib/dogs/archive";

function formatArchivedDate(archivedAt: string, timezone: string): string {
  return new Date(archivedAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: timezone,
  });
}

function formatAge(birthday: string | null): string {
  if (!birthday) return "Good dog";
  const born = new Date(birthday + "T00:00:00");
  const now = new Date();
  const totalMonths =
    (now.getFullYear() - born.getFullYear()) * 12 +
    (now.getMonth() - born.getMonth());
  if (totalMonths < 1) return "< 1 month old";
  if (totalMonths < 12) return `${totalMonths} month${totalMonths === 1 ? "" : "s"} old`;
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (months === 0) return `${years} year${years === 1 ? "" : "s"} old`;
  return `${years}y ${months}m old`;
}

export default async function ProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [{ data: profile }, { data: allDogs }] = await Promise.all([
    supabase.from("user_profiles").select("*").eq("id", user.id).single(),
    supabase.from("dogs").select("*").eq("user_id", user.id).order("created_at"),
  ]);

  const dogs = liveDogs(allDogs ?? []);
  const archivedDogs = (allDogs ?? []).filter(isArchived);
  const activeDogId = resolveActiveDog(allDogs ?? [], profile?.active_dog_id)?.id;
  // The last unarchived dog can be neither archived nor deleted: there must
  // always be a dog to train.
  const isLastLiveDog = dogs.length <= 1;

  return (
    <div className="px-4 pt-6 pb-4">
      <h1 className="mb-5 text-2xl font-bold font-heading text-gray-900 dark:text-gray-50">Profile</h1>

      <section className="mb-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500">
          Dogs
        </h2>
        <div className="space-y-3">
          {dogs.map((dog) => {
            const isActive = dog.id === activeDogId;
            return (
              <div
                key={dog.id}
                className={`rounded-2xl border p-5 transition-all ${
                  isActive
                    ? "border-primary-200 dark:border-primary-800/40 bg-primary-50/30 dark:bg-primary-950/10"
                    : "border-gray-100 dark:border-dark-border bg-surface-elevated dark:bg-dark-elevated"
                }`}
              >
                <div className="flex items-start justify-between">
                  <ActivateDogButton dogId={dog.id} isActive={isActive}>
                    <div className="flex items-center gap-4">
                      <Image src="/images/logo.svg" alt="" width={56} height={56} />
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-lg font-bold font-heading text-gray-900 dark:text-gray-50">{dog.name}</h3>
                          {isActive && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-success-100 dark:bg-success-900/40 px-2 py-0.5 text-[10px] font-semibold text-success-700 dark:text-success-300">
                              <CheckIcon size={10} />
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                          {[dog.breed, formatAge(dog.birthday)]
                            .filter((val) => val && val !== "Good dog")
                            .join(" · ") || "Good dog"}
                        </p>
                      </div>
                    </div>
                  </ActivateDogButton>
                  <div className="flex items-center gap-3 shrink-0">
                    {!isLastLiveDog && (
                      <ArchiveDogButton dogId={dog.id} dogName={dog.name} archived={false} />
                    )}
                    <DeleteDogButton
                      dogId={dog.id}
                      dogName={dog.name}
                      isLastDog={isLastLiveDog}
                    />
                    <EditDogForm
                      dogId={dog.id}
                      initialName={dog.name}
                      initialBreed={dog.breed}
                      initialBirthday={dog.birthday}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <Link
          href="/onboarding"
          className="mt-3 block rounded-2xl border-2 border-dashed border-gray-200 dark:border-dark-border py-4 text-center text-sm font-semibold text-primary-600 dark:text-primary-400 hover:border-primary-300 dark:hover:border-primary-700 hover:bg-primary-50/50 dark:hover:bg-primary-950/10 transition-all"
        >
          + Add Another Dog
        </Link>
      </section>

      {archivedDogs.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500">
            Archived
          </h2>
          <p className="mb-3 text-xs text-gray-400 dark:text-gray-500">
            Hidden from the dashboard. Their training history is kept.
          </p>
          <div className="space-y-3">
            {archivedDogs.map((dog) => (
              <div
                key={dog.id}
                className="rounded-2xl border border-gray-100 dark:border-dark-border bg-surface-elevated dark:bg-dark-elevated p-5"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-4 opacity-60">
                    <Image src="/images/logo.svg" alt="" width={40} height={40} />
                    <div>
                      <h3 className="text-base font-bold font-heading text-gray-900 dark:text-gray-50">
                        {dog.name}
                      </h3>
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        Archived {formatArchivedDate(dog.archived_at, profile?.timezone ?? "UTC")}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <ArchiveDogButton dogId={dog.id} dogName={dog.name} archived />
                    <DeleteDogButton dogId={dog.id} dogName={dog.name} isLastDog={false} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mb-6 rounded-2xl border border-gray-100 dark:border-dark-border bg-surface-elevated dark:bg-dark-elevated p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 dark:bg-dark-muted">
              <UserIcon size={24} className="text-gray-500 dark:text-gray-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Account</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">{user.email}</p>
              <div className="flex items-center gap-2 mt-0.5">
                <p className="text-xs text-gray-400 dark:text-gray-500">
                  Timezone: {profile?.timezone ?? "UTC"}
                </p>
                <TimezoneSelector currentTimezone={profile?.timezone ?? "UTC"} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <SettingsPanel />

      <div className="mt-6">
        <SignOutButton />
      </div>
    </div>
  );
}
