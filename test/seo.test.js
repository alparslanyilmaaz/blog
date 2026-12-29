import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, globSync } from "node:fs";

const read = file => readFileSync(file, "utf8");
const { url: origin } = JSON.parse(read("src/_data/site.json"));
const sitemap = read("_site/sitemap.xml");
const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
const archive = read("_site/posts.html");
const posts = [...archive.matchAll(/href="(\/posts\/[^"]+)"/g)].map(match => match[1]);

test("robots and sitemap advertise canonical, indexable pages", () => {
    assert.ok(read("_site/robots.txt").includes("Sitemap: " + origin + "/sitemap.xml"));
    assert.doesNotMatch(read("_site/robots.txt"), /^Disallow:\s*\//im);
    assert.equal(new Set(urls).size, urls.length);
    assert.ok(urls.includes(origin + "/"));
    assert.ok(!urls.includes(origin + "/404"));
    for (const url of urls) {
        const { pathname, origin: host } = new URL(url);
        assert.equal(host, origin);
        const html = read("_site" + pathname + (pathname.endsWith("/") ? "index.html" : ".html"));
        assert.ok(html.includes('<link rel="canonical" href="' + url + '">'), url);
        assert.doesNotMatch(html, /<meta name="robots"[^>]*(noindex|none)/i);
    }
});

test("every public page has unique metadata and a crawlable path from home", () => {
    const titles = new Set();
    const descriptions = new Set();
    const links = new Map();
    for (const file of globSync("**/*.html", { cwd: "_site" })) {
        const html = read("_site/" + file);
        const head = html.split("</head>")[0];
        if (file === "404.html") {
            assert.match(head, /name="robots" content="noindex"/);
            assert.doesNotMatch(head, /rel="canonical"/);
            continue;
        }
        const path = "/" + file.replaceAll("\\", "/").replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, "");
        assert.ok(urls.includes(origin + path), file + " missing from sitemap");
        assert.doesNotMatch(head, /<meta [^>]*name="(?:robots|googlebot)"[^>]*(?:noindex|nofollow|none)/i);
        assert.equal(head.match(/rel="canonical"/g)?.length, 1, file);
        assert.ok(head.includes('property="og:url" content="' + origin + path + '"'), file);
        assert.equal(html.match(/<h1\b/g)?.length, 1, file);
        const title = head.match(/<title>(.+?)<\/title>/)?.[1];
        const description = head.match(/name="description" content="([^"]+)"/)?.[1];
        assert.ok(title && !titles.has(title), file + " missing or duplicate title");
        assert.ok(description && !descriptions.has(description), file + " missing or duplicate description");
        titles.add(title);
        descriptions.add(description);
        links.set(path, [...html.matchAll(/<a\b[^>]* href="(\/[^"#?]*)"/g)].map(m => m[1]));
    }
    const reachable = new Set(["/"]);
    for (const path of reachable) {
        for (const link of links.get(path) || []) {
            if (links.has(link)) reachable.add(link);
        }
    }
    assert.deepEqual(reachable, new Set(links.keys()));
});

test("published posts have crawlable links and consistent article metadata", () => {
    assert.ok(posts.length > 0);
    const home = read("_site/index.html");
    for (const path of posts.slice(0, 3)) {
        assert.ok(home.includes('href="' + path + '"'), path);
    }
    for (const path of posts) {
        assert.ok(urls.includes(origin + path), path);
        const html = read("_site" + path + ".html");
        assert.equal(html.match(/<h1>/g)?.length, 1);
        const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
        assert.equal(data["@type"], "BlogPosting");
        assert.equal(data.mainEntityOfPage, origin + path);
        assert.equal(data.url, origin + path);
        assert.equal(new URL(data.image).origin, origin);
        assert.ok(existsSync("_site" + new URL(data.image).pathname), data.image);
        assert.ok(html.includes('property="og:image" content="' + data.image + '"'));
    }
});
