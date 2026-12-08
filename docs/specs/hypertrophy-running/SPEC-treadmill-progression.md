# Spec for Treadmill Prescriptions and Run Logging

Module: `treadmill-progression` · [Capability map](CAPABILITY_MAP.md)

## Objective

Show the user what to do on the treadmill and let them check off the run without typing. The Saturday progression has eight stages, each nominally two weeks long. Two checked primary runs make the next stage available. The user controls whether they advance, stay, or return to an earlier stage.

## Saturday prescriptions

Warm up with 5 min walking at 3.5–4.5 km/h and cool down with 5 min walking. Use 4–4.5 km/h for walks between jogs and 0% treadmill incline. Speeds are suggestions. Display the PDF’s conversational-effort cue and the 5 km cap for total treadmill distance, including walking. The planned times include warm-up and cool-down.

| Stage | Nominal weeks | Main workout | Jog speed | Planned time |
|---:|:---:|---|---|---:|
| 1 | 1–2 | 30 sec jog / 2 min walk × 8 | 6–6.5 km/h | 30 min |
| 2 | 3–4 | 1 min jog / 2 min walk × 8 | 6–6.5 km/h | 34 min |
| 3 | 5–6 | 2 min jog / 2 min walk × 6 | 6–7 km/h | 34 min |
| 4 | 7–8 | 3 min jog / 2 min walk × 5 | 6–7 km/h | 35 min |
| 5 | 9–10 | 5 min jog / 2 min walk × 4 | 6.5–7 km/h | 38 min |
| 6 | 11–12 | 8 min jog / 2 min walk × 3 | 6.5–7.5 km/h | 40 min |
| 7 | 13–14 | 12 min jog / 2 min walk × 2 | 6.5–7.5 km/h | 38 min |
| 8 | 15–16 | 25 min continuous easy jog | 6.5–8 km/h | 35 min |

## Optional Wednesday prescriptions

Use the current Saturday stage to select the optional Wednesday prescription, including when a stage is repeated. Include 5 min walking before and after each run. Show the source guidance to introduce Wednesday running once Saturday sessions are well tolerated, keep it easier than Saturday, and skip it when recovery or lifting quality suffers. For Stages 1–2, show the rest or walking suggestion without requiring an entry.

| Saturday stages | Wednesday option | Jog speed |
|:---:|---|---|
| 1–2 | Rest or walk 20–30 min | — |
| 3–4 | 30 sec jog / 2 min walk × 6 | 6–6.5 km/h |
| 5–6 | 2 min jog / 2 min walk × 5 | 6–7 km/h |
| 7–8 | 15–20 min easy jog or run-walk | 6.5–7 km/h |

## Run logging

- Show the fixed prescription with a **Run done** checkbox for the current week. Checking it saves completion immediately. Unchecking it reverses the completion credit and keeps the entry. No time, distance, pace, or note is needed.
- A completion stores its local date, enrollment, slot, assigned week, stage, and stage attempt. One entry per slot per week prevents duplicates. A failed save leaves the checkbox in its previous state and lets the user retry.
- Optional runs and skipped sessions have no effect on stage eligibility. The PDF allows windsurfing in place of Saturday running. In that case leave the primary run unchecked.
- Show completion in prior weeks and ended plans. Migrate existing run logs as checked and preserve any previously entered details in storage and backups.

## Stage transitions

- Start at Stage 1. Count only checked primary sessions in distinct plan weeks within the current stage attempt. After the second qualifying check, show an inline **Advance** action and the PDF’s guidance to advance after both runs felt comfortable with no pain or excessive soreness in the following 24–48 hours.
- **Advance** explicitly selects the next stage. Staying on the current stage keeps the prescription and existing eligibility while the user continues running. **Return to an earlier stage** begins a new attempt at the selected stage, with a fresh count and all prior entries retained. A date change or a missed or optional run cannot advance the plan. Show the source cue to increase speed or duration one at a time.
- After two qualifying Stage 8 runs, offer to finish the programme or keep using Stage 8. Display the PDF’s post-programme reference. Once 25 minutes of continuous jogging feels comfortable, the PDF suggests adding up to 5 min every 1–2 weeks within the 5 km cap. It distinguishes a separate full 5 km continuous run with its own warm-up and cool-down. There is no Stage 9 or 5 km completion requirement.

## Implementation and verification

Keep typed prescriptions, completion rules, and stage transition functions in `src/domain/`. Render them in the existing Plan flow and persist checks using the shared app state. Keep stage identity and attempt identity distinct so returning to a stage starts a fresh count.

```ts
type TreadmillInterval = {
  jogSeconds: number;
  walkSeconds: number;
  repeats: number;
};
```

Acceptance checks:

- Verify both prescription tables against the PDF, including warm-up, cool-down, pace ranges, and continuous Stage 8.
- Check a primary run in each of two weeks and verify the stage stays the same until **Advance**. Include a same-week retry, an unchecked run, optional run, missed week, relaunch, failed save and retry, return to an earlier stage, and Stage 8 completion.
- Check and uncheck the same run using only its checkbox. Verify the prescription stays visible and the old run data and lifting history survive migration and backup restore.
- Run module tests alongside the domain logic, plus the shared [verification commands](SPEC-hybrid-plan.md#implementation-and-verification), and verify on the signed iPhone build.

Boundary: Live timers, GPS, treadmill integration, and automated training decisions are outside this module.
