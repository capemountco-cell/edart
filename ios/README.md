# Monemetrics for iPhone

A dark, watch-only companion to the Mac app: today's result after fees,
trades by confidence tier (High green, Medium blue, Low grey, Add-on
orange), trends over an hour, a day, a week or a month, and the trade
history.

It only reads the trade history (`GET /api/kalshi/history`, at most once a
minute plus pull to refresh). It never calls the trading step or sells:
trading runs on the server, and extra callers cause rate-limit failures.

## Build

`.github/workflows/ios.yml` builds it on every change under `ios/` and
attaches an unsigned `Monemetrics.ipa` to the run (artifact
`Monemetrics-ipa`). Locally, on a Mac with Xcode:

```sh
brew install xcodegen
cd ios
xcodegen generate
open Monemetrics.xcodeproj
```

## Install the unsigned .ipa (sideloading)

An iPhone only runs apps signed for it. These tools sign the `.ipa` with
your own Apple ID as they install it:

- **Sideloadly** (Mac or Windows): plug the iPhone in, drop
  `Monemetrics.ipa` on Sideloadly, sign in with your Apple ID, Start.
- **AltStore**: install AltServer on the Mac and AltStore on the iPhone,
  then open `Monemetrics.ipa` in AltStore.

Then on the iPhone: Settings, General, VPN & Device Management, trust your
Apple ID, and turn on Developer Mode if asked (Settings, Privacy &
Security).

With a free Apple ID the app stops opening after 7 days; install it again
(AltStore can refresh it for you). A paid Apple Developer account lasts a
year.

First run: open More, paste the Monemetrics token (the same one as in the
Mac app's Settings) and tap Save and check.

A build can carry the token built in: set the repository's Actions secret
`MONEMETRICS_VIEW_TOKEN` and the iPhone app workflow puts it in the app's
Info.plist (`MonemetricsBundledToken`). On first launch the app moves it to
the Keychain and More says "Connected with the built-in token". Anyone with
the .ipa can read a built-in token, so only use a view-only one. With the
secret unset the build still works and the app asks for a token as above.
