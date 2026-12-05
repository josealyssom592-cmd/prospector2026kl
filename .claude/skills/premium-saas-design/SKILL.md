---
name: premium-saas-design
description: Designs and implements distinctive, high-quality SaaS interfaces with strong UX, accessibility, responsive behavior, and consistent design systems. Use when redesigning Prospector pages, dashboard, CRM, search, admin, or mobile experience.
---

# Premium SaaS Product Design

## Design objective
Create a distinctive, professional product experience for a serious B2B prospector. The interface must look intentional and polished, not like a generic AI-generated dashboard or a clone of a reference product.

## Before designing
- Inspect existing pages, shared components, theme variables, typography, spacing, icons, and responsive breakpoints.
- Review the owner's reference sites for workflow ideas only: Code Makers, Prospecta, and the existing Prospector.
- Identify the main user jobs: find suitable businesses, qualify opportunities, contact prospects, manage follow-ups, close website sales, and track revenue.
- Design around real data and states from the current application. Do not invent metrics or fake production data.

## Visual quality requirements
- Establish a coherent visual system: colors, typography, spacing scale, radii, elevation, borders, icon treatment, and interaction states.
- Use a clear hierarchy and restrained visual emphasis. Avoid excessive gradients, glowing cards, oversized headings, decorative badges, random glassmorphism, and unnecessary animation.
- Ensure readable density for data-heavy search results and CRM views.
- Make primary actions obvious and secondary actions quiet.
- Use consistent loading, empty, error, success, disabled, hover, focus, and permission-denied states.
- Use purposeful motion only where it clarifies state or interaction; respect reduced-motion preferences.
- Prefer accessible contrast and semantic controls. Never use color as the only status indicator.
- Ensure responsive behavior for desktop, tablet, and mobile, including map/list interactions and CRM tables.
- Keep form labels, validation messages, keyboard navigation, focus management, and screen-reader semantics correct.

## Product-specific UX
- Search should make category/free text, geography, filters, quota remaining, and loading/continuation state understandable.
- Make clear that loading more results in the same search does not spend another search credit.
- Show whether a business has a real website or only social/profile links, without claiming an analysis of website quality.
- Keep WhatsApp contact action separate from saving a lead.
- CRM needs switchable Kanban and table views, fast stage updates, filters, and a useful lead-detail view.
- Follow-up scheduling and notification preferences should be easy to understand.
- Separate freelancer sales finance from the Prospector subscription/account billing.
- Admin surfaces must be visually distinct from subscriber tools and protected server-side.

## Implementation workflow
1. Present a compact design direction and page hierarchy before large redesigns.
2. Reuse or extend the current design system where it is sound.
3. Avoid changing business logic as part of a visual-only task.
4. Implement one representative page first, then extract reusable patterns after approval.
5. Validate with screenshots at desktop and mobile sizes when browser/test tooling is available.
6. Check keyboard use, contrast, empty/loading/error states, and long data values.
7. Report changed components and any UX decisions needing owner approval.

## Reference ethics
Do not copy a competitor's exact layout, copy, logo, color identity, or proprietary patterns. Learn from workflows and general interaction concepts; produce an original design language.
