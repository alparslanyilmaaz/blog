---
title: Series
layout: base.njk
description: "Browse software engineering series by Alparslan Yilmaz, including practical examples of design patterns on AWS."
templateEngineOverride: njk
---
<h1>Series</h1>
<ul class="post-list">
    {% for name in collections.seriesNames %}
        {% set count = (collections.posts | postsInSeries(name)).length %}
        <li>
            <a class="post-link" href="/series/{{ name | slug }}/">
                <small>{{ count }} post{{ "s" if count != 1 }}</small>
                <div>
                    <h2>{{ name | escape }}</h2>
                    {% if seriesInfo[name] %}<p>{{ seriesInfo[name] | escape }}</p>{% endif %}
                </div>
                <span aria-hidden="true">→</span>
            </a>
        </li>
    {% endfor %}
</ul>
