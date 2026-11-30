# The product's home page

`index.html` is the public page that explains the app and how to make a place of your own.
It is one static file (German first, English and Hebrew by its switch), with no build step.

Live at https://memory-app-site.vercel.app (a Vercel project with Root Directory `site`, which
publishes every push to `main`).

- Host it on its own, e.g. a second Vercel project with **Root Directory** set to `site`
  (framework preset: Other). It needs no settings.
- `REPO` at the top of the script is the public GitHub address (reloways-admin/memory-app): the
  Deploy button, the code links and the `git clone` line are made from it.
- Set `PRODUCT_URL` on each place (the app) to this page's address, and its door page links here.
