// Who made an update. GitHub's page says what the newest version is, and this says that Mizly's own build made it, with the key that also signs the pages.
import {verify} from "node:crypto"

export type Release = {version: string, files: {url: string, sha512: string}[]}
const KEY = "MCowBQYDK2VwAyEAH0kIr0Vj0Rg55QYJT5t1QnBRbZEIWWdmb9KQlCdRowE="   // the same as updateKey in Mizly's pages.go
/** What is signed: the version, and what each file must be. */
export const said = (r: Release) => Buffer.from([r.version, ...r.files.map(f => `${f.url} ${f.sha512}`)].join("\n"))

export function isOurs(r: Release & {signature?: unknown}, key = KEY) {
  try { return r.files.length > 0 && verify(null, said(r), {key: Buffer.from(key, "base64"), format: "der", type: "spki"}, Buffer.from(String(r.signature), "base64")) } catch { return false }
}
