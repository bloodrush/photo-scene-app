# Photo Director: PRD (v1)

20 Nov 2026 · Tihomir

> Source: Google Doc "Photo Director: concept summary", PRD section, exported 6 Dec 2026. The two diagrams (System design, Agentic flow) did not export; their content is described in prose below.

## Summary and problem

Photo Director is a mobile web app that tells a non-professional photographer at an unfamiliar place where to put people, how to pose them and what camera settings to use, with the first card arriving about a minute after they confirm their inputs. The photographer takes 3 photos of the surroundings and the app returns 3 text shot cards that account for the light, the weather and the photographer's own gear.

**The problem.** Beginner and intermediate photographers who arrive at a place with no time to plan can't see what it offers photographically, and they don't know how to pose the people in front of them. They have the technical skill; the gap is between the vision they have and the shot they capture. Subjects, usually friends or a partner, lose patience while the photographer hesitates, so the shoot ends with mediocre photos or none. Repeated failures also erode the photographer's motivation, so they shoot less and build less skill.

## Users and impact

The primary user is a beginner or intermediate photographer shooting adult friends or a partner at an unfamiliar place; the product's first tester is its own author. The problem lands differently on three groups:

- **The photographer:** stalls under the pressure of waiting subjects, misses the best shots and loses the motivation to shoot after repeated failures.
- **The people photographed:** feel awkward and lose patience, then end up with photos that get deleted instead of kept.
- **Their families and friends:** lose the images that would have become lasting memories.

The problem compounds: failed shoots lead to fewer shoots, which leads to less skill built.

## Goals and success criteria

v1 succeeds if a photographer standing at an unfamiliar spot gets usable direction fast enough that the subjects are still patient.

- **Specific to the spot:** guidance is based on the photographer's own photos of the place. Generic tips count as a failure.
- **Directive:** who stands or sits where, where they look, how to frame the shot and where the light falls, with no interpretation needed.
- **Light-aware:** accounts for sun direction and time of day, for example keeping the sun behind the subjects.
- **Fast:** the first card appears about 1 minute after the photographer confirms their inputs. Up to about 1 minute 15 seconds is acceptable. Around 5 minutes means rework or the idea is not feasible.
- **Enough for a session:** 3 cards, each able to yield several good images, so a full set of about 5 photos fits in under 10 minutes.

**How success is measured:** a thumbs up or down on each card, a "did I shoot this?" tap, and the per-session question "did I get 3 photos I'm happy with?". The pass bar is not set yet; see Validation plan.

## Scope for v1

v1 is a mobile web app for adult couples and friends photographed by the user, in portrait, wedding, fashion or street sessions. It includes:

- In-app capture of 3 photos of the surroundings, each confirmed before the next, with a retake option.
- Session inputs: gear, session type, number of subjects (1, 2, 3 or group), optional subject gender and an optional free-text mood.
- Automatic inputs from the phone: location, time, weather and sun position.
- Scene analysis that starts as soon as the photos are confirmed.
- 3 text shot cards, streamed one at a time. The first stays on screen until the user moves on, and a notification shows when cards 2 and 3 are ready.
- A Done control on each card, plus a thumbs up or down and a "did I shoot this?" tap.
- After the last card, a return to the main page to take another 3 photos.
- A trace log of tool calls, timings, model and token usage per call for each session, with no image content.

## Out of scope

| Excluded from v1 | Reason |
| --- | --- |
| Photo editing and next-day delivery | A separate problem; the app's job ends when the shot is taken. |
| Reference photos, the curated image library and the reference curator | v1 is text-only; the library adds curation work. |
| Live stock-image search | Only useful once reference photos exist. |
| Feedback buttons ("Too crowded", "They look stiff"), re-planning and session memory | Not crucial for v1; moved to v2. |
| Automated safety and feasibility check | Deferred to v2 to avoid added latency. The risk is accepted for v1; see Requirements and constraints. |
| Tips and icebreakers while waiting | Moved to v2; the waiting screen shows progress only. |
| Children and family groups | The child-safety check is not built. |
| Solo travelers | A different product. |
| Landscape and birthday session types | Landscape has no subjects to pose; birthday is the type most likely to involve children. |
| Desktop and offline use | Never; these are hard constraints. |
| More agents than the three in System design | Split further only when trace data justifies it. |

## User flow

A session runs from opening the app to the third card marked done. The first-card clock starts when the user confirms their inputs, because scene analysis has already started on the photos.

