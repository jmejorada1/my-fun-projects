---
paths:
  - "frontend/diary-cya-ui-react/src/**"
---

# React UIs: rendering user content

The diary holds real, private data. Everything a user typed (entries,
people's names, usernames, tags), and anything the API returns, is user
content.

- **Never render user content as HTML.** Show it as JSX text
  (`{value}`), which React escapes. Don't pass it to
  `dangerouslySetInnerHTML`, and don't write it into the DOM through a
  ref (`innerHTML`, `outerHTML`, `insertAdjacentHTML`,
  `document.write`).
- **Never build a URL from user content.** No `href`, `src` or
  `window.location` from user input: React doesn't block
  `javascript:` URLs. Link to app routes built from IDs, such as
  `` `/entries/${entry.id}` ``.
- **Screenshots only as blob URLs.** Show uploaded images through a URL
  from `URL.createObjectURL` on the downloaded bytes, never a URL taken
  from the response, and revoke it when the component unmounts.
- **Test it.** A screen that shows user text has a test that renders
  markup such as `<img src=x onerror=alert(1)>` and finds it as text.
