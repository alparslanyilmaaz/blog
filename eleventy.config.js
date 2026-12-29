import esbuild from "esbuild";
import { minify } from "html-minifier-terser";
import syntaxHighlight from "@11ty/eleventy-plugin-syntaxhighlight";

// Only minify on `npm run build` (ELEVENTY_RUN_MODE === "build"),
// not on `npm start`/--serve, so dev stays fast and debuggable.
// Evaluated lazily (at callback time) so Eleventy has set the run mode.
const isProd = () => process.env.ELEVENTY_RUN_MODE === "build";

export default function (eleventyConfig) {
    eleventyConfig.addPlugin(syntaxHighlight);

    eleventyConfig.addPassthroughCopy({
        "src/assets": "assets",
    });

    // Treat .css files as templates so we can minify them on build.
    // (Replaces the old passthrough copy of src/styles.)
    eleventyConfig.addTemplateFormats("css");
    eleventyConfig.addExtension("css", {
        outputFileExtension: "css",
        compile: (inputContent) => async () => {
            if (!isProd()) return inputContent;
            const { code } = await esbuild.transform(inputContent, {
                loader: "css",
                minify: true,
            });
            return code;
        },
    });

    const indexable = robots => !/\b(?:noindex|none)\b/i.test(robots || "");
    eleventyConfig.addFilter("indexable", indexable);
    const publishedPosts = api => api
        .getFilteredByGlob("src/pages/posts/*/index.md")
        .filter(post => indexable(post.data.robots));

    eleventyConfig.addCollection("posts", (collectionApi) => {
        return publishedPosts(collectionApi)
            .sort((a, b) => b.date - a.date);
    });

    eleventyConfig.addCollection("seriesNames", (collectionApi) => {
        const posts = publishedPosts(collectionApi);
        const names = new Set();
        posts.forEach((post) => {
            if (post.data.series) names.add(post.data.series);
        });
        return Array.from(names).sort();
    });

    eleventyConfig.addFilter("postsInSeries", (posts, seriesName) => {
        return posts
            .filter((post) => post.data.series === seriesName)
            .sort((a, b) => (a.data.order || 0) - (b.data.order || 0));
    });

    // Wrap Markdown tables in a scrollable container so they stay full-width
    // on desktop but scroll horizontally on narrow screens instead of breaking
    // the layout. Markdown emits a bare <table>, so a simple replace is safe.
    eleventyConfig.addTransform("wrapTables", function (content) {
        if (!(this.page.outputPath || "").endsWith(".html")) return content;
        return content
            .replace(/<table>/g, '<div class="table-wrapper"><table>')
            .replace(/<\/table>/g, "</table></div>");
    });

    // Minify HTML output (and inline <script>/<style>) on build only.
    eleventyConfig.addTransform("minifyHtml", async function (content) {
        if (!isProd()) return content;
        if (!(this.page.outputPath || "").endsWith(".html")) return content;
        return minify(content, {
            collapseWhitespace: true,
            removeComments: true,
            minifyJS: true,
            minifyCSS: true,
        });
    });

    // Strip the ".html" from flat-file URLs (e.g. /posts.html -> /posts) so
    // canonical/sitemap/OG links match how the pages are actually served.
    eleventyConfig.addFilter("clean", (url) => (url || "").replace(/\.html$/, ""));

    eleventyConfig.addFilter("readableDate", (date) => {
        return new Date(date).toLocaleDateString("en-US", {
            timeZone: "UTC",
            year: "numeric",
            month: "long",
            day: "numeric",
        });
    });

    return {
        markdownTemplateEngine: "njk",
        htmlTemplateEngine: "njk",
        dir: {
            input: "src",
            includes: "_includes",
            data: "_data",
            output: "_site",
        },
    };
}
