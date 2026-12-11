// What-if card families (report Figure 3). The default deck is used in mock mode
// and as the fallback; live lanes rewrite the cards for the brief (prompts/cards.v1.md).
import type { Brief, Card, CardFamily } from "../lib/types.ts";

export const FAMILIES: Record<CardFamily, { label: string; mechanism: string; source: string }> = {
  borrow: { label: "Borrow", mechanism: "analogy", source: "Gentner (1983)" },
  flip: { label: "Flip", mechanism: "SCAMPER reverse", source: "Eberle (1971)" },
  remove: { label: "Remove", mechanism: "TRIZ", source: "Altshuller (1984)" },
  move: { label: "Move", mechanism: "foolishness", source: "March (1971/1988)" },
};

export const FAMILY_ORDER: CardFamily[] = ["borrow", "flip", "remove", "move"];

// Each family has a few variants so "deal again" changes the hand.
// {sport} is replaced with the sport from the brief.
const DECK: Record<CardFamily, { title: string; prompt: string }[]> = {
  borrow: [
    {
      title: "Steal a method",
      prompt:
        "Take the synthetic control from your IPL paper to a sport that has never seen it. Which rule change in {sport} is a natural experiment nobody has exploited?",
    },
    {
      title: "Borrow the penalty-kick test",
      prompt:
        "Football economists test mixed-strategy play on penalty kicks. Which one-on-one duel in {sport} has the same structure and has never been tested?",
    },
    {
      title: "Borrow from medicine",
      prompt:
        "Survival models track time until a patient relapses. What in {sport} is a 'time until' question that is currently studied as a yes/no outcome?",
    },
  ],
  flip: [
    {
      title: "Flip the population",
      prompt:
        "Study the group the field ignores, as men's netball reverses the usual gender gap. Who in {sport} is the minority that nobody measures?",
    },
    {
      title: "Flip the winner",
      prompt:
        "Instead of asking who wins, ask who loses on purpose, gives up, or is left out. What does {sport} look like from the losing side?",
    },
    {
      title: "Flip the observer",
      prompt:
        "Instead of studying players, study the referees, schedulers or volunteers. Whose decisions in {sport} shape outcomes without being analysed?",
    },
  ],
  remove: [
    {
      title: "Delete the data",
      prompt:
        "Assume no dataset exists. What question about {sport} needs only a few hand-coded variables from video or match reports?",
    },
    {
      title: "Delete the budget",
      prompt:
        "Assume zero budget and eight weeks. What question in {sport} can be answered with public match reports and a spreadsheet?",
    },
    {
      title: "Delete the star",
      prompt:
        "Remove the best player from the story. What changes in {sport} when you look only at the ordinary squad member?",
    },
  ],
  move: [
    {
      title: "Change the venue",
      prompt:
        "Take a technology from one sport (ABS, VAR) and ask what it would do to another. Which decision in {sport} would change if a machine made it?",
    },
    {
      title: "Move the league",
      prompt:
        "Move a league rule (draft, salary cap, impact substitute) into {sport}. What would it change, and where could you see it happen already?",
    },
    {
      title: "Move the season",
      prompt:
        "Move {sport} into a school-hall calendar shared with other sports. What scheduling or fairness question appears?",
    },
  ],
};

export function sportFromBrief(brief: Brief): string {
  const s = brief.sport.trim();
  if (!s) return "your sport";
  // first clause, e.g. "Handball and netball; I played..." -> "Handball and netball"
  return s.split(/[;.,(\n]/)[0].trim().toLowerCase() || "your sport";
}

/** Deal one card per family. dealNo rotates the variants. */
export function dealDefault(brief: Brief, dealNo: number): Card[] {
  const sport = sportFromBrief(brief);
  return FAMILY_ORDER.map((family) => {
    const variants = DECK[family];
    const v = variants[dealNo % variants.length];
    return {
      id: `${family}-${dealNo}`,
      family,
      title: v.title,
      prompt: v.prompt.replaceAll("{sport}", sport),
    };
  });
}
