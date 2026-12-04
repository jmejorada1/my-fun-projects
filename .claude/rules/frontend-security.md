---
paths:
  - "frontend/imdb-ui-angular/src/**"
  - "frontend/diary-cya-ui-angular/src/**"
---

# Angular UIs: rendering user content

Applies to both Angular apps. The diary holds real, private data, so it
matters most there.

- **Never render user content as HTML.** Show it with interpolation
  (`{{ }}`) or property bindings to text. Don't bind it to `[innerHTML]`,
  pass it through `DomSanitizer.bypassSecurityTrust*`, or write it into
  the DOM through `ElementRef.nativeElement`.
