# UI guide

Built for busy, non-technical people, mostly on phones.

## Libraries

| Library                    | Used for                                                          | Not used for                                          |
| -------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------- |
| FlyonUI (CSS classes only) | Buttons, inputs, checkbox, table, loading                         | Its JavaScript plugins. Dialogs are native `<dialog>` |
| Lucide                     | All icons, always with a label or `aria-label`                    | Decoration                                            |
| Lucide + CSS               | Arrow nudge and icon tilt on hover                                | Anything that moves by itself                         |
| Lottie (light player)      | Finishing a big step: request sent, payment taken, session closed | Loading, navigation, daily screens                    |
| Three.js                   | The clinic scene on the public home page, capable desktops only   | Signed-in screens, phones                             |
| Unsplash                   | Public pages                                                      | Standing in for a clinic's real doctors               |

## Where each part goes next

| Screen                 | Plan                                                                            |
| ---------------------- | ------------------------------------------------------------------------------- |
| Patients, appointments | FlyonUI table on desktop, stacked rows on phones; one search box                |
| Live queue             | One large number and one main button; no animation beyond a short number change |
| Public tracking        | Number, people ahead, estimate. Smallest page in the product                    |
| Consultation           | Notes first; allergy warning always visible                                     |
| POS                    | Service buttons beside the bill; Lottie tick after payment                      |
| Dashboard              | Few figures, one chart per question                                             |

## Rules

1. One solid button per area. Everything else is a plain outline.
2. An icon never sits on a tint of its own colour. No icon tiles.
3. Status is a dot and a word.
4. Amber means "now".
5. Touch targets are at least 44px. Text is at least 13px.
6. Say what happens next in plain words. Confirm only what is hard to undo.
7. Motion uses transform or opacity, under 250ms, off when reduced motion is set.
