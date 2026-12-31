// Signs what installed apps read to find a new version: node scripts/sign.ts latest.yml, with the key in UPDATE_KEY. The app checks it in src/signed.ts.
import {createPrivateKey, sign, type KeyObject} from "node:crypto"
import {readFileSync, writeFileSync} from "node:fs"
import {isOurs, said} from "../src/signed.ts"

/** electron-builder's file, with a line for the signature. */
export function signed(yml: string, key: KeyObject, check?: string) {
  const version = yml.match(/^version: (.+)$/m)![1].trim(), files = [...yml.matchAll(/^ +- url: (.+)\n +sha512: (.+)$/gm)].map(([, url, sha512]) => ({url: url.trim(), sha512: sha512.trim()}))
  const signature = sign(null, said({version, files}), key).toString("base64")
  if (!isOurs({version, files, signature}, check)) throw Error("The app wouldn't take this: UPDATE_KEY isn't the key that src/signed.ts knows, or no file was found")
  return yml.trimEnd() + `\nsignature: ${signature}\n`
}

if (process.argv[1]?.endsWith("sign.ts")) {
  const key = (process.env.UPDATE_KEY ?? "").replace(/-----[A-Z ]+-----|\s/g, "")   // pasted with or without its BEGIN and END lines
  if (!key) throw Error("Add the secret UPDATE_KEY to this project, the same as in Mizly. Without it no installed app would take this version")
  writeFileSync(process.argv[2], signed(readFileSync(process.argv[2], "utf8"), createPrivateKey({key: Buffer.from(key, "base64"), format: "der", type: "pkcs8"})))
}
