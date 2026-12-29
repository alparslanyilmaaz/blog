# [olporslon.com](https://olporslon.com)

This is the source for my personal site and blog. I write about things I've worked on, from [handling service failures on AWS](src/pages/posts/circuit-breaker-design-pattern-aws-implementation/index.md) to [building a split keyboard](src/pages/posts/building-my-keyboard/index.md).

One of the older posts is about moving the site to Hugo. The site runs on Eleventy now. That post still has Hugo template examples in it, which is why [posts use plain Markdown](src/pages/posts/posts.11tydata.js). Otherwise Nunjucks would try to run the examples.

## Running locally

Use Node.js 24 and run these commands from the repository root.

```sh
npm ci
npm start
```

Open the local URL Eleventy prints in the terminal. Eleventy rebuilds the site when you edit a file in `src/`.

The [contact form](src/pages/contact/index.md) submits to my Formspree endpoint even when you run the site locally. If you're working on the form, change the endpoint before sending a test message.

## Writing a post

Create `src/pages/posts/<slug>/index.md`. The folder name determines the URL, so changing a title won't break links to the post.

Here's the front matter for the keyboard post, with the optional fields left out.

```yaml
---
layout: base.njk
pageClass: article
title: "Building my first split keyboard"
description: "How I went from shopping for a better keyboard to building a Corne from scratch."
date: '2025-07-05T18:26:25+02:00'
---
```

Start the body with the opening paragraph. The [layout](src/_includes/base.njk) adds the title and byline, so the first section heading starts with `##`.

I keep images in `src/assets/articles/`. To use one as the link preview, set `image` to a path like `/assets/articles/building-my-keyboard/cover.jpeg`.

## Building and testing

`npm run build` writes the static site to `_site/`. Cloudflare serves that directory according to [wrangler.toml](wrangler.toml).

`npm test` builds the site and runs [checks against the generated HTML](test/seo.test.js). They catch issues like a post missing from the sitemap, a broken preview image or a page you can't reach by following links from the homepage.

## Contributing

If you spot a mistake in a post or a bug on the site, open an issue or send a pull request. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## License

The [ISC license](LICENSE) covers the site's source code, including its templates, styles and tests.

The articles, code examples within articles, personal text, images and AY logo are outside that license. You can quote my writing with attribution. Please [ask first](https://olporslon.com/contact) before republishing a full post or reusing my photos or logo. See the [legal notice](src/pages/legal/index.md) for details.

The bundled fonts have their own licenses for [DM Sans](src/assets/fonts/dm-sans-LICENSE.txt) and [Newsreader](src/assets/fonts/newsreader-LICENSE.txt).