1. **First open.** The app asks for location permission and shows a one-time disclosure that photos and location are processed by a third-party AI provider. Camera permission is requested when the first photo is taken.
2. **Take 3 photos** of the surroundings, confirming each before the next. Scene analysis starts as soon as the photos are confirmed. Photos that are too dark, blurred or show no usable spot are flagged, and only those are retaken.
3. **Select gear** from the saved gear list.
4. **Select session type:** portrait, wedding, fashion or street.
5. **Select the number of subjects:** 1, 2, 3 or group, with an optional gender per subject for 1 to 3. A one-line note says v1 is for adults only.
6. **Optionally enter a mood or style** as free text.
7. **Confirm.** A waiting screen shows progress (for example "analyzing photos") while the first card is generated.
8. **Card 1 appears** and stays on screen until the user chooses to see the next one. Cards 2 and 3 generate in the background, and an in-app notification shows when each is ready. If the user taps next before a card is ready, a loading state shows.
9. **Work through the cards.** The user marks each card Done and can give a thumbs up or down and the "did I shoot this?" tap.
10. **After the third card is done,** the user can return to the main page and take another 3 photos. Gear, session type, subject count and mood are pre-filled and editable. Nothing from the finished set is saved.

## Inputs

| Input | Source | What it affects |
| --- | --- | --- |
| 3 photos of the surroundings | User, in-app camera | Scene analysis: usable spots, light quality, background, obstacles, crowd level |
| Gear | User, from a gear list saved on the device (phone model, or camera model plus lens model or characteristics) | Camera section: framing and distance suited to the lens, settings suited to stabilization and light |
| Session type | User: portrait, wedding, fashion or street | Pose style and framing |
| Number of subjects | User: 1, 2, 3 or group | Composition and pose |
| Subject gender | User, optional per subject for 1 to 3 subjects, with a skip option | Pose direction; the Director must still work without it |
| Mood or style | User, optional free text | Tone of the direction |
| Location | Phone, with permission requested on first open | Sun position, weather and place lookup |
| Time | Phone | Sun position and light |
| Sun position | Computed locally from location and time | Light direction in Environment and the settings in Camera |
| Weather | A free weather API with no key (for example Open-Meteo; its terms are unverified) | Light quality and settings |
| Place knowledge | Web search keyed to the reverse-geocoded location; optional, on a hard timeout | Classic viewpoints, crowd patterns, tripod or drone rules |

## Output: the shot card

The app produces 3 text shot cards per set, ordered by effort so the first shot takes under a minute, and each card has three sections:

- **Environment:** where the subjects go, light and sun direction, and what the background and lines do.
- **Posing:** expression, hands, gaze and framing.
- **Camera:** where the photographer stands, distance, height and angle, and settings that suit the gear and the light.

**Rules for every card**

- One coherent light strategy per card.
- Up to 4 one-sentence bullets in Environment, up to 3 in Posing and up to 3 in Camera, so a card reads at a glance with subjects waiting.
- A spot is described in words, and by photo number only when ambiguous, for example "the tree in the first photo".
- Camera settings are estimates from time, weather and the scene photos, not a meter reading.
- Framing follows the gear: a portrait lens suits head-and-shoulders shots, an ultra-wide lens is not used close up, and stabilization allows lower light.

**Illustrative card** (wording only, not a spec):

- Environment: Sit the subject on the path where the rail lines run, with the rails on their left leading to the background and the sun behind them, outside the frame.
- Posing: Ask for a wide grin, smiling with the eyes, and hands crossed in front of the body.
- Camera: Shoot full height from chest level with the portrait lens, standing back far enough to fit the whole figure.

## System design

v1 uses one Director agent fed by two upstream steps that run in parallel, and only the scene-analysis step ever sees the photos.

*Diagram (not exported): photos → scene analysis, and location/time → context scout, in parallel; both plus user inputs → Director → 3 streamed cards. Trace log records every step.*

Scene analysis starts as soon as the photos are confirmed, in parallel with the context scout. The Director then plans all 3 cards in one pass and streams them back.

- **Scene analysis:** a single vision pass that returns structured JSON: light quality, background, obstacles, usable spots and crowd level. It needs no loop or tool use.
- **Context scout:** sun position is computed locally and weather is a plain API call. Only place lookup needs agent behavior (search, read, retry), so it runs on a hard timeout and is optional. It sends the location to a third party.
- **Director:** takes the scene description, context, gear, session type, subjects and mood, and writes the Environment, Posing and Camera sections. Pose direction stays a clearly separate part of its prompt and output, so it can become its own agent if the trace data shows pose quality is the weak point.
- **Trace log:** tool calls, timings, model and token usage per call for each session, used to see what the agentic parts add and where the cost sits.
- **Deferred:** the reference curator, the feasibility critic and the re-planning loop are not in v1.

## Agentic flow

The Director starts only when scene analysis, the context scout and the user's confirmed inputs are all ready, so the first two run while the user is still choosing gear and session type.

*Diagram (not exported): photos confirmed → scene analysis ∥ context scout (while user picks gear, session type, subjects, mood) → user confirms → Director → card 1 streamed, cards 2 and 3 generated in the background. Unusable photo → retake only that one.*

