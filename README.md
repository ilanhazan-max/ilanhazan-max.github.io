# Avizars Games – games.avizars.com

The home site of `games.avizars.com`. Each game is its own repository, served under its name:

- `/virtual-Paddleball/` – the [virtual-Paddleball](https://github.com/ilanhazan-max/virtual-Paddleball) repository.

Files here:

- `index.html` – the games list.
- `404.html` – redirects `/virtual-paddleball/…` (any letter case) to `/virtual-Paddleball/…`.
- `.well-known/assetlinks.json` – Digital Asset Links for the Android (Google Play) app. Fill in the app's
  package name and SHA-256 signing fingerprint before publishing.
- `.nojekyll` – lets GitHub Pages serve the `.well-known` folder.

Custom domain: set `games.avizars.com` in this repository's Settings → Pages, after the DNS CNAME
record `games → ilanhazan-max.github.io` exists. Leave the game repositories' custom domain empty.
