/**
 * What counts as "not set".
 *
 * Medusa project code reads options from `process.env`, which is `undefined` for a variable that
 * is not defined and `""` for one that is defined empty, and a JSON body can say `null`. All three
 * mean "use the default or leave it out", never a value to send.
 */

/**
 * Whether a value stands for "not set".
 * @param value - Anything a caller passed for an optional field.
 * @returns True for `undefined`, `null` and the empty string.
 */
export function isUnset(value: unknown): value is undefined | null | "" {
  return value === undefined || value === null || value === "";
}

/**
 * Drop the keys whose value is `undefined`, so an unset field is absent from the object rather than
 * present as `undefined`, and the SDK's own defaults apply to it.
 * @param candidate - An object whose optional fields may hold `undefined`.
 * @returns A copy without those keys.
 */
export function omitUndefined<T extends object>(candidate: T): T {
  const entries: [string, unknown][] = Object.entries(candidate);
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined)) as T;
}
