// The app as the Microsoft Store wants it: npm run pack-store. Microsoft signs it and brings its updates. The three names come from Product identity in Partner Center.
import {readFileSync, writeFileSync} from "node:fs"
const {build} = JSON.parse(readFileSync("package.json", "utf8"))

export default {
  ...build,
  extends: null,
  directories: {output: "release-store"},
  artifactName: "Mizly-for-the-Store.${ext}",
  win: {...build.win, target: ["appx"]},
  appx: {
    identityName: "mizly.mizly", publisher: "CN=E061341A-90F0-4961-B32B-ABE44386EFFD", publisherDisplayName: "Mizly",
    applicationId: "Mizly", backgroundColor: "transparent", minVersion: "10.0.17763.0", maxVersionTested: "10.0.26100.0"
  },
  // The Store takes no version that starts with 0, so there 0.6.13 is called 1.6.13. The app itself still says 0.6.13.
  appxManifestCreated: file => writeFileSync(file, readFileSync(file, "utf8").replace(/( Version=")(\d+)/, (_, a, n) => a + (Number(n) + 1)))
}
