// Signs what installed apps read to find a new version, for the tests. Real versions are signed on the owner's server, by Mizly's deploy/mizly-release. The app checks it in src/signed.ts.
import {sign, type KeyObject} from "node:crypto"
import {isOurs, said} from "../src/signed.ts"

/** electron-builder's file, with a line for the signature. */
export function signed(yml: string, key: KeyObject, check?: string) {
  const version = yml.match(/^version: (.+)$/m)![1].trim(), files = [...yml.matchAll(/^ +- url: (.+)\n +sha512: (.+)$/gm)].map(([, url, sha512]) => ({url: url.trim(), sha512: sha512.trim()}))
  const signature = sign("sha256", said({version, files}), key).toString("base64")
  if (!isOurs({version, files, signature}, check)) throw Error("The app wouldn't take this: that isn't the key that src/signed.ts knows, or no file was found")
  return yml.trimEnd() + `\nsignature: ${signature}\n`
}
