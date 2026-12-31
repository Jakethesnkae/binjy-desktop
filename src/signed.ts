// Who made an update. GitHub's page says what the newest version is, and this says that Mizly's own build made it.
import {verify} from "node:crypto"

export type Release = {version: string, files: {url: string, sha512: string}[]}
const KEY = "MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAt74mHR/1SMJ46+RzEX7dad7mCSIuFyR15CZ4uPYIciYvjU5Y9l+0jCmpdJuSSI6gXHeXwh/nW6QtGz/Msbes/rFn8Gvg0dqPZk6z+BO8JZlLytPZ3ltW/peO4Tl60GTRwMjLjbwArOlZy3FOrBBhjbzP27o8GEPaICVhMSZw0yTkfh6TG5p5/2PGR4r0W9CG/0135SQ4bfQwlnocE/EcVmsWYlDMI0HmR2WIiPZzkAQm7Tc+ROjPPHVo1ZqLjNEjra7fz7u4WdPicrAEel112tqzwbYxqVOpY4Gk/ev8qY7h2pWYwfpoeqNmouHvsOpHeUXk+X2RNbZw3GONROeQJsl4L0lcU4u2Yii+Dzctc5nFKJSZwvIHy44ADZerkgeiTPt0SNRAvjG19gXRlX77pO4qg8LZdi1qgNBUZkUkBF8lI7MZvpciS8PvVo9T4rMSde5EbIMZVHEEXQ0HlCRgg/UkSp4Mkxh9v7W6TpnFDrDTen+HVVVHqmVtJsHhSPe4eubsi+73dJr9dBKrvxCJ7vhcKgLJJIIfgt2lfL+N5EoUGAez6CRdXzcGzWG7Dk9OO9c6nv/w0p0Cey6u8g+sRO9FcVAm7NudAFhwtetcZk62+74r66ZOz4ibrVloPprkHgsxZeKTZWv37uiCijdWGh7F50ykcMbm/A+1V+9PfDcCAwEAAQ=="   // the other half is only in the secret WINDOWS_KEY and with the owner
/** What is signed: the version, and what each file must be. */
export const said = (r: Release) => Buffer.from([r.version, ...r.files.map(f => `${f.url} ${f.sha512}`)].join("\n"))

export function isOurs(r: Release & {signature?: unknown}, key = KEY) {
  try { return r.files.length > 0 && verify("sha256", said(r), {key: Buffer.from(key, "base64"), format: "der", type: "spki"}, Buffer.from(String(r.signature), "base64")) } catch { return false }
}
