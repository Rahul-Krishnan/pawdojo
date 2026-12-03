// Rules for archiving a dog, shared by the server actions and the pages.
//
// An archived dog keeps everything it has (sessions, lesson progress, streak,
// XP) but is hidden from the dog switcher and cannot be the active dog. An
// account that has dogs always keeps at least one that is not archived, so
// there is always a dog to train.

type MaybeArchived = { archived_at?: string | null };
type DogRef = { id: string } & MaybeArchived;

const NEED_ONE_LIVE_DOG = "You need at least one dog that isn't archived";

export function isArchived(dog: MaybeArchived): boolean {
  return dog.archived_at != null;
}

export function liveDogs<T extends MaybeArchived>(dogs: T[]): T[] {
  return dogs.filter((dog) => !isArchived(dog));
}

// The dog the app should show: the stored active dog if it can be, otherwise
// the first unarchived one. The last fallback (an archived dog) only exists so
// a page never crashes on an account the actions should not have produced.
export function resolveActiveDog<T extends DogRef>(
  dogs: T[],
  activeDogId: string | null | undefined
): T | null {
  const live = liveDogs(dogs);
  return live.find((dog) => dog.id === activeDogId) ?? live[0] ?? dogs[0] ?? null;
}

// nextActiveDogId is the dog to make active once this one is gone from the
// switcher, or null when the active dog does not need to change.
type RemovalPlan = { error: string } | { nextActiveDogId: string | null };

function planRemoval(
  dogs: DogRef[],
  dogId: string,
  activeDogId: string | null | undefined,
  onlyDogError: string
): RemovalPlan {
  const target = dogs.find((dog) => dog.id === dogId);
  if (!target) return { error: "Dog not found" };
  if (isArchived(target)) return { nextActiveDogId: null };
  if (dogs.length <= 1) return { error: onlyDogError };

  const otherLive = liveDogs(dogs).filter((dog) => dog.id !== dogId);
  if (otherLive.length === 0) return { error: NEED_ONE_LIVE_DOG };

  const shownDogId = resolveActiveDog(dogs, activeDogId)?.id;
  return { nextActiveDogId: shownDogId === dogId ? otherLive[0].id : null };
}

export function planArchive(
  dogs: DogRef[],
  dogId: string,
  activeDogId: string | null | undefined
): RemovalPlan | { alreadyArchived: true } {
  const target = dogs.find((dog) => dog.id === dogId);
  if (target && isArchived(target)) return { alreadyArchived: true };
  return planRemoval(dogs, dogId, activeDogId, "You can't archive your only dog");
}

export function planDelete(
  dogs: DogRef[],
  dogId: string,
  activeDogId: string | null | undefined
): RemovalPlan {
  return planRemoval(dogs, dogId, activeDogId, "You can't delete your only dog");
}
