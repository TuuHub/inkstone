# Inkstone on Cloudflare

This is [Inkstone](https://github.com/TuuHub/inkstone) in your own Cloudflare account. There is nothing to write here: each time it is built, the newest version is taken from its [releases](https://github.com/TuuHub/inkstone/releases).

**In normal use it costs nothing.** [What the free tier carries](https://inkstone.tuuhub.com/docs/install#what-it-costs), and what happens at its end, is in the manual.

**Update.** In the Cloudflare dashboard, open this Worker and run its last build again. For an Update button in Inkstone, create a deploy hook under Settings, Builds, and add its address as a secret named `UPDATE_HOOK`.

**Go back.** Set the build variable `INKSTONE_VERSION` to the version you had, such as `1.2.0`, and build again.

If the older version cannot open the library, or an update damaged something, the database can go back to before that update for 30 days, without its files. Deploy the version you want first, then see [the manual](https://inkstone.tuuhub.com/docs/server#back-to-the-version-before):

```sh
curl -X POST -H "Authorization: Bearer YOUR_LINK_KEY" https://your-address/back
```

**Use your own address.** Add it to this Worker as a custom domain, and set the variable `ORIGIN` to it, such as `https://write.example.com`.

The rest is in [the manual](https://inkstone.tuuhub.com/docs/install#on-cloudflare).