Scene analysis starts as the photos are confirmed, with the context scout running alongside it. If scene analysis flags a photo as unusable, the user retakes only that one. The Director plans all 3 cards in one pass, streams card 1 first, and keeps generating cards 2 and 3 while the user reads card 1.

## Requirements and constraints

**Privacy and regulatory**

- Photos are never public.
- Our own system persists no images or image-derived data: not in the backend, session data, trace log or hosting logs. Request bodies are not logged.
- Only the scene-analysis step sends photos to the AI provider. Every later step works from text.
- The user sees a disclosure before the first upload that photos and location are processed by a third-party AI provider.
- A no-training requirement was considered and dropped as a hard constraint for v1. The provider's API terms on retention, training and logging are checked at selection.
- Assumption: GDPR applies once anyone outside a closed test uses the app, since it covers photos of people and location data.

**Platform**

- Mobile web only; no desktop version.
- Connectivity is required; there is no offline mode.
- Hosted on Vercel, with serverless functions as the backend.
- The browser must stay open until generation finishes.

**Performance**

- First card about 1 minute after the user confirms; up to about 1 minute 15 seconds is acceptable.
- A hard timeout at 3 minutes offers a retry (the number is an assumption).
- Place lookup is optional and never blocks a card.

**Safety**

- No suggestion may put people in danger or on restricted ground, such as cliff edges, the water's edge or private property.
- v1 has no automated check for this. Mitigation: adults only, a rule in the Director's prompt, and the photographer's judgment on site. Cards never claim to be safe.

**Design and business**

- Text cards that read at a glance while subjects wait.
- A personal build with no commercial constraints stated.

## Edge cases and failure states

| Scenario | Expected behavior |
| --- | --- |
| Location permission denied | The app does not work. A blocking message names the reason and how to re-enable the permission. |
| No connectivity | The app does not work. A blocking message says a connection is required. |
| Browser backgrounded during generation (a phone-only user switches to the native camera) | The user is asked to keep the browser open until generation finishes. Assumption: on return, any missing cards show a retry that regenerates from data kept on the device. |
| First card slow | Progress keeps showing. About 1 minute 15 seconds is acceptable; around 5 minutes means rework or the idea is not feasible. Assumption: a hard timeout at 3 minutes offers a retry. |
| Place lookup times out | The cards generate without place info and show a short note, with a retry button. The lookup never blocks a card. |
| Photos too dark, blurred or showing no usable spot | Scene analysis flags the unusable photos and the app asks for a retake of only those. Gear, session type, subjects and mood are kept. |
| User taps next before a card is ready | A loading state shows until the card arrives. |

## Validation plan

This section is open: the signals are decided, but who validates and what counts as a pass are not.

**Decided**

- Signals the prototype records: a thumbs up or down per card, the "did I shoot this?" tap, and a trace log of tool calls and timings per session.
- Speed thresholds: about 1 minute 15 seconds to the first card is acceptable; around 5 minutes means rework or the idea is not feasible.
- First real test: a friend's wedding portrait session in about 20 days from 20 Nov 2026. The app is not on the critical path for that day.
- At least one session must be phone-only, because of the browser-backgrounding risk.

**Still to decide**

- Who validates (the author, the second person on the project, subjects) and how many sessions, in what settings.
- The pass bar: how many cards shot or sessions with 3 photos the user is happy with count as success.
- What sends the prototype around again, beyond the 5-minute wait.
- Whether the wedding session alone is enough or more test sessions run first.

## Open questions and assumptions

Owner is Tihomir for every item until a split with the second person is named.

| Open question | When it gets answered |
| --- | --- |
| Does the first card land in about a minute? | Measured in the prototype; if it fails, the architecture changes. |
| Do Vercel request-size and function-duration limits fit phone photos and the multi-step flow? | First prototype, in parallel. |
| Which AI provider, and what are its API terms on retention, training and logging? | Before real photos of other people, ahead of the wedding test. |
| How reliable is place lookup for viewpoints and restrictions? | In parallel; never blocks a card. |
| Does the Director infer focal length and stabilization correctly from the gear names entered? | Validation. |
| How accurate are the estimated camera settings without a meter reading? | Validation. |
| What happens to a phone-only user who leaves the browser while cards 2 and 3 generate? | Validation, with a phone-only session. |

**Assumptions to confirm**

- The gear list is stored on the device with no login, and first use needs a gear-creation step.
- Exactly 3 photos are required in v1.
- Done on a card covers both "shot it" and "skipped it".
- Gear, session type, subject count and mood are pre-filled for the next set.
- The free-text mood field stays optional.
- The 3-minute hard timeout and the bullet limits per card section are starting values.
