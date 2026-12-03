const BIRTHDAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

// Returns an error message, or null when the birthday is acceptable. The
// <input type="date" max> attribute in the forms is a convenience only: it is
// trivially bypassed, so the server has to hold the line.
function validateBirthday(birthday: string): string | null {
  if (!BIRTHDAY_PATTERN.test(birthday)) {
    return "Birthday is not a valid date";
  }
  const parsed = new Date(birthday + "T00:00:00Z");
  // Date rolls impossible dates over (2024-02-30 becomes March 1), so require
  // the value to survive a round trip.
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== birthday
  ) {
    return "Birthday is not a valid date";
  }

  const now = new Date();
  // The server only knows UTC "today". Users east of UTC can be one calendar
  // day ahead, so allow a single day of slack rather than reject their today.
  if (parsed.getTime() > now.getTime() + DAY_MS) {
    return "Birthday can't be in the future";
  }
  // No lower bound on purpose. The edit form resubmits the stored birthday, so
  // a plausibility limit would block every edit (even a rename) of a dog whose
  // stored date predates it, and the value only drives an age label.
  return null;
}

export function validateDogInput(input: {
  name: string;
  breed: string | null;
  birthday?: string | null;
}): string | null {
  if (!input.name || input.name.trim().length === 0) {
    return "Dog name is required";
  }
  if (input.name.length > 50) {
    return "Dog name too long (max 50 characters)";
  }
  if (input.breed && input.breed.length > 100) {
    return "Breed name too long";
  }
  if (input.birthday) {
    return validateBirthday(input.birthday);
  }
  return null;
}
