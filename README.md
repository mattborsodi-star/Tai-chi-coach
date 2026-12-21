# Tai chi form coach

A browser page that watches you through your camera (or a video you recorded) and gives gentle, one-tip-at-a-time feedback on beginner tai chi movements. Body tracking runs on your device with MediaPipe Pose; video and practice history never leave it.

Open `index.html` over https (for example GitHub Pages). Link straight to a movement with `#move-<id>`, such as `#move-cloud`.

- `logic.js`: signals, form checks, movement definitions, rep counter. All thresholds are first guesses.
- `lesson-moves.js`: movement text and figure poses shared with the lesson app.
- `app.js`: camera, tracking loop, feedback, guided rounds, summary and history.

This is a practice aid, not medical advice.
