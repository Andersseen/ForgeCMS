# 130 — A home page with the real product

- **Status:** implemented, except the section about the author (see Open questions)
- **Author:** agent, from the second external audit (1.14.0), requested by the maintainer
- **Date:** 2026-12-30
- **Branch:** `claude/forge-web-second-wave`
- **Affected packages/apps:** `apps/www`. No `packages/*` change.

## Context / Why

The home page had eleven sections, showed drawings labelled "illustrative" instead of the admin, and repeated itself. Somebody deciding whether to use ForgeCMS could not see what the editor looks like, how it compares or how to try it.

## Goal

In one short page a visitor sees the real admin, what their code does to it, when to choose ForgeCMS and when not, and how to start.

## Non-goals

Changing the admin itself, a video with sound or narration, translating the screenshots, presenting a person the maintainer has not described.

## Design

- **Seven sections:** the hero with the code and the admin it produces, a 19 s video, three reasons, the demo with its access, a comparison with Payload and Strapi, who is behind it, and the start. Packages, Agent Kit, Analytics and the roadmap move to `/packages`, `/agent-kit`, `/analytics` and `/roadmap`, in three languages and in the sitemap, linked from the footer.
- **One source for the code and the pictures.** `src/app/live-model.ts` holds the collection a visitor reads. `scripts/capture/` writes that text to a throwaway copy of `apps/tiny-project`, starts it and photographs its list and its form, per switch and theme. A unit test runs the text against `@forge-cms/core` and requires every picture to exist.
- **The switches.** "Turn on drafts" adds `drafts: true` and shows the list with its status and Publish button; "Add a field" adds `duration` and shows the form with it. That is what each one changes in the real admin: drafts do not change the form. The change is a cross-fade and `prefers-reduced-motion` removes it.
- **Only one theme is downloaded.** The picture of the other theme has `display: none`, and the video is not requested until it is played.
- **The comparison** states facts taken from the documentation of each project, with the month they were checked, and says when not to choose ForgeCMS.

To renew the pictures after a change in the admin, with ffmpeg installed: `pnpm build`, then `pnpm --filter @forge-cms/www capture:stills` and `capture:video`. The Analytics numbers are sample data (`analytics-sample.ts`) and the page says so.

## Test plan

`live-model.test.ts`; `e2e/landing.spec.ts` (sections, switches with pointer and keyboard, reduced motion, themes, video, widths); `e2e/readability.spec.ts` covers the new pages; `e2e-prod/public-surface.spec.ts` covers them without JavaScript and in the sitemap.

## Acceptance criteria

1. No picture of the product on the site is a drawing.
2. Each switch changes the code, the picture and the sentence that a screen reader announces.
3. The home page fits 390, 768, 1366, 1440 and 1920 px and passes axe in both themes.

## Open questions

- Who is behind it: the maintainer writes the text and provides the photo. It goes between the comparison and the start.
