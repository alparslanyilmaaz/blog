export default {
    // Strip the leading "/pages" folder AND the trailing "/index" so pages
    // publish as flat files with NO trailing slash. All page files are named
    // index.*, so this maps e.g.
    //   /pages/index               -> /index.html                 (served at /)
    //   /pages/posts/index         -> /posts.html                 (served at /posts)
    //   /pages/posts/hello/index   -> /posts/hello.html           (served at /posts/hello)
    //   /pages/legal/index         -> /legal.html                 (served at /legal)
    permalink: (data) => {
        let stem = data.page.filePathStem.replace(/^\/pages/, "");
        stem = stem.replace(/\/index$/, ""); // drop the "index" so no folder/trailing slash
        if (stem === "") stem = "/index"; // root home page still needs index.html
        return stem + ".html";
    },
};
