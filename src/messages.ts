/** Domain errors keep both messages until the UI selects a language. */
export class LocalizedError extends Error {
  constructor(
    zh: string,
    readonly english: string,
  ) {
    super(zh)
  }
}
