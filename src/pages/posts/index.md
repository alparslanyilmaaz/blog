---
layout: base.njk
title: Writing
description: "Articles by Alparslan Yilmaz on web development, AWS and hardware projects."
templateEngineOverride: njk
---
<div class="section-head">
    <h1>Writing</h1>
    <a href="/series">Browse series →</a>
</div>
{% set entries = collections.posts %}
{% include "post-list.njk" %}
