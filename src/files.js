// The portable build supplies a table of embedded assets. On a static
// server resolve paths relative to this module, including in subdirectories.
export function asset(path) {
  return globalThis.mossvaleAssets?.[path] ?? new URL('../assets/' + path, import.meta.url).href
}
