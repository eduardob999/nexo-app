/** What a document says, or undefined when it is missing only from the phone's own copy and the server has not spoken. */
export function answered<T>(value: T | null, exists: boolean, fromCache: boolean): T | null | undefined {
  return !exists && fromCache ? undefined : value;
}
