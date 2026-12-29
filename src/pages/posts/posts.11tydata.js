export default {
    // Posts are prose + code samples. Render them as plain Markdown so template
    // syntax inside code blocks (e.g. {{ .Site.X }}, {% ... %}) is shown
    // literally instead of being evaluated — and breaking — by Nunjucks.
    // The posts listing (posts/index.md) overrides this back to "njk,md".
    templateEngineOverride: "md",
};
