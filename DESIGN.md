---
name: Atithi
description: Guest search and hotel operations in the Atithi visual system
colors:
  primary: "#123a28"
  paper: "#f8f3e8"
  cream: "#fffaf1"
  gold: "#e4ad60"
  occupancyGreen: "#21644b"
  occupancyYellow: "#a47a13"
  occupancyYellowBorder: "#b58d17"
  occupancyRed: "#aa3c35"
  occupancyNeutral: "#a4aaa1"
  chartGrid: "#c6cec1"
  chartTrack: "#e8e4d8"
typography:
  display:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "clamp(54px, 7.2vw, 96px)"
    fontWeight: 500
    lineHeight: 0.98
  body:
    fontFamily: "Source Sans 3, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  control: "6px"
  panel: "9px"
spacing:
  row: "16px"
  panel: "19.5px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    padding: "7.5px 10.5px"
  button-secondary:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.primary}"
    rounded: "{rounded.control}"
  input:
    backgroundColor: "{colors.cream}"
    rounded: "{rounded.control}"
  navigation:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.cream}"
  panel:
    backgroundColor: "{colors.cream}"
    rounded: "{rounded.panel}"
    padding: "{spacing.panel}"
---

# Design System: Atithi

## Overview

**Creative North Star: "A mountain stay"**

The mountain illustration sets the scene for guests. Cream paper and dark green ink keep search fields legible over the landscape.

Inside the hotel workspace, the same colours frame compact lists and room schedules. The Phase 01 preview extends this identity without changing the running app.

**Key Characteristics:**

- Spectral headings with an italic destination
- Forest navigation and cream panels
- Labeled room states and aligned numbers

## Colors

Forest green carries primary actions, navigation and body text. Warm paper frames lighter cream panels. Gold accents the guest welcome underline and the joined marketplace search frames. Hotel and portfolio charts use green at 70% or more, yellow from 40% to below 70%, red below 40%, and neutral for unavailable capacity. Card borders use the standard neutral border. History lines use current occupancy color and rounded monotone cubic interpolation; exact daily values appear on inspection. Missing history remains blank. Live capacity uses pie charts with readable counts.

**The Contrast Rule.** Place guest search fields on an opaque surface, even over artwork.

## Typography

Use locally bundled Spectral for the brand, page headings and prominent prices. Use Source Sans 3 for operational details, with semibold actions and tabular numbers in aligned rows.

## Layout

The [Phase 01 mockup](docs/v2/phases/01-design/preview.html) uses a 90% content width with a 1140px interior limit. At 1050px or less, search wraps into pairs. At 760px or less, stack listings, show the checkout summary first and replace the room grid with a day list.

## Elevation & Depth

Use thin borders and changes in paper tone between adjacent sections. Darken the landscape behind pale lettering. Reserve floating shadows for transient menus.

## Shapes

Give inputs and buttons matching small radii. Use slightly broader corners on photographs and panels, and straight rules between list entries.

## Components

- Primary buttons lighten on hover. Secondary actions use a fine outline. Keep the keyboard focus outline offset from the edge.
- Marketplace search uses joined cream fields with visible labels inside, one horizontal row on desktop and stacked fields on narrower screens. Mobile results group Search and Filters together. On desktop, results scroll beside an open filter panel. Hotel listings pair a landscape crop with a guest split and a stay total.
- Navigation uses the Atithi wordmark and role-specific links. Owner navigation contains My hotels, Notifications and My account. Add hotel is in My hotels. Contextual hotel actions use a three-dot menu beside the hotel name. Desktop hotel dashboards use a 60/40 summary-and-chart grid that stacks on mobile.

## Do's and Don'ts

- Do keep the full stay price visible before confirmation.
- Do pair room colours with readable status labels.
- Don't present landscape illustrations as verified property photography.
