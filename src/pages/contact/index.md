---
title: "Contact"
layout: base.njk
description: "Contact Alparslan Yilmaz about a software project, a question about an article, or feedback on the blog."
pageClass: "contact"
---

<div>
  <h1>Contact</h1>
  <p class="contact-intro">
    Have a question about a post or a project? I read everything and reply when I can.
  </p>

  <form class="contact-form" action="https://formspree.io/f/mbdzerrw" method="POST">
    <div class="field">
      <label for="name">Name</label>
      <input type="text" id="name" name="name" required>
    </div>
    <div class="field">
      <label for="email">Email</label>
      <input type="email" id="email" name="email" required>
    </div>
    <div class="field">
      <label for="message">Message</label>
      <textarea id="message" name="message" rows="6" required></textarea>
    </div>
    <button type="submit" class="submit-btn">Send message</button>
  </form>
</div>
