# Design, tone of voice and animation

Last updated: 2026-12-02

This is the single source for how the fensterglazing site, emails and documents look, move and read. It replaces
`STYLE.md` and `TONEOFVOICE.md`, merged with Zac's design rules of 25 November 2026. Read it before changing a layout,
section, hero, card, form, background, animation or any customer-facing words.

The rules from 25 November are defaults for good judgement ("follow it when you want"), not a checklist of effects to
include. Rules marked **Owner** are Zac's direct instructions and are not optional. Where the three old files
disagreed, the latest instruction was normally kept; each case is listed under
[Conflicts settled](#conflicts-settled).

Related files: `AI.md` for coding rules, QA gates and confirmed product facts; `HANDOVER.md` for architecture;
`HOMEPAGE.md` for the homepage; `PROGRESS.md` for dated work; `LIVECHANGES.md` for what is live.

## Direction

Fenster should look like a confident local glazing company with real products, real proof, clear contact routes and
careful installation knowledge. Pages should feel considered and quietly expensive: Gibson type, dark steel in small
amounts, green reserved for action and proof, real work on real homes, restrained panels and practical copy.

They should not feel like a SaaS dashboard, a stack of white cards, a landing-page theme with every section competing,
a collage of unrelated images, or a long page made from repeated proof, process and CTA blocks. When in doubt, remove
the weaker section, make the main task clearer, use the better image once and let the page end earlier.

Priorities: real customer tasks, a strong first view, useful product and showroom images, clear actions, mobile layouts
designed on purpose, and continuity from section to section.

### Patterns that look generated

These are not wrong in themselves, but repeated or unnecessary use looks generated. Avoid them unless they serve a clear
purpose:

1. Decorative tags, badges and pills.
2. Compressed, clipped or artificially concise wording.
3. Instrument Serif or similar editorial fonts with no typographic reason.
4. Excessive negative letter spacing, especially in headings.
5. Decorative detail that competes with function.
6. Too many dividers or separators.
7. Unnecessary shades, tints and opacities.
8. Excess containers, nested cards and borders around ordinary content.
9. Elaborate diagrams where a simpler visual would do.
10. Verbose, repetitive or redundant text.
11. Code-like breadcrumbs, paths and technical labels used for effect.
12. Unnecessary section numbering.
13. Eyebrows or overlines above every heading.
14. Decorative dithering.
15. ASCII art or illustration as filler.
16. Sparkles and other generic AI icons.
17. Monospace outside technical or data-heavy content.
18. All-caps subtitles and labels used as decoration.
19. Gratuitous gradient backgrounds. The page canvas described below is the site's one page gradient.
20. Full stops at the end of short titles and headings for style.

### Reference pages

Look at these before inventing a pattern. When a page and this file disagree, look at the page first, because it may hold
newer thinking, and check `PROGRESS.md` before treating a detail as deliberate. Copy their composition, not their CTA
markup: heritage and roof lanterns still show the hero phone number as a text link and use older secondary buttons.

- `/about/`: voice and facts.
- `/composite-doors/`: a long product page in five chapters, with a scoped heading scale. Not a reference for the
  collection cards, the approved-installer band or the old boxed 6/5 hero. Read its rules in `AI.md` first.
- `/sliding-sash-windows/`: a rich product page with model and specification comparison and image-led detail.
- `/heritage-aluminium-doors/`: a focused single-system page.
- `/roof-lanterns/`: hero pattern and image-led proof.

`/casement-windows/` is a sanctioned exception (**Owner**, 2026-08-04) with its own `.fg-cas` namespace. Do not change
it to match this file or copy it as a new standard. Read its section in `HANDOVER.md` before editing it.

## Page composition

Before coding a new page or substantial redesign, decide: the customer's main task; the one visual object for the first
view; which existing sections help that task; one supporting image and what it proves; and where reassurance belongs.

- Inspect the closest successful page and the local image assets first. Mark each existing section retain, remove or
  replace, so weak legacy filler does not survive by default.
- Choose the whole desktop composition before styling sections, then build it in one coherent pass. QA validates the
  design; it is not where the design is discovered.
- Give every page one primary action. A second is allowed only when it is a genuine alternative.
- Say each promise once, in the best place. Do not repeat it in the hero, notes, process cards, trust strips and FAQ.
- Reassurance next to a form or tool is compact. Later reviews must offer different evidence.
- Space frames the dominant object and marks a change of thought. It does not replace hierarchy.
- A section that needs a superlative to justify it is the problem.
- A wholesale rebuild of an existing page needs the owner's approval. When a composition is criticised, keep the
  approved layout and make the smallest coherent fix first. Do not delete established proof to fix spacing.
- **Owner**, 2026-07-22: an H1 on a product or service page is the name of the thing, with the system or brand name when
  the page is sold around one, and no full stop. The lead paragraph under it does the selling. `/about/` and other
  non-product pages may keep a voice heading.

**Conversion pages**, unless the owner says otherwise: one dominant action in the first view, compact reassurance, one
art-directed supporting section, then only the proof, answers and contact detail that remove friction, then a clear end.
Reading order: primary action, reassurance, decision support, human contact route, secondary exploration. The booking
page is the reference: calendar, restrained Trustpilot and FENSA reassurance, one image-and-advice section, short
answers, reviews. The task must be visible in the first desktop view, with no process cards ahead of it and no filler
links after it.

**Heroes.** A hero is a composition, not a better photograph in the same box (**Owner**, 2026-08-27). Use the best-lit,
highest-resolution image, which may be a supplier studio render. Proof sections use our own installation photographs.
The usual product hero is the H1, one lead paragraph, the CTA pair, three concrete facts and a real image. Check the crop
at the actual viewport: a crop that cuts the product out of frame is a defect.

## Layout and background

### One viewport per section

**Owner**, 2026-09-03, site-wide from 2026-09-09: every top-level section of every page fits one desktop viewport under
the header. 1px over counts.

| Viewport | Header | Budget |
| --- | --- | --- |
| **1440x780, the owner's real window** | 73px | **707px** |
| 1536x864 | 73px | 791px |
| 1440x900 | 73px | 827px |

Measure at 1440x780 with a script over every top-level section (`getBoundingClientRect().height` on the rendered page),
not by scrolling and guessing. Usual causes of overflow: section padding over 3rem, headings wrapping to three or four
lines, forms that stack short fields, and a copy panel or component that sets its neighbour's height. Shorten copy, cut
padding or use a shallower crop; never shrink text below the reading scale. If a long FAQ, specification or gallery
cannot fit, raise it with the owner and record it. The rule is for desktop: a stacked mobile layout may run longer, and
its components must stay usable.

For a component that must hold its shape, derive height from the viewport and let the aspect ratio derive the width:

```scss
/* header 73 + band padding 96 + panel padding 64 + slack */
height: clamp(360px, calc(100svh - 244px), 620px);
aspect-ratio: 1 / 1;
width: auto;
max-width: 100%;
```

Cap the width and let height lead; capping the height is what stops a square being square. Use `100svh` for a stable
height or `100dvh` when a layout should follow the visible area, with fallbacks. Do not rely on `100vh` where mobile
browser chrome matters, and do not put `min-height: 100vh` on every section.

### Page background

- The canvas is painted once by a fixed `body::before` layer (`position: fixed`, `z-index: -1`,
  `background: var(--fg-page-gradient)`), with solid `#eef5f4` on `body`. Do not use `background-attachment: fixed`: iOS
  ignores it and stretches the gradient down the document.
- Full-width section wrappers are normally transparent. Do not paint `--fg-page-gradient`, or a similar pale wash of
  green and navy, on a route wrapper, section or carousel. It stacks over the canvas and shows seams.
- A solid white or off-white band is the way to set a section apart, with the canvas continuing above and below it
  (**Owner**, 2026-12-02, on the booking page's advice section). Do not use a semi-transparent white band: the canvas
  shows through in a different tone.
- Other full-width solid bands need a clear purpose, such as a footer, proof strip or CTA.
- A `z-index` below -1 must sit inside an isolated parent (`isolation: isolate`) or it disappears behind the canvas.
- **Owner**, 2026-09-02: no dark background on anything bigger than half a 1440x900 viewport. Dark steel stays small:
  header, CTA pair, proof strips, footer, caption bars and scrims over photographs. Do not offer dark as an alternative.
  Impact comes from light, depth, reflection, motion and photography on a light ground. Larger dark sections that
  predate the rule are the owner's to review; do not add to them.
- If a page looks like stacked bands, fix the canvas before tuning cards. No decorative blobs, orbs or unrelated effects.

### Spacing and continuity

- Judge spacing between content edges. Major handoffs can be generous and utility handoffs tighter; do not give every
  section identical padding.
- Group with space before adding a divider or box.
- No negative margins without a documented, measured reason.
- Controls, dots, progress bars and buttons belong visually to the component they operate.
- Use `minmax(0, 1fr)` on grid tracks with intrinsically wide children. An overflow check does not prove nothing is
  off-screen, because an ancestor may clip it.

## Visual system

### Cards, borders and corners

- Cards are for repeated items, forms, route choices, proof, quote previews and compact technical detail. No cards inside
  cards. No floating-card sections unless the section is a framed tool or form.
- If a page reads as unstyled, count the borders before adding anything: type, rule and space should do that work. Where
  a border is needed, use a translucent one so it blends with the surface.
- Cards that look like links are direct links. Hover polish is fine, but interaction cannot depend on it.
- Radius is normally 8px or less. For nested rounded containers with uniform padding, the inner radius is the outer
  radius minus the padding, clamped to zero.
- Where shadows are ineffective, as on dark surfaces, use a subtly lighter elevated surface and keep the contrast. Do not
  rely on elevation alone to carry meaning.

### Colour

- Green is for action, highlights and proof. Dark steel is for confidence and contrast. White and soft neutrals are for
  reading. Avoid pages that become only green, teal and blue.
- Dark ink on white, pale or gradient backgrounds. White text only on a solid dark panel or a tested dark overlay; white
  text on a light page is a release blocker.
- Prefer OKLCH when building colour systems. If a necessary gradient turns muddy, interpolate in OKLCH, for example
  `linear-gradient(in oklch, ...)`, choose the hue path deliberately, and check gamut and contrast.

### Typography

- Ceiling: `var(--fg-font-size-max)`, currently `3.6rem` (57.6px), with no exceptions at any breakpoint. New large type
  uses it as the clamp maximum, for example `clamp(2.5rem, 3.6vw, var(--fg-font-size-max))`.
- Normal H1 `clamp(2.1rem, 3.6vw, var(--fg-font-size-max))`. H2 `clamp(1.45rem, 2.2vw, 2rem)`, rising towards 2.5rem in an
  art-directed product section. H3 1.15rem to 1.45rem. Body and lead 1rem to 1.18rem.
- If unsure, choose the smaller heading. Keep form, card and sidebar headings moderate. Do not use large type as the main
  source of drama. Letter spacing is normally 0. Do not scale type directly with viewport width.
- No blanket `!important` heading rules: they remove hierarchy. When one turns up, read the whole block it sits in. Read
  a component's existing rules before replacing them, because the old ones often win.
- Long words, emails and phone numbers must not overflow.
- Design tokens are deliberately half-migrated. Migrate only where the value is provably identical.

### Buttons and icons

- Match icon stroke weight to nearby type.
- **Owner**, 2026-07-22: anything that acts as a call to action is a button, never a text link, phone numbers included.
  The pair is `.button` (green) then `.button--steel` (dark), as in the header. On a dark panel the second is
  `.button--light`.
- Labels state the action in plain words: `Get a quote`, `Get an instant price`, `Book a consultation`,
  `Call 01908 429200`, `See colour options`. Avoid `Start your journey`, `Plan my door`, `Find my perfect...` and
  `Discover the difference`.
- **Owner**, 2026-09-03: steps and choices are not numbered. Use `Style` and `Finish`, not `01 Style`. A number belongs
  where it is the product fact.

### Configurators, hubs and 3D

- A configurator answers a question a photograph cannot. Model the real product, with the controls where they are on it.
- Every value on screen must be orderable and come from product data. One finish looks the same everywhere.
- Realism comes from where the light is. Keep irregularity slight. Only the control takes a touch drag, so the page still
  scrolls. The section fits one viewport.
- Colour and specification hubs are reference tools, not catalogue dumps: material names, finish names, concise detail.
  Drag controls drive the animation directly. Use complete swatches or intentional crops, with no random overlapping
  piles. Hide a weak hero image on mobile.
- Three.js is not in the theme. Do not add a WebGL or canvas hero for polish, or use old `fg-home-hero-3d` references. If
  3D is requested, design mobile and reduced-motion fallbacks and verify real pixels. The 2D integral blind visualiser is
  the one live canvas and not a precedent; read `HANDOVER.md` before changing it.

## Images

- Scan local theme assets first, with their dimensions and subjects. A new customer-facing page should not be text-only
  when suitable product, project, team or showroom photography exists.
- Every image has a job: local proof, product understanding, outcome, team confidence or decision support.
- Avoid two text-heavy sections in a row on a product page. Use one strong image before several small ones.
- Mixed sizes need a deliberate grid with aligned edges and controlled ratios. For three images, use one dominant plus two
  supporting, or three equal cells. Do not force portrait images into a repeated grid.
- Use fixed-ratio cells, usually 4:3 or 16:10, with `object-fit: cover`. Never stretch media. Avoid dark, blurred or vague
  imagery. Mobile crops need a focal point. Captions sit with their image.
- On light backgrounds `mix-blend-mode: multiply` can blend white-backed product shots into the surface. It is not true
  background removal and may alter colours, so use transparent assets when accuracy matters.
- Fade carousel edges with a subtle mask where it communicates continuity, without obscuring controls or information.
- **Owner**, 2026-08-27: a real-world detail that is not in the repo is a guess. Search before writing any address, phone
  number, opening time or place name, and pull it from `brand`.

## Animation

Motion communicates cause and effect, continuity, feedback or spatial relationships. It should feel responsive rather
than theatrical. Timing values are starting points.

1. Ease-in-out for entrances where it suits the motion, and for movement between positions on screen.
2. Dropdown transitions around 150 to 250ms.
3. Stagger list rows by roughly 30ms where sequence helps, without long cumulative delays.
4. Buttons scale to about 0.97 while pressed.
5. Moving knobs stretch about 12% along their direction where appropriate.
6. Secondary details follow slightly as the primary element settles.
7. Gentle arcs for object movement where a curve feels more natural.
8. A brief, restrained pulse to confirm success when extra feedback is useful.
9. Popovers start around scale 0.95.
10. Entrances come from the control that triggered them, with the correct transform origin. Exits return to it.
11. No spring bounce in ordinary transitions.
12. Do not add artificial tweening to intentionally hand-animated or irregular motion.
13. Exits about 20% shorter than entrances where appropriate.
14. The new state comes in as the old one leaves, without gaps or serial delays.
15. Masks for controlled reveals and colour changes where they explain the transition.
16. Icons cross-transition with subtle scale and brief blur.
17. Controlled rubber-band resistance beyond drag limits.
18. Stable shared layout identifiers, so the same object transforms continuously between states.

Respect reduced-motion preferences, and keep feedback understandable without animation. No unnecessary looping, loading
screen or motion that delays content. Prefer transforms and opacity; test masks, filters and layout animation on target
devices. Defer heavy media and right-size assets before removing visual proof.

## Writing

Write natural, professional British English from Fenster to the customer, using `we`, `our` and `you`. Sound like an
experienced person who knows the subject. **Do not write like an AI trying to sound human.** Facts do the persuading, and
the copy respects the reader's knowledge.

### Rules

1. **Headings.** Normal, recognisable descriptions in sentence case, useful on their own, with no full stop on short
   titles. No campaign headings such as `Designed around you`, `Explore the possibilities` or
   `Everything you need to know`. Any label above a heading is a short plain noun phrase and is not added by default.
2. **Facts before adjectives.** Give the name, place, number or date. "A 44.5mm insulated slab, against 28mm for a uPVC
   door panel" beats "exceptionally robust". If a competitor could use the sentence unchanged, it is too generic.
3. **No forced personality or drama.** Be friendly, informal or technical as the context needs. One dry aside per page at
   most, never in a hero or sales heading, and none is required.
4. **No artificial punch.** Vary sentence length. Do not fragment ordinary information, repeat a sentence shape for effect
   or rely on groups of three. Avoid "It is not just X. It is Y.", "No jargon. No fuss. Just results." and "The best
   part?".
5. **No unnecessary commentary.** Do not narrate the reader's experience or explain common sense. Explain genuine
   complexity.
6. **Established terms.** Use the words people in the subject use, and explain them when the audience needs it. Do not
   invent terms. Package, solution, coordination, alignment, seamless, holistic, end to end, sensible, properly, robust
   and interfaces often stand in for a missing fact: can the reader check, picture or act on the sentence?
7. **Equal routes.** Present choices with equal warmth: `If you like X... If you would rather Y...`.
8. **Proportionate structure.** Not every heading needs a subtitle, nor every section an introduction or conclusion.
   One idea per section; end before it repeats itself.
9. **No self-conscious authenticity.** Do not claim to be genuine, different or human. Show it with real people, places
   and jobs. Tie a claim to a named case study, person or accreditation where possible. Do not invent an anecdote or
   detail.
10. **Punctuation.** No em dashes, exclamation marks or ellipses for drama. Spell out small numbers in prose and use
    figures for data.
11. **SEO terms** stay inside natural sentences.
12. **Verbs of handling and doing** (open, feel, compare) over verbs of admiring.
13. **The quote tool gives an instant price.** Do not say how many minutes it takes.

### Being straight with customers

State the limits a customer will meet in dealing with us, such as a lead time, as plain facts in the relevant section.
Two owner limits apply:

- **Owner**, 2026-08-02: do not write what is not covered or not included. State the accurate positive. The guarantee
  wording on `/about/` and in the product hub FAQs predates this; ask before touching it.
- **Owner**, 2026-08-12: do not sell by describing what goes wrong, such as leaks, failures and callbacks. State what the
  detail achieves.

### Never use

- premium, luxury, stunning, bespoke solutions, market-leading, unrivalled, hassle-free, dream home, transform, elevate,
  discover, journey, perfect, exceptional, state-of-the-art, or superlatives we cannot prove.
- Wording that makes one of our own products the weaker choice (**Owner**, 2026-07-24). Give each what it does best, in
  parallel phrasing, and let the figures separate them.
- budget, cheap, "at a lower cost than", "costs less", "warmer for the money" or similar for our own products (**Owner**,
  2026-07-24). Prices belong in the price guides and the quote tool.
- "light" for a window or opener (**Owner**, 2026-08-12). `toplight`, `sidelight` and `leaded light` are allowed only for
  what they name. The full rule and the `roof light` exception are in `AI.md`.
- Fenster in the third person ("the installer", "the company", "your local specialist").
- Manufacturer names, unless the page is deliberately sold around that system. No scrape provenance, filenames or
  internal labels.

### Supplier material

Take verifiable facts only: dimensions, materials, standards, test results, counts. Check each against what Fenster sells,
using the confirmed facts in `AI.md`. Rewrite from scratch, leading with what the fact means for the customer's house. Do
not keep supplier paragraphs or sentence structure.

- Supplier: "Our superior GRP doors have a high impact resistant skin with a beautiful woodgrain finish which gives an
  authentic and premium aesthetic."
- Fenster: "The skin is GRP, the same tough material boat hulls are made from, moulded with a woodgrain."

Enquiry emails stay simple, table-based and safe for email clients, with a light header so the logo is visible.

## Page types

### Product pages

- Intro sections are labelled `Product information`, then the product name. Hub sections use `More information on
  [product]`, not `Why choose this product?` or `Product name, explained properly`.
- Keep a clear reading path with balanced image and text.
- No accordions outside FAQs. A genuine list of technical layers may open one item at a time, with the first open in the
  markup so it reads without JavaScript.
- Do not restore the product-hub survey summary, common choices strip, quote option card or separate accreditations
  filler.
- Gallery thumbnails open an in-page lightbox with previous and next, no visible captions, no white card and no raw image
  tab. The existing dark lightbox overlay is not a precedent for dark sections.
- Show the real product system. Sash model cards keep their `Best for` panels and spec grids aligned. Detail image panels
  match the copy card on desktop and stack on mobile. Furniture cards use clean product-object images at equal heights.
- Logos must be visible on their badge and balanced on mobile. Choice controls must show the full option count. Hub cards
  and rails stay inside the viewport.

### Commercial pages

- Practical, sober and proof-led, with real project and building imagery.
- **Owner**, 2026-08-11: write for the person pricing the work (contractors, architects, QSs, estimators, project
  managers). Lead with the fact. Plainer, not colder.
- Give the figures they have to schedule: free areas, blade centres, depths, RAL.
- Do not name the system manufacturer; model codes are fine. Check the head and meta description as well as the body.
- Scannable customer-facing service cards, an obvious enquiry task and clear file-upload wording. No decorative motion and
  no internal area-review language.

### Forms

- One shared live form: `wp-content\themes\fenster\template-parts\components\enquiry-form.php`. Do not create another;
  build page sections around it.
- The form is the main task surface, so its heading stays moderate. Tap targets are at least 44px. Mobile forms are one
  column with inputs of at least 16px.
- On a strong panel, add a context class and make contrast explicit, so labels, helper text, consent copy and privacy
  links stay readable before and after focus. Article CTA panels must not render white-on-white labels.
- Quote embeds stay calm: desktop may show `Expand view` and `Open in new tab`; mobile shows one same-tab
  `Open quote tool`.

### Homepage

Below its hero the homepage uses the one continuous canvas with transparent wrappers. Its gradient motion and CSS
variables stay aligned. See `HOMEPAGE.md` for section order, product theatre and approved spacing.

## Mobile

- Designed, not squeezed. Use the `860px` breakpoint unless a component documents another, and choose the content order.
- Sticky, cinematic and multi-column sections need a simpler equivalent that still lets the user understand and act.
- Use scroll-snap rails with an obvious affordance: dots, count, clipped next item, arrows, tabs or a clear label.
- Horizontal body scroll is a blocker, as are clipped text, stranded controls, unusable tap targets and distorted media.
- CTA and overlay cards keep label, heading, copy and action in separate readable zones. Bordered process and list cards
  need comfortable padding.
- The open navigation and its hit targets sit above page content.

## Review before shipping

**Visual**

- Rebuild after SCSS or JS changes and lint changed PHP. Check 1440x780, 1440x900, 768x1024 and 390x844, the console,
  overflow, every section transition, the first view, form states and the approach to the footer. If the screenshot looks
  wrong but the CSS seems right, the screenshot wins.
- Check heading sizes (nothing above 57.6px), image loading and crops, light text on light backgrounds, source-company
  names, internal filenames, em dashes and campaign-style CTAs.
- Check no two adjacent sections repeat a layout or promise, or form an unbroken wall of copy.
- When auditing shadows, separate interface elevation from illustration. `/composite-doors/` has scoped tokens; do not
  sweep them site-wide without approval.
- Read `FULL-SITE-AUDIT-2026-08-13.md` before proposing a design-system project. The owner has already rejected the hero
  consolidation and the mobile length restructure.

**Copy**

- Would a competent person familiar with this subject write this for this audience?
- Does every sentence communicate something useful, and does at least one section carry real proof?
- Does anything sound contrived, over-clever, artificially casual, repetitive or unnecessarily explanatory?
- Are the claims accurate, the terminology natural and the tone appropriate?
- Is anything on the never-use list present? Rewrite or remove whatever fails, without making the writing deliberately
  bland.

## Conflicts settled

| Subject | Before | Kept |
| --- | --- | --- |
| Full stops on headings | Tone: every heading. Style: all but H1s | None on short titles (25 Nov) |
| Heading style | Tone: a customer-truth statement | A normal, recognisable description (25 Nov) |
| Fragments and groups of three | Tone: the signature rhythm | Vary naturally (25 Nov) |
| Eyebrows | Tone and Style: usual above headings and heroes | Not by default; existing ones stay until reworked (25 Nov) |
| Section height | Style: 680 to 780px, forms and tables exempt | 707px budget with no assumed exemptions (9 Sep) |
| Numbered steps | Style: banned, yet the booking form shows `Step 1 of 3` | Ban kept; the booking counter is for Zac to decide |
| Card corners | Style: 8px or less. 25 Nov: concentric | Both |
| Borders | Style: hairlines and panels. 25 Nov: translucent | Few, and translucent where needed |
| Gradients | Style: page canvas. 25 Nov: none gratuitous | The one canvas only |
| Caveats | Tone: voice the customer's suspicion first | Plain facts, within the two owner limits |
| Minutes to a price | Tone: "in minutes", "ten minutes" | Instant, with no minutes (10 Nov) |
| "Premium" | Tone bans it; Style uses it as praise | Banned in copy and not used as praise here |
