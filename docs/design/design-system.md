# Skill Tree visual design

Behaviour/accessibility acceptance criteria: [tree UI](../openspec/specs/tree-ui/spec.md) and implemented UX changes.
Shared shell/components, CSS variables and accessibility API: [ui-widgets](https://github.com/javanix-portal/ui-widgets/blob/main/README.md).
This file owns app-specific visual decisions; source CSS owns exact token values.

## Tokens

frontend/src/index.css defines light/dark theme tokens and branch colours. Tailwind maps them through @theme inline.
Colours are CSS variables on `:root`, redefined under `prefers-color-scheme: dark`, exposed to Tailwind v4 through `@theme inline` (`bg-bg`, `bg-surface`, `text-fg`, `text-muted`, `border-line`, `bg-accent text-accent-fg`, `bg-danger text-danger-fg`). All text/background pairs meet WCAG AA (4.5:1); filled buttons use a dedicated foreground token because the dark accent is light.


`success` is the green of adding (text, border and a 10% tint on hover, never a fill): 7.1:1 on `surface` in light and 9.8:1 in dark, and 6.1:1 and 8.0:1 on its own 10% tint. `danger` is used the same way for deleting (5.2:1 and 5.3:1 on its tint). Colour is never the only cue: the icon and the label stay. `surface-2` and `accent-soft` are exposed to Tailwind as `bg-surface-2` and `bg-accent-soft`.

Hover and pressed: a button, row or link changes its background only, to `surface-2` (neutral and menu rows), `accent-soft` (accent links) or the 10% tint of its tone, with Tailwind's `hover:` (which is already gated by `@media (hover: hover)`, like the widgets' rows) and `active:` for the finger. Nothing depends on hover and it never sticks on touch; the focus ring stays as is. Disabled buttons do not react (`enabled:`).

Typography: system font stack, 16px base (inputs never below 16px, so iOS does not zoom), headings 1.25-1.5rem semibold. Radius 12px for groups and buttons, 1px `line` borders, no shadows.


## Tree integration

The map uses the remaining content region of the shell. Keep geometry/camera state independent of sidebar/detail-panel
width changes; safe-area insets and reduced-motion behaviour apply. Detailed interaction/rendering requirements belong
to tree-ui; [radial prototype](prototypes/tree-radial.md) and its HTML are historical visual references, not a second current spec.


- Region: `h-[calc(100dvh-var(--pw-header-h,3.5rem)-env(safe-area-inset-top))] pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)] box-border overflow-hidden`; header plus region equal exactly `100dvh`, so the document never scrolls and wheel events belong to the map (add `overscroll-behavior: none` on the region). The bottom padding keeps the zoom buttons and the Legend button above the iPad home indicator.
- Safe-area ownership: below the gate the app frame (and the login page) pads all four insets, as `body` does today. At the gate and above the widgets header owns top, left and right, the sidebar owns left and bottom (R8), the region owns bottom and right; `body` padding is removed there. Desktop insets are 0; the cases that matter are an installed iPad PWA (about 24px top, 20px bottom) and an iPad or tablet with a side notch.
- The screen's own header (title, Settings link) exists below the gate only; from the gate up an `sr-only` `h1` "Skill tree" keeps the heading.
- Toggling the sidebar resizes the region, not the layout: the map's layout never depends on the viewport. The camera keeps the world point at the region's centre fixed (so the content moves by half the width change, 88px, not by all 176px), applied each frame during the 150ms width transition from the region's `ResizeObserver` (a transform update only); no re-fit, no filter reset; a selected item stays selected. Under reduced motion the width change is instant and so is the camera update. The Fit button is the way to re-fit.
- Opening the side panel (1024px and up) resizes the region the same way and follows the same rule.



## Settings and sign-in

Use the widgets' grouped settings components and profile/logout integration. Page-specific order/content is in the app-shell
and settings specs. The sign-in action goes through the portal IdP; no direct GitHub action or duplicate account block is owned here.
